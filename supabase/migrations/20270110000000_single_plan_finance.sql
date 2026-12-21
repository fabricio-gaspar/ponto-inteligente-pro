-- A single operator-facing tariff. Existing invoice snapshots remain immutable.
CREATE TABLE master_private.global_user_rate_cancellations (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 effective_on date NOT NULL,
 unit_cents integer NOT NULL,
 originally_created_by uuid NOT NULL REFERENCES auth.users(id),
 originally_created_at timestamptz NOT NULL,
 cancelled_by uuid NOT NULL REFERENCES auth.users(id),
 cancelled_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.global_user_rate_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.global_user_rate_cancellations FROM PUBLIC,anon,authenticated;

-- Only create missing schedules. Paused schedules and gateway preferences remain under operator control.
CREATE FUNCTION master_private.ensure_user_billing_schedule(p_organization_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_start date; v_enrollment date; v_actor uuid; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_target date; v_month date; v_next date; v_day integer; v_added integer;
BEGIN
 SELECT t.starts_on,e.effective_on,t.created_by INTO v_start,v_enrollment,v_actor
 FROM public.organization_subscriptions s
 JOIN public.organizations o ON o.id=s.organization_id
 JOIN master_private.subscription_terms t ON t.organization_id=s.organization_id
 JOIN master_private.global_user_enrollments e ON e.organization_id=s.organization_id
 WHERE s.organization_id=p_organization_id AND s.status='active'
  AND lower(o.status) IN ('active','ativa')
  AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)
  AND NOT EXISTS(SELECT 1 FROM master_private.customer_access_holds h WHERE h.organization_id=s.organization_id)
  AND EXISTS(SELECT 1 FROM master_private.global_user_rates r WHERE r.effective_on<=greatest(v_today,t.starts_on,e.effective_on));
 IF NOT FOUND THEN RETURN false; END IF;
 v_target:=greatest(v_today,v_start,v_enrollment);
 v_day:=extract(day FROM v_start)::integer;
 v_month:=date_trunc('month',v_target)::date;
 v_next:=v_month+(least(v_day,extract(day FROM (v_month+interval '1 month - 1 day'))::integer)-1);
 IF v_next<v_target THEN
  v_month:=(v_month+interval '1 month')::date;
  v_next:=v_month+(least(v_day,extract(day FROM (v_month+interval '1 month - 1 day'))::integer)-1);
 END IF;
 INSERT INTO master_private.billing_schedules(organization_id,enabled,next_due,billing_day,lead_days,updated_by)
 VALUES(p_organization_id,true,v_next,v_day,0,v_actor) ON CONFLICT(organization_id) DO NOTHING;
 GET DIAGNOSTICS v_added=ROW_COUNT;
 IF v_added=1 THEN
  PERFORM master_private.log_event(NULL,'automation.schedule_created','organization',p_organization_id,p_organization_id,
   NULL,jsonb_build_object('next_due',v_next,'billing_day',v_day,'source','single_plan'));
 END IF;
 RETURN v_added=1;
END $$;
REVOKE ALL ON FUNCTION master_private.ensure_user_billing_schedule(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.schedule_user_billing_from_subscription() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM master_private.ensure_user_billing_schedule(NEW.organization_id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION master_private.schedule_user_billing_from_subscription() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER single_plan_subscription_schedule AFTER INSERT OR UPDATE OF status
ON public.organization_subscriptions FOR EACH ROW
EXECUTE FUNCTION master_private.schedule_user_billing_from_subscription();
CREATE TRIGGER single_plan_terms_schedule AFTER INSERT OR UPDATE OF starts_on
ON master_private.subscription_terms FOR EACH ROW
EXECUTE FUNCTION master_private.schedule_user_billing_from_subscription();

CREATE FUNCTION public.master_single_plan(p_action text,p_unit_cents integer DEFAULT NULL,p_expected_cents integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_current integer; v_effective date; v_result jsonb; v_org record; v_added integer:=0; v_enrolled integer:=0;
BEGIN
 v_actor:=master_private.require_permission('plans.read');
 IF p_action='get' THEN
  SELECT unit_cents,effective_on INTO v_current,v_effective
   FROM master_private.global_user_rates WHERE effective_on<=v_today ORDER BY effective_on DESC LIMIT 1;
  RETURN jsonb_build_object('unit_cents',v_current,'effective_on',v_effective,
   'organizations',(SELECT count(*) FROM public.organizations o WHERE NOT EXISTS
     (SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)),
   'active_employees',(SELECT coalesce(sum(c.active_count),0) FROM master_private.employee_capacity c
     JOIN public.organization_subscriptions s ON s.organization_id=c.organization_id AND s.status='active'
     JOIN public.organizations o ON o.id=s.organization_id AND lower(o.status) IN ('active','ativa')
     WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)));
 ELSIF p_action IS DISTINCT FROM 'save' THEN RAISE EXCEPTION 'Ação inválida.' USING ERRCODE='22023'; END IF;
 PERFORM master_private.require_permission('plans.publish');
 PERFORM master_private.require_permission('terms.write');
 PERFORM master_private.require_permission('billing.write');
 IF p_unit_cents IS NULL OR p_unit_cents NOT BETWEEN 1 AND 1000000 THEN
  RAISE EXCEPTION 'Informe um valor por funcionário válido.' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('wf-master-billing-automation',0));
 SELECT unit_cents INTO v_current FROM master_private.global_user_rates
  WHERE effective_on<=v_today ORDER BY effective_on DESC LIMIT 1;
 IF v_current IS DISTINCT FROM p_expected_cents THEN
  RAISE EXCEPTION 'O preço foi alterado. Atualize a página e confira novamente.' USING ERRCODE='40001';
 END IF;
 INSERT INTO master_private.global_user_rate_cancellations(effective_on,unit_cents,originally_created_by,originally_created_at,cancelled_by)
 SELECT effective_on,unit_cents,created_by,created_at,v_actor FROM master_private.global_user_rates WHERE effective_on>v_today;
 DELETE FROM master_private.global_user_rates WHERE effective_on>v_today;
 INSERT INTO master_private.global_user_rates(effective_on,unit_cents,created_by)
 VALUES(v_today,p_unit_cents,v_actor)
 ON CONFLICT(effective_on) DO UPDATE SET unit_cents=excluded.unit_cents,created_by=excluded.created_by,created_at=now();
 INSERT INTO master_private.global_user_enrollments(organization_id,effective_on,enrolled_by)
 SELECT o.id,v_today,v_actor FROM public.organizations o
 WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)
 ON CONFLICT(organization_id) DO UPDATE SET effective_on=least(master_private.global_user_enrollments.effective_on,excluded.effective_on)
 WHERE master_private.global_user_enrollments.effective_on>excluded.effective_on;
 GET DIAGNOSTICS v_enrolled=ROW_COUNT;
 FOR v_org IN
  SELECT o.id FROM public.organizations o
  WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)
 LOOP
  IF master_private.ensure_user_billing_schedule(v_org.id) THEN v_added:=v_added+1; END IF;
 END LOOP;
 v_result:=jsonb_build_object('unit_cents',p_unit_cents,'effective_on',v_today,
  'enrollments_added',v_enrolled,'schedules_added',v_added);
 PERFORM master_private.log_event(v_actor,'tariff.single_plan_saved','tariff',NULL,NULL,
  jsonb_build_object('unit_cents',v_current),v_result);
 RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.master_single_plan(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.master_single_plan(text,integer,integer) TO authenticated;

CREATE FUNCTION public.master_finance_usage(p_search text DEFAULT '',p_limit integer DEFAULT 25,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_search text:=left(btrim(coalesce(p_search,'')),120);
 v_limit integer:=least(greatest(coalesce(p_limit,25),1),100);
 v_offset integer:=greatest(coalesce(p_offset,0),0); v_total bigint; v_items jsonb;
BEGIN
 v_actor:=master_private.require_permission('billing.read');
 SELECT count(*) INTO v_total FROM public.organizations o
 WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)
  AND (v_search='' OR o.nome ILIKE '%'||v_search||'%' OR o.slug ILIKE '%'||v_search||'%');
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.name,r.id),'[]'::jsonb) INTO v_items FROM (
  SELECT o.id,o.nome AS name,o.status AS organization_status,s.status AS subscription_status,
   coalesce(c.active_count,0) AS active_employees,master_private.user_rate(o.id,v_today) AS unit_cents,
   coalesce(c.active_count,0)*master_private.user_rate(o.id,v_today) AS estimate_cents,
   b.next_due,b.enabled AS schedule_enabled,b.attempts AS schedule_attempts,
   i.due_on AS last_due,i.amount_cents AS last_amount_cents,i.status AS last_status,
   ui.quantity AS last_billed_employees,ui.unit_cents AS last_unit_cents
  FROM public.organizations o
  LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
  LEFT JOIN master_private.employee_capacity c ON c.organization_id=o.id
  LEFT JOIN master_private.billing_schedules b ON b.organization_id=o.id
  LEFT JOIN LATERAL (SELECT ii.id,ii.due_on,ii.amount_cents,ii.status FROM master_private.invoices ii
   WHERE ii.organization_id=o.id AND ii.status<>'cancelled'
   ORDER BY ii.due_on DESC,ii.created_at DESC,ii.id DESC LIMIT 1) i ON true
  LEFT JOIN master_private.usage_invoices ui ON ui.invoice_id=i.id
  WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)
   AND (v_search='' OR o.nome ILIKE '%'||v_search||'%' OR o.slug ILIKE '%'||v_search||'%')
  ORDER BY o.nome,o.id LIMIT v_limit OFFSET v_offset
 ) r;
 RETURN jsonb_build_object('items',v_items,'total',v_total,'limit',v_limit,'offset',v_offset);
END $$;
REVOKE ALL ON FUNCTION public.master_finance_usage(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.master_finance_usage(text,integer,integer) TO authenticated;

-- Show the central plan name wherever the Master lists customers.
CREATE OR REPLACE FUNCTION master_private.customer_plan_names(p_organization_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_result jsonb; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 PERFORM master_private.require_permission('customers.read');
 IF p_organization_ids IS NULL OR cardinality(p_organization_ids)>100 THEN
  RAISE EXCEPTION 'Lista de organizações inválida.' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(jsonb_object_agg(r.id::text,r.plan_name),'{}'::jsonb) INTO v_result FROM (
  SELECT o.id,CASE WHEN e.effective_on<=v_today AND EXISTS
    (SELECT 1 FROM master_private.global_user_rates gr WHERE gr.effective_on<=v_today)
   THEN 'WF Ponto' ELSE p.name END AS plan_name
  FROM public.organizations o
  LEFT JOIN master_private.global_user_enrollments e ON e.organization_id=o.id
  LEFT JOIN master_private.subscription_terms t ON t.organization_id=o.id
  LEFT JOIN master_private.plan_versions v ON v.id=t.plan_version_id
  LEFT JOIN master_private.plans p ON p.id=v.plan_id
  WHERE o.id=ANY(p_organization_ids)
 ) r WHERE r.plan_name IS NOT NULL;
 RETURN v_result;
END $$;

-- The Master overview uses the same current rate as the finance screen.
CREATE FUNCTION public.master_revenue_estimate() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_total bigint; v_missing bigint; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 PERFORM master_private.require_permission('dashboard.read');
 PERFORM master_private.require_permission('billing.read');
 SELECT coalesce(sum(r.amount),0),count(*) FILTER (WHERE r.amount IS NULL)
 INTO v_total,v_missing FROM (
  SELECT CASE WHEN master_private.user_rate(o.id,v_today) IS NOT NULL
    THEN c.active_count*master_private.user_rate(o.id,v_today) ELSE t.monthly_cents END AS amount
  FROM public.organization_subscriptions s JOIN public.organizations o ON o.id=s.organization_id
  LEFT JOIN master_private.employee_capacity c ON c.organization_id=o.id
  LEFT JOIN master_private.subscription_terms t ON t.organization_id=o.id
  WHERE s.status='active' AND lower(o.status) IN ('active','ativa')
   AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)
 ) r;
 RETURN jsonb_build_object('monthly_cents',CASE WHEN v_missing>0 THEN NULL ELSE v_total END,'unpriced',v_missing);
END $$;
REVOKE ALL ON FUNCTION public.master_revenue_estimate() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.master_revenue_estimate() TO authenticated;

CREATE FUNCTION public.master_profitability_overview() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_items jsonb; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 v_month date:=date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 PERFORM master_private.require_permission('costs.read');
 PERFORM master_private.require_permission('billing.read');
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.organization_name),'[]'::jsonb) INTO v_items FROM (
  SELECT q.organization_id,q.organization_name,q.monthly_cents,
   CASE WHEN q.cost_entries>0 THEN q.cost_cents ELSE NULL END AS cost_cents,
   CASE WHEN q.cost_entries>0 AND q.monthly_cents IS NOT NULL THEN q.monthly_cents-q.cost_cents ELSE NULL END AS margin_cents,
   q.cost_entries,q.estimated_entries
  FROM (
   SELECT o.id AS organization_id,o.nome AS organization_name,
    CASE WHEN s.status IS DISTINCT FROM 'active' OR lower(o.status) NOT IN ('active','ativa') THEN NULL
     WHEN master_private.user_rate(o.id,v_today) IS NOT NULL THEN cap.active_count*master_private.user_rate(o.id,v_today)
     ELSE t.monthly_cents END AS monthly_cents,
    coalesce(cost.entries,0) AS cost_entries,coalesce(cost.estimated_entries,0) AS estimated_entries,
    cost.amount_cents AS cost_cents
   FROM public.organizations o
   LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
   LEFT JOIN master_private.subscription_terms t ON t.organization_id=o.id
   LEFT JOIN master_private.employee_capacity cap ON cap.organization_id=o.id
   LEFT JOIN (SELECT organization_id,count(*) AS entries,sum(amount_cents) AS amount_cents,
     count(*) FILTER (WHERE confidence='estimated') AS estimated_entries
     FROM master_private.cost_entries WHERE period_month=v_month AND organization_id IS NOT NULL GROUP BY organization_id) cost
     ON cost.organization_id=o.id
   WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)
    AND (t.organization_id IS NOT NULL OR cost.organization_id IS NOT NULL OR master_private.user_rate(o.id,v_today) IS NOT NULL)
  ) q
  ORDER BY q.organization_name,q.organization_id LIMIT 100
 ) r;
 RETURN jsonb_build_object('items',v_items,'period_month',v_month);
END $$;
REVOKE ALL ON FUNCTION public.master_profitability_overview() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.master_profitability_overview() TO authenticated;

-- Metered invoices are calculated on their due date and guarded against duplicate monthly invoices.
CREATE OR REPLACE FUNCTION master_private.run_billing_automation() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_run uuid;v_schedule record;v_cycle date;v_next_month date;v_next_due date;v_invoice uuid;v_amount bigint;
  v_rate integer; v_quantity bigint; v_version uuid; v_processed integer:=0;v_failed integer:=0;v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('wf-master-billing-automation',0)) THEN RETURN jsonb_build_object('busy',true); END IF;
  INSERT INTO master_private.automation_runs(kind,status) VALUES('billing','running') RETURNING id INTO v_run;
  FOR v_schedule IN SELECT b.* FROM master_private.billing_schedules b
    JOIN public.organization_subscriptions s ON s.organization_id=b.organization_id AND s.status='active'
    WHERE b.enabled AND b.attempts<5 AND b.retry_after<=now() AND b.next_due<=v_today+CASE WHEN master_private.user_rate(b.organization_id,b.next_due) IS NOT NULL THEN 0 ELSE b.lead_days END
    ORDER BY b.next_due,b.organization_id FOR UPDATE OF b SKIP LOCKED LIMIT 50
  LOOP
    BEGIN
      v_cycle:=date_trunc('month',v_schedule.next_due)::date;
      SELECT invoice_id INTO v_invoice FROM master_private.billing_cycles WHERE organization_id=v_schedule.organization_id AND cycle_month=v_cycle;
      IF NOT FOUND THEN
        -- A separate manual invoice may already cover this month. Ask for review
        -- instead of creating a second recurring charge.
        IF EXISTS(SELECT 1 FROM master_private.invoices i WHERE i.organization_id=v_schedule.organization_id
          AND i.status<>'cancelled' AND date_trunc('month',i.due_on)::date=v_cycle) THEN
          RAISE EXCEPTION 'Já existe uma fatura neste mês' USING ERRCODE='P0001';
        END IF;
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
        last_error=CASE WHEN SQLSTATE='P0001' AND SQLERRM='Já existe uma fatura neste mês' THEN SQLERRM ELSE left(SQLSTATE,5) END,updated_at=clock_timestamp() WHERE organization_id=v_schedule.organization_id;
    END;
  END LOOP;
  UPDATE master_private.automation_runs SET finished_at=clock_timestamp(),processed=v_processed,failed=v_failed,
    status=CASE WHEN v_failed>0 THEN 'completed_with_errors' ELSE 'completed' END WHERE id=v_run;
  RETURN jsonb_build_object('id',v_run,'busy',false,'processed',v_processed,'failed',v_failed);
END;
$$;
