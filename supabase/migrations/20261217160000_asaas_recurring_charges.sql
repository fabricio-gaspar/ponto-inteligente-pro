-- Automatic provider issuance is opt-in for each active schedule.
ALTER TABLE master_private.billing_schedules
  ADD COLUMN gateway_auto_issue boolean NOT NULL DEFAULT false,
  ADD COLUMN gateway_auto_enabled_at timestamptz,
  ADD CONSTRAINT billing_schedule_auto_timestamp_check CHECK (
    (gateway_auto_issue AND gateway_auto_enabled_at IS NOT NULL) OR
    (NOT gateway_auto_issue AND gateway_auto_enabled_at IS NULL));

CREATE OR REPLACE FUNCTION master_private.automation_user_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_org uuid;v_due date;v_lead integer;v_day integer;v_enabled boolean;v_reason text;
  v_old master_private.billing_schedules%ROWTYPE;v_result jsonb;v_expected timestamptz;v_auto boolean;v_auto_since timestamptz;v_subscription text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='schedules.list' THEN
    v_actor:=master_private.require_permission('billing.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.organization_name),'[]'::jsonb) INTO v_result FROM (
      SELECT b.organization_id,o.nome AS organization_name,b.enabled,b.next_due,b.billing_day,b.lead_days,b.attempts,b.retry_after,b.last_error,b.updated_at,b.gateway_auto_issue,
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
    SELECT status INTO v_subscription FROM public.organization_subscriptions WHERE organization_id=v_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_old FROM master_private.billing_schedules WHERE organization_id=v_org FOR UPDATE;
    IF FOUND AND (v_expected IS NULL OR v_old.updated_at<>v_expected) THEN RAISE EXCEPTION 'A configuração foi alterada; atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    IF v_enabled AND NOT EXISTS(SELECT 1 FROM master_private.subscription_terms WHERE organization_id=v_org AND monthly_cents IS NOT NULL) THEN
      RAISE EXCEPTION 'Registre o valor contratado antes de ativar a automação.' USING ERRCODE='22023'; END IF;
    IF p_payload ? 'gateway_auto_issue' AND jsonb_typeof(p_payload->'gateway_auto_issue')<>'boolean' THEN
      RAISE EXCEPTION 'Informe a opção de cobrança automática.' USING ERRCODE='22023'; END IF;
    v_auto:=coalesce((p_payload->>'gateway_auto_issue')::boolean,v_old.gateway_auto_issue,false);
    IF NOT v_enabled THEN v_auto:=false; END IF;
    IF v_auto THEN PERFORM master_private.require_permission('billing.write'); END IF;
    IF v_auto AND (v_subscription<>'active' OR NOT EXISTS(SELECT 1 FROM master_private.gateway_customers WHERE organization_id=v_org AND environment='production')) THEN
      RAISE EXCEPTION 'Para cobrar automaticamente, ative a assinatura e vincule o cliente ao Asaas de produção.' USING ERRCODE='22023'; END IF;
    v_auto_since:=CASE WHEN NOT v_auto THEN NULL WHEN coalesce(v_old.gateway_auto_issue,false) THEN v_old.gateway_auto_enabled_at ELSE clock_timestamp() END;
    INSERT INTO master_private.billing_schedules(organization_id,enabled,next_due,billing_day,lead_days,updated_by,gateway_auto_issue,gateway_auto_enabled_at)
      VALUES(v_org,v_enabled,v_due,v_day,v_lead,v_actor,v_auto,v_auto_since)
      ON CONFLICT(organization_id) DO UPDATE SET enabled=excluded.enabled,next_due=excluded.next_due,billing_day=excluded.billing_day,
        lead_days=excluded.lead_days,attempts=0,retry_after=now(),last_error=NULL,updated_by=v_actor,updated_at=clock_timestamp(),
        gateway_auto_issue=excluded.gateway_auto_issue,gateway_auto_enabled_at=excluded.gateway_auto_enabled_at;
    PERFORM master_private.log_event(v_actor,'automation.billing_configured','organization',v_org,v_org,
      CASE WHEN v_old.organization_id IS NULL THEN NULL ELSE jsonb_build_object('enabled',v_old.enabled,'next_due',v_old.next_due,'lead_days',v_old.lead_days) END,
      jsonb_build_object('enabled',v_enabled,'next_due',v_due,'lead_days',v_lead,'gateway_auto_issue',v_auto,'reason',v_reason));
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

-- Reserve each eligible scheduled charge before contacting Asaas. If a worker
-- stops after reservation, it must be reviewed or reconciled, never blindly retried.
CREATE FUNCTION master_private.claim_auto_gateway_charge(p_environment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_record record;v_id uuid;v_customer text;v_request uuid:=gen_random_uuid();
BEGIN
  IF p_environment IS NULL OR p_environment NOT IN ('production','sandbox') THEN RAISE EXCEPTION 'Ambiente inválido.' USING ERRCODE='22023'; END IF;
  IF p_environment='sandbox' AND NOT (SELECT allow_sandbox_posting FROM master_private.gateway_settings WHERE singleton) THEN
    RAISE EXCEPTION 'Cobranças Sandbox exigem banco isolado.' USING ERRCODE='55000'; END IF;
  SELECT i.id AS invoice_id,i.organization_id,i.amount_cents,i.due_on,b.updated_by,g.external_customer_id
    INTO v_record FROM master_private.billing_cycles c
    JOIN master_private.invoices i ON i.id=c.invoice_id AND i.organization_id=c.organization_id
    JOIN master_private.billing_schedules b ON b.organization_id=i.organization_id
    JOIN public.organization_subscriptions s ON s.organization_id=i.organization_id
    JOIN master_private.gateway_customers g ON g.organization_id=i.organization_id AND g.environment=p_environment
    WHERE b.enabled AND b.gateway_auto_issue AND b.gateway_auto_enabled_at IS NOT NULL
      AND s.status='active' AND i.source='scheduled' AND i.status='issued' AND i.amount_cents>0
      AND i.created_at>=b.gateway_auto_enabled_at AND i.due_on>=(now() AT TIME ZONE 'America/Sao_Paulo')::date
      AND NOT EXISTS(SELECT 1 FROM master_private.payments p WHERE p.invoice_id=i.id)
      AND NOT EXISTS(SELECT 1 FROM master_private.gateway_charges x WHERE x.invoice_id=i.id AND x.environment=p_environment)
    ORDER BY i.due_on,i.created_at FOR UPDATE OF i,b,s SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('empty',true); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('gateway-customer:'||v_record.organization_id::text||':'||p_environment,0));
  SELECT external_customer_id INTO v_customer FROM master_private.gateway_customers
    WHERE organization_id=v_record.organization_id AND environment=p_environment;
  IF v_customer IS DISTINCT FROM v_record.external_customer_id THEN
    RAISE EXCEPTION 'O vínculo do cliente mudou durante a reserva.' USING ERRCODE='40001'; END IF;
  INSERT INTO master_private.gateway_charges(invoice_id,organization_id,environment,external_reference,external_customer_id,billing_type,amount_cents,due_on,state,request_id,created_by)
    VALUES(v_record.invoice_id,v_record.organization_id,p_environment,'wf-ponto-invoice:'||v_record.invoice_id::text,
      v_record.external_customer_id,'UNDEFINED',v_record.amount_cents,v_record.due_on,'issuing',v_request,v_record.updated_by)
    RETURNING id INTO v_id;
  PERFORM master_private.log_event(NULL,'gateway.automatic_charge_reserved','invoice',v_record.invoice_id,v_record.organization_id,NULL,jsonb_build_object('environment',p_environment));
  RETURN jsonb_build_object('empty',false,'id',v_id,'organization_id',v_record.organization_id,'customer_id',v_record.external_customer_id,
    'external_reference','wf-ponto-invoice:'||v_record.invoice_id::text,'billing_type','UNDEFINED',
    'amount_cents',v_record.amount_cents,'due_on',v_record.due_on);
END;
$$;
CREATE FUNCTION public.master_claim_auto_gateway_charge(p_environment text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.claim_auto_gateway_charge(p_environment); $$;
REVOKE ALL ON FUNCTION master_private.claim_auto_gateway_charge(text),public.master_claim_auto_gateway_charge(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.claim_auto_gateway_charge(text),public.master_claim_auto_gateway_charge(text) TO service_role;
