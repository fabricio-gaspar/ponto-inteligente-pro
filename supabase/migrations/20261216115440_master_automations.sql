-- Recurring jobs create internal invoices only. No provider, message or
-- attendance action is performed by this scheduler.
ALTER TABLE master_private.invoices ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE master_private.invoices ADD COLUMN source text NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','scheduled'));
CREATE TABLE master_private.billing_schedules (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
  enabled boolean NOT NULL DEFAULT false,
  next_due date NOT NULL,
  billing_day integer NOT NULL CHECK(billing_day BETWEEN 1 AND 31),
  lead_days integer NOT NULL DEFAULT 0 CHECK(lead_days BETWEEN 0 AND 30),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
  retry_after timestamptz NOT NULL DEFAULT now(),last_error text,
  updated_by uuid NOT NULL REFERENCES auth.users(id),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE master_private.billing_cycles (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  cycle_month date NOT NULL CHECK(extract(day FROM cycle_month)=1),
  invoice_id uuid NOT NULL UNIQUE REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(organization_id,cycle_month)
);
CREATE TABLE master_private.automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL CHECK(kind IN ('billing')),
  started_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz,
  processed integer NOT NULL DEFAULT 0,failed integer NOT NULL DEFAULT 0,
  status text NOT NULL CHECK(status IN ('running','completed','completed_with_errors'))
);
CREATE INDEX master_billing_schedule_due_idx ON master_private.billing_schedules(next_due,retry_after) WHERE enabled;
ALTER TABLE master_private.billing_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.billing_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.automation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.billing_schedules,master_private.billing_cycles,master_private.automation_runs FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.automation_user_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_org uuid;v_due date;v_lead integer;v_day integer;v_enabled boolean;v_reason text;
  v_old master_private.billing_schedules%ROWTYPE;v_result jsonb;v_expected timestamptz;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='schedules.list' THEN
    v_actor:=master_private.require_permission('billing.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.organization_name),'[]'::jsonb) INTO v_result FROM (
      SELECT b.organization_id,o.nome AS organization_name,b.enabled,b.next_due,b.billing_day,b.lead_days,b.attempts,b.retry_after,b.last_error,b.updated_at,
        s.status AS subscription_status,t.monthly_cents
      FROM master_private.billing_schedules b JOIN public.organizations o ON o.id=b.organization_id
      LEFT JOIN public.organization_subscriptions s ON s.organization_id=b.organization_id LEFT JOIN master_private.subscription_terms t ON t.organization_id=b.organization_id
      ORDER BY o.nome LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='schedules.save' THEN
    v_actor:=master_private.require_permission('terms.write');v_org:=(p_payload->>'organization_id')::uuid;v_due:=(p_payload->>'next_due')::date;
    v_lead:=coalesce((p_payload->>'lead_days')::integer,0);v_day:=coalesce((p_payload->>'billing_day')::integer,extract(day FROM v_due)::integer);v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF p_payload->'enabled' NOT IN ('true'::jsonb,'false'::jsonb) OR p_payload->'enabled' IS NULL THEN RAISE EXCEPTION 'Informe a situação da automação.' USING ERRCODE='22023'; END IF;
    v_enabled:=(p_payload->>'enabled')::boolean;v_expected:=nullif(p_payload->>'expected_updated_at','')::timestamptz;
    IF v_org IS NULL OR v_due IS NULL OR v_due<'2000-01-01'::date OR v_due>'2100-12-31'::date OR v_lead NOT BETWEEN 0 AND 30 OR v_day NOT BETWEEN 1 AND 31 OR length(v_reason) NOT BETWEEN 5 AND 500
      OR extract(day FROM v_due)::integer<>least(v_day,extract(day FROM (date_trunc('month',v_due)+interval '1 month - 1 day'))::integer) THEN
      RAISE EXCEPTION 'Dados da automação inválidos.' USING ERRCODE='22023'; END IF;
    IF v_enabled AND v_due<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
      RAISE EXCEPTION 'Para ativar, escolha um primeiro vencimento atual ou futuro; a programação não gera dívidas retroativas.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=v_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_old FROM master_private.billing_schedules WHERE organization_id=v_org FOR UPDATE;
    IF FOUND AND (v_expected IS NULL OR v_old.updated_at<>v_expected) THEN RAISE EXCEPTION 'A configuração foi alterada; atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    IF v_enabled AND NOT EXISTS(SELECT 1 FROM master_private.subscription_terms WHERE organization_id=v_org AND monthly_cents IS NOT NULL) THEN
      RAISE EXCEPTION 'Registre o valor contratado antes de ativar a automação.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.billing_schedules(organization_id,enabled,next_due,billing_day,lead_days,updated_by)
      VALUES(v_org,v_enabled,v_due,v_day,v_lead,v_actor)
      ON CONFLICT(organization_id) DO UPDATE SET enabled=excluded.enabled,next_due=excluded.next_due,billing_day=excluded.billing_day,
        lead_days=excluded.lead_days,attempts=0,retry_after=now(),last_error=NULL,updated_by=v_actor,updated_at=clock_timestamp();
    PERFORM master_private.log_event(v_actor,'automation.billing_configured','organization',v_org,v_org,
      CASE WHEN v_old.organization_id IS NULL THEN NULL ELSE jsonb_build_object('enabled',v_old.enabled,'next_due',v_old.next_due,'lead_days',v_old.lead_days) END,
      jsonb_build_object('enabled',v_enabled,'next_due',v_due,'lead_days',v_lead,'reason',v_reason));
    RETURN jsonb_build_object('id',v_org);
  ELSIF p_action='schedules.retry' THEN
    v_actor:=master_private.require_permission('terms.write');v_org:=(p_payload->>'organization_id')::uuid;v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF length(v_reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe o motivo.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.billing_schedules SET attempts=0,retry_after=now(),last_error=NULL,updated_by=v_actor,updated_at=clock_timestamp() WHERE organization_id=v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Automação não encontrada.' USING ERRCODE='22023'; END IF;
    PERFORM master_private.log_event(v_actor,'automation.billing_requeued','organization',v_org,v_org,NULL,jsonb_build_object('reason',v_reason));
    RETURN jsonb_build_object('id',v_org);
  ELSIF p_action='runs.list' THEN
    v_actor:=master_private.require_permission('billing.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.started_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT id,kind,started_at,finished_at,processed,failed,status FROM master_private.automation_runs ORDER BY started_at DESC LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='run' THEN
    v_actor:=master_private.require_permission('billing.write');
    v_result:=master_private.run_billing_automation();
    PERFORM master_private.log_event(v_actor,'automation.billing_run_requested','automation',NULL,NULL,NULL,v_result);
    RETURN v_result;
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_automation(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.automation_user_api(p_action,p_payload); $$;

CREATE FUNCTION master_private.run_billing_automation() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_run uuid;v_schedule record;v_cycle date;v_next_month date;v_next_due date;v_invoice uuid;v_amount bigint;
  v_processed integer:=0;v_failed integer:=0;v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('wf-master-billing-automation',0)) THEN RETURN jsonb_build_object('busy',true); END IF;
  INSERT INTO master_private.automation_runs(kind,status) VALUES('billing','running') RETURNING id INTO v_run;
  FOR v_schedule IN SELECT b.* FROM master_private.billing_schedules b
    JOIN public.organization_subscriptions s ON s.organization_id=b.organization_id AND s.status='active'
    WHERE b.enabled AND b.attempts<5 AND b.retry_after<=now() AND b.next_due<=v_today+b.lead_days
    ORDER BY b.next_due,b.organization_id FOR UPDATE OF b SKIP LOCKED LIMIT 50
  LOOP
    BEGIN
      v_cycle:=date_trunc('month',v_schedule.next_due)::date;
      SELECT invoice_id INTO v_invoice FROM master_private.billing_cycles WHERE organization_id=v_schedule.organization_id AND cycle_month=v_cycle;
      IF NOT FOUND THEN
        SELECT monthly_cents INTO v_amount FROM master_private.subscription_terms WHERE organization_id=v_schedule.organization_id AND starts_on<=v_schedule.next_due;
        IF NOT FOUND OR v_amount IS NULL THEN RAISE EXCEPTION 'Condição mensal ausente.' USING ERRCODE='P0001'; END IF;
        INSERT INTO master_private.invoices(organization_id,description,amount_cents,due_on,status,request_id,created_by,source)
          VALUES(v_schedule.organization_id,'Mensalidade '||to_char(v_cycle,'MM/YYYY'),v_amount,v_schedule.next_due,
            CASE WHEN v_amount=0 THEN 'waived' ELSE 'issued' END,gen_random_uuid(),NULL,'scheduled') RETURNING id INTO v_invoice;
        INSERT INTO master_private.billing_cycles(organization_id,cycle_month,invoice_id) VALUES(v_schedule.organization_id,v_cycle,v_invoice);
        PERFORM master_private.log_event(NULL,'automation.invoice_created','invoice',v_invoice,v_schedule.organization_id,NULL,
          jsonb_build_object('cycle_month',v_cycle,'amount_cents',v_amount,'due_on',v_schedule.next_due,'run_id',v_run));
        v_processed:=v_processed+1;
      END IF;
      v_next_month:=(v_cycle+interval '1 month')::date;
      v_next_due:=v_next_month+(least(v_schedule.billing_day,extract(day FROM (v_next_month+interval '1 month - 1 day'))::integer)-1);
      UPDATE master_private.billing_schedules SET next_due=v_next_due,attempts=0,retry_after=now(),last_error=NULL,updated_at=clock_timestamp() WHERE organization_id=v_schedule.organization_id;
    EXCEPTION WHEN OTHERS THEN
      v_failed:=v_failed+1;
      UPDATE master_private.billing_schedules SET attempts=attempts+1,retry_after=now()+make_interval(secs=>least(86400,(power(2,least(attempts,10))*300)::integer)),
        last_error=left(SQLSTATE,5),updated_at=clock_timestamp() WHERE organization_id=v_schedule.organization_id;
    END;
  END LOOP;
  UPDATE master_private.automation_runs SET finished_at=clock_timestamp(),processed=v_processed,failed=v_failed,
    status=CASE WHEN v_failed>0 THEN 'completed_with_errors' ELSE 'completed' END WHERE id=v_run;
  RETURN jsonb_build_object('id',v_run,'busy',false,'processed',v_processed,'failed',v_failed);
END;
$$;
CREATE FUNCTION public.master_run_billing_automation() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.run_billing_automation(); $$;
REVOKE ALL ON FUNCTION master_private.automation_user_api(text,jsonb),master_private.run_billing_automation() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.master_automation(text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.master_run_billing_automation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.automation_user_api(text,jsonb),public.master_automation(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION master_private.run_billing_automation(),public.master_run_billing_automation() TO service_role;
