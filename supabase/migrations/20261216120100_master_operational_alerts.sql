-- Informational alerts never suspend organizations or affect attendance.
ALTER TABLE master_private.automation_runs DROP CONSTRAINT automation_runs_kind_check;
ALTER TABLE master_private.automation_runs ADD CONSTRAINT automation_runs_kind_check CHECK(kind IN ('billing','alerts'));
CREATE TABLE master_private.alert_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  capacity_thresholds integer[] NOT NULL DEFAULT ARRAY[70,80,90,100],
  trial_warning_days integer NOT NULL DEFAULT 7 CHECK(trial_warning_days BETWEEN 0 AND 90),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO master_private.alert_settings DEFAULT VALUES;
CREATE TABLE master_private.operational_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK(kind IN ('invoice_overdue','trial_ending','trial_expired','capacity')),
  entity_id uuid NOT NULL,threshold integer, dedupe_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  opened_at timestamptz NOT NULL DEFAULT now(),last_seen_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz
);
CREATE INDEX master_alerts_open_idx ON master_private.operational_alerts(last_seen_at DESC) WHERE status='open';
ALTER TABLE master_private.alert_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.operational_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.alert_settings,master_private.operational_alerts FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.alert_user_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_role text;v_permissions text[];v_result jsonb;v_thresholds integer[];v_days integer;v_reason text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='list' THEN
    v_actor:=master_private.require_permission('dashboard.read');
    SELECT role INTO v_role FROM master_private.staff WHERE user_id=v_actor;v_permissions:=master_private.permissions_for(v_role);
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.opened_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT a.id,a.kind,a.threshold,a.status,a.opened_at,a.last_seen_at,o.nome AS organization_name
      FROM master_private.operational_alerts a JOIN public.organizations o ON o.id=a.organization_id
      WHERE a.status='open' AND ('*'=ANY(v_permissions) OR (a.kind='invoice_overdue' AND 'billing.read'=ANY(v_permissions))
        OR (a.kind IN ('trial_ending','trial_expired','capacity') AND 'customers.read'=ANY(v_permissions)))
      ORDER BY a.opened_at DESC LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='settings' THEN
    v_actor:=master_private.require_permission('dashboard.read');
    SELECT jsonb_build_object('capacity_thresholds',capacity_thresholds,'trial_warning_days',trial_warning_days) INTO v_result FROM master_private.alert_settings WHERE singleton;
    RETURN v_result;
  ELSIF p_action='configure' THEN
    v_actor:=master_private.require_permission('integrations.manage');v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF jsonb_typeof(p_payload->'capacity_thresholds')<>'array' OR jsonb_array_length(p_payload->'capacity_thresholds') NOT BETWEEN 1 AND 8 OR length(v_reason) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Configuração de alertas inválida.' USING ERRCODE='22023'; END IF;
    SELECT array_agg(DISTINCT value::integer ORDER BY value::integer) INTO v_thresholds FROM jsonb_array_elements_text(p_payload->'capacity_thresholds');
    v_days:=(p_payload->>'trial_warning_days')::integer;
    IF v_days IS NULL OR v_days NOT BETWEEN 0 AND 90 OR EXISTS(SELECT 1 FROM unnest(v_thresholds) t WHERE t NOT BETWEEN 1 AND 100)
      OR cardinality(v_thresholds)<>jsonb_array_length(p_payload->'capacity_thresholds') THEN RAISE EXCEPTION 'Limiares inválidos.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.alert_settings SET capacity_thresholds=v_thresholds,trial_warning_days=v_days,updated_at=now() WHERE singleton;
    PERFORM master_private.log_event(v_actor,'automation.alerts_configured','automation',NULL,NULL,NULL,jsonb_build_object('thresholds',to_jsonb(v_thresholds),'trial_warning_days',v_days,'reason',v_reason));
    RETURN jsonb_build_object('updated',true);
  ELSIF p_action='run' THEN
    v_actor:=master_private.require_permission('billing.write');v_result:=master_private.run_operational_alerts();
    PERFORM master_private.log_event(v_actor,'automation.alerts_run_requested','automation',NULL,NULL,NULL,v_result);
    RETURN v_result;
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_alerts(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.alert_user_api(p_action,p_payload); $$;

CREATE FUNCTION master_private.run_operational_alerts() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_run uuid;v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;v_settings master_private.alert_settings%ROWTYPE;v_count integer;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('wf-master-operational-alerts',0)) THEN RETURN jsonb_build_object('busy',true); END IF;
  SELECT * INTO v_settings FROM master_private.alert_settings WHERE singleton;
  INSERT INTO master_private.automation_runs(kind,status) VALUES('alerts','running') RETURNING id INTO v_run;
  INSERT INTO master_private.operational_alerts(organization_id,kind,entity_id,dedupe_key)
    SELECT i.organization_id,'invoice_overdue',i.id,'invoice:'||i.id::text FROM master_private.invoices i
    WHERE i.status IN ('issued','partial') AND i.due_on<v_today
    ON CONFLICT(dedupe_key) DO UPDATE SET status='open',last_seen_at=now(),resolved_at=NULL;
  UPDATE master_private.operational_alerts a SET status='resolved',resolved_at=now()
    WHERE a.kind='invoice_overdue' AND a.status='open' AND NOT EXISTS(SELECT 1 FROM master_private.invoices i WHERE i.id=a.entity_id AND i.status IN ('issued','partial') AND i.due_on<v_today);
  INSERT INTO master_private.operational_alerts(organization_id,kind,entity_id,dedupe_key)
    SELECT s.organization_id,CASE WHEN (s.trial_ends_at AT TIME ZONE 'America/Sao_Paulo')::date<v_today THEN 'trial_expired' ELSE 'trial_ending' END,
      s.organization_id,'trial:'||s.organization_id::text||':'||CASE WHEN (s.trial_ends_at AT TIME ZONE 'America/Sao_Paulo')::date<v_today THEN 'expired' ELSE 'ending' END
    FROM public.organization_subscriptions s WHERE s.status='trialing' AND s.trial_ends_at IS NOT NULL
      AND (s.trial_ends_at AT TIME ZONE 'America/Sao_Paulo')::date<=v_today+v_settings.trial_warning_days
    ON CONFLICT(dedupe_key) DO UPDATE SET status='open',last_seen_at=now(),resolved_at=NULL;
  UPDATE master_private.operational_alerts a SET status='resolved',resolved_at=now()
    WHERE a.kind IN ('trial_ending','trial_expired') AND a.status='open' AND NOT EXISTS(
      SELECT 1 FROM public.organization_subscriptions s WHERE s.organization_id=a.organization_id AND s.status='trialing' AND s.trial_ends_at IS NOT NULL
      AND ((a.kind='trial_expired' AND (s.trial_ends_at AT TIME ZONE 'America/Sao_Paulo')::date<v_today)
        OR (a.kind='trial_ending' AND (s.trial_ends_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN v_today AND v_today+v_settings.trial_warning_days)));
  INSERT INTO master_private.operational_alerts(organization_id,kind,entity_id,threshold,dedupe_key)
    SELECT c.organization_id,'capacity',c.organization_id,t,'capacity:'||c.organization_id::text||':'||t::text
    FROM master_private.employee_capacity c CROSS JOIN unnest(v_settings.capacity_thresholds) t
    WHERE c.employee_limit IS NOT NULL AND c.active_count::numeric*100>=c.employee_limit::numeric*t
    ON CONFLICT(dedupe_key) DO UPDATE SET status='open',last_seen_at=now(),resolved_at=NULL;
  UPDATE master_private.operational_alerts a SET status='resolved',resolved_at=now()
    WHERE a.kind='capacity' AND a.status='open' AND NOT EXISTS(SELECT 1 FROM master_private.employee_capacity c WHERE c.organization_id=a.organization_id
      AND c.employee_limit IS NOT NULL AND a.threshold=ANY(v_settings.capacity_thresholds) AND c.active_count::numeric*100>=c.employee_limit::numeric*a.threshold);
  SELECT count(*) INTO v_count FROM master_private.operational_alerts WHERE status='open';
  UPDATE master_private.automation_runs SET finished_at=clock_timestamp(),processed=v_count,status='completed' WHERE id=v_run;
  RETURN jsonb_build_object('id',v_run,'busy',false,'open_alerts',v_count);
END;
$$;
CREATE FUNCTION public.master_run_operational_alerts() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.run_operational_alerts(); $$;
REVOKE ALL ON FUNCTION master_private.alert_user_api(text,jsonb),master_private.run_operational_alerts() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.master_alerts(text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.master_run_operational_alerts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.alert_user_api(text,jsonb),public.master_alerts(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION master_private.run_operational_alerts(),public.master_run_operational_alerts() TO service_role;
