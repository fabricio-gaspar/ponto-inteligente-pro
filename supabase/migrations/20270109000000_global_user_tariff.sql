-- One tariff with dated revisions. Existing contracts enter only by explicit enrollment.
CREATE TABLE master_private.global_user_rates (
 effective_on date PRIMARY KEY, unit_cents integer NOT NULL CHECK(unit_cents BETWEEN 1 AND 1000000),
 created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE master_private.global_user_enrollments (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
 effective_on date NOT NULL, enrolled_by uuid REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.global_user_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.global_user_enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.global_user_rates,master_private.global_user_enrollments FROM PUBLIC,anon,authenticated;
ALTER TABLE master_private.usage_invoices ALTER COLUMN version_id DROP NOT NULL;

CREATE FUNCTION master_private.user_rate(p_org uuid,p_date date) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(
  (SELECT r.unit_cents FROM master_private.global_user_rates r
   JOIN master_private.global_user_enrollments e ON e.organization_id=p_org
   WHERE e.effective_on<=p_date AND r.effective_on<=p_date ORDER BY r.effective_on DESC LIMIT 1),
  (SELECT u.unit_cents FROM master_private.subscription_terms t JOIN master_private.plan_unit_prices u ON u.version_id=t.plan_version_id
   WHERE t.organization_id=p_org AND t.starts_on<=p_date)
 );
$$;
REVOKE ALL ON FUNCTION master_private.user_rate(uuid,date) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.master_global_tariff(p_action text,p_date date DEFAULT NULL,p_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; result jsonb; today_value date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; n bigint;
BEGIN
 actor:=master_private.require_permission('plans.read');
 IF p_action='get' THEN
  SELECT jsonb_build_object(
   'rates',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.effective_on DESC) FROM
    (SELECT effective_on,unit_cents FROM master_private.global_user_rates) r),'[]'::jsonb),
   'enrolled',(SELECT count(*) FROM master_private.global_user_enrollments),
   'eligible',(SELECT count(*) FROM public.organization_subscriptions s WHERE s.status='active'
    AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)
    AND NOT EXISTS(SELECT 1 FROM master_private.global_user_enrollments e WHERE e.organization_id=s.organization_id)
    AND NOT EXISTS(SELECT 1 FROM master_private.customer_access_holds h WHERE h.organization_id=s.organization_id)))
   INTO result;
  RETURN result;
 END IF;
 PERFORM master_private.require_permission('plans.publish');
 PERFORM master_private.require_permission('terms.write');
 PERFORM master_private.require_permission('billing.write');
 IF p_date IS NULL OR NOT isfinite(p_date) OR p_date<today_value THEN
  RAISE EXCEPTION 'Informe uma data de vigência de hoje em diante.' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('wf-master-billing-automation',0));
 IF p_action='rate' THEN
  IF p_cents IS NULL OR p_cents NOT BETWEEN 1 AND 1000000 THEN RAISE EXCEPTION 'Preço inválido.' USING ERRCODE='22023'; END IF;
  INSERT INTO master_private.global_user_rates(effective_on,unit_cents,created_by) VALUES(p_date,p_cents,actor);
  PERFORM master_private.log_event(actor,'tariff.scheduled','tariff',NULL,NULL,NULL,jsonb_build_object('effective_on',p_date,'unit_cents',p_cents));
 ELSIF p_action='enroll' THEN
  IF NOT EXISTS(SELECT 1 FROM master_private.global_user_rates WHERE effective_on<=p_date) THEN
   RAISE EXCEPTION 'Configure uma tarifa vigente na data escolhida.' USING ERRCODE='22023'; END IF;
  INSERT INTO master_private.global_user_enrollments(organization_id,effective_on,enrolled_by)
   SELECT s.organization_id,p_date,actor FROM public.organization_subscriptions s WHERE s.status='active'
   AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)
   AND NOT EXISTS(SELECT 1 FROM master_private.customer_access_holds h WHERE h.organization_id=s.organization_id)
   ON CONFLICT(organization_id) DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  PERFORM master_private.log_event(actor,'tariff.organizations_enrolled','tariff',NULL,NULL,NULL,jsonb_build_object('effective_on',p_date,'count',n));
  RETURN jsonb_build_object('enrolled',n);
 ELSE RAISE EXCEPTION 'Ação inválida.' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.master_global_tariff(text,date,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.master_global_tariff(text,date,integer) TO authenticated;

-- New organizations inherit the central tariff once one has been scheduled.
CREATE FUNCTION master_private.enroll_new_organization() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE first_date date;
BEGIN
 SELECT min(effective_on) INTO first_date FROM master_private.global_user_rates;
 IF first_date IS NOT NULL THEN
  INSERT INTO master_private.global_user_enrollments(organization_id,effective_on)
  VALUES(NEW.id,greatest(first_date,(now() AT TIME ZONE 'America/Sao_Paulo')::date));
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION master_private.enroll_new_organization() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER global_tariff_new_organization AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION master_private.enroll_new_organization();

CREATE OR REPLACE FUNCTION public.master_plan_usage(p_action text,p_version_id uuid DEFAULT NULL,p_org_id uuid DEFAULT NULL,p_unit_cents integer DEFAULT NULL,p_due_on date DEFAULT NULL,p_expected_quantity bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; result jsonb; quantity bigint; rate integer; ver uuid; invoice uuid; month_value date;
BEGIN
 actor:=master_private.require_permission('plans.read');
 IF p_action='monitor' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.name,r.version),'[]'::jsonb) INTO result FROM (
   SELECT p.id,p.name,p.status,v.id AS version_id,v.version,u.unit_cents,
    count(DISTINCT t.organization_id) AS organizations,
    coalesce(sum(c.active_count) FILTER(WHERE s.status='active'),0) AS active_employees
   FROM master_private.plans p JOIN master_private.plan_versions v ON v.plan_id=p.id
   LEFT JOIN master_private.plan_unit_prices u ON u.version_id=v.id
   LEFT JOIN master_private.subscription_terms t ON t.plan_version_id=v.id
   LEFT JOIN public.organization_subscriptions s ON s.organization_id=t.organization_id
   LEFT JOIN master_private.employee_capacity c ON c.organization_id=t.organization_id
   WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=t.organization_id)
   GROUP BY p.id,p.name,p.status,v.id,v.version,u.unit_cents
  ) r;
  RETURN result;
 ELSIF p_action='configure' THEN
  PERFORM master_private.require_permission('plans.write');
  PERFORM master_private.require_permission('plans.publish');
  IF p_unit_cents IS NULL OR p_unit_cents NOT BETWEEN 1 AND 1000000 OR NOT EXISTS(SELECT 1 FROM master_private.plan_versions WHERE id=p_version_id) THEN
   RAISE EXCEPTION 'Versão ou preço inválido.' USING ERRCODE='22023'; END IF;
  INSERT INTO master_private.plan_unit_prices(version_id,unit_cents,configured_by) VALUES(p_version_id,p_unit_cents,actor)
   ON CONFLICT(version_id) DO NOTHING;
  IF (SELECT unit_cents FROM master_private.plan_unit_prices WHERE version_id=p_version_id)<>p_unit_cents THEN
   RAISE EXCEPTION 'Preço já definido. Crie uma nova versão para alterá-lo.' USING ERRCODE='55000'; END IF;
  PERFORM master_private.log_event(actor,'plan.unit_price_configured','plan_version',p_version_id,NULL,NULL,jsonb_build_object('unit_cents',p_unit_cents));
  RETURN jsonb_build_object('ok',true);
 ELSIF p_action='preview' THEN
  PERFORM master_private.require_permission('customers.read');
  SELECT jsonb_build_object('active_count',c.active_count,'unit_cents',master_private.user_rate(c.organization_id,(now() AT TIME ZONE 'America/Sao_Paulo')::date),
   'estimated_cents',c.active_count*master_private.user_rate(c.organization_id,(now() AT TIME ZONE 'America/Sao_Paulo')::date))
  INTO result FROM master_private.employee_capacity c
   LEFT JOIN master_private.subscription_terms t ON t.organization_id=c.organization_id
   LEFT JOIN master_private.plan_unit_prices u ON u.version_id=t.plan_version_id
  WHERE c.organization_id=p_org_id;
  RETURN coalesce(result,'{}'::jsonb);
 ELSIF p_action='invoice' THEN
  PERFORM master_private.require_permission('billing.write');
  PERFORM master_private.require_permission('terms.write');
  IF p_due_on IS NULL OR NOT isfinite(p_due_on) OR p_expected_quantity IS NULL OR p_expected_quantity<=0 THEN
   RAISE EXCEPTION 'Informe vencimento e quantidade positiva.' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wf-master-billing-automation',0));
  PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=p_org_id AND status='active' FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=p_org_id) THEN
   RAISE EXCEPTION 'Assinatura indisponível.' USING ERRCODE='55000'; END IF;
  SELECT plan_version_id INTO ver FROM master_private.subscription_terms WHERE organization_id=p_org_id AND starts_on<=p_due_on;
  rate:=master_private.user_rate(p_org_id,p_due_on);
  IF rate IS NULL THEN RAISE EXCEPTION 'Preço por usuário não configurado na versão contratada.' USING ERRCODE='55000'; END IF;
  SELECT active_count INTO quantity FROM master_private.employee_capacity WHERE organization_id=p_org_id FOR UPDATE;
  IF quantity IS DISTINCT FROM p_expected_quantity THEN RAISE EXCEPTION 'A quantidade mudou. Atualize a prévia.' USING ERRCODE='40001'; END IF;
  month_value:=date_trunc('month',p_due_on)::date;
  IF EXISTS(SELECT 1 FROM master_private.billing_cycles WHERE organization_id=p_org_id AND cycle_month=month_value)
   OR EXISTS(SELECT 1 FROM master_private.invoices WHERE organization_id=p_org_id AND date_trunc('month',due_on)::date=month_value AND status<>'cancelled') THEN
   RAISE EXCEPTION 'Já existe fatura neste mês. Confira o financeiro antes de emitir.' USING ERRCODE='55000'; END IF;
  INSERT INTO master_private.invoices(organization_id,description,amount_cents,due_on,status,request_id,created_by,source)
   VALUES(p_org_id,'Licenças por usuário '||to_char(month_value,'MM/YYYY'),quantity*rate,p_due_on,'issued',gen_random_uuid(),actor,'manual') RETURNING id INTO invoice;
  INSERT INTO master_private.billing_cycles(organization_id,cycle_month,invoice_id) VALUES(p_org_id,month_value,invoice);
  INSERT INTO master_private.usage_invoices VALUES(p_org_id,month_value,invoice,ver,quantity,rate);
  PERFORM master_private.log_event(actor,'invoice.usage_created','invoice',invoice,p_org_id,NULL,jsonb_build_object('quantity',quantity,'unit_cents',rate,'amount_cents',quantity*rate));
  RETURN jsonb_build_object('id',invoice,'amount_cents',quantity*rate);
 END IF;
 RAISE EXCEPTION 'Ação inválida.' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION public.client_plan_usage(p_org_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.organization_memberships m
  JOIN public.organizations o ON o.id=m.organization_id WHERE m.organization_id=p_org_id AND m.user_id=auth.uid()
  AND m.ativo AND m.role IN ('owner','admin') AND lower(o.status) IN ('active','ativa')) THEN
  RAISE EXCEPTION 'Acesso negado.' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('active_count',c.active_count,'unit_cents',master_private.user_rate(c.organization_id,(now() AT TIME ZONE 'America/Sao_Paulo')::date),
  'estimated_cents',c.active_count*master_private.user_rate(c.organization_id,(now() AT TIME ZONE 'America/Sao_Paulo')::date),
  'last_invoiced_quantity',(SELECT quantity FROM master_private.usage_invoices WHERE organization_id=p_org_id ORDER BY cycle_month DESC LIMIT 1))
 INTO result FROM master_private.employee_capacity c LEFT JOIN master_private.subscription_terms t ON t.organization_id=c.organization_id
 LEFT JOIN master_private.plan_unit_prices u ON u.version_id=t.plan_version_id WHERE c.organization_id=p_org_id;
 RETURN coalesce(result,'{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION master_private.run_billing_automation() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_run uuid;v_schedule record;v_cycle date;v_next_month date;v_next_due date;v_invoice uuid;v_amount bigint;
  v_rate integer; v_quantity bigint; v_version uuid; v_processed integer:=0;v_failed integer:=0;v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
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
        SELECT plan_version_id INTO v_version FROM master_private.subscription_terms
          WHERE organization_id=v_schedule.organization_id AND starts_on<=v_schedule.next_due;
        v_rate:=master_private.user_rate(v_schedule.organization_id,v_schedule.next_due);
        IF v_rate IS NOT NULL THEN
          SELECT active_count INTO STRICT v_quantity FROM master_private.employee_capacity
            WHERE organization_id=v_schedule.organization_id FOR UPDATE;
          v_amount:=v_quantity*v_rate;
        ELSIF v_amount IS NULL THEN
          RAISE EXCEPTION 'Condição mensal ausente.' USING ERRCODE='P0001';
        END IF;
        INSERT INTO master_private.invoices(organization_id,description,amount_cents,due_on,status,request_id,created_by,source)
          VALUES(v_schedule.organization_id,'Mensalidade '||to_char(v_cycle,'MM/YYYY'),v_amount,v_schedule.next_due,
            CASE WHEN v_amount=0 THEN 'waived' ELSE 'issued' END,gen_random_uuid(),NULL,'scheduled') RETURNING id INTO v_invoice;
        IF v_rate IS NOT NULL THEN
          INSERT INTO master_private.usage_invoices(organization_id,cycle_month,invoice_id,version_id,quantity,unit_cents)
            VALUES(v_schedule.organization_id,v_cycle,v_invoice,v_version,v_quantity,v_rate);
        END IF;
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
