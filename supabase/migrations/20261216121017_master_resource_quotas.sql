-- Resource limits are opt-in; this migration only counts existing usage.
-- NULL in a configured plan limit means unlimited, not a large sentinel number.
CREATE TABLE master_private.resource_capacity (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  resource text NOT NULL CHECK(resource IN ('companies','members','kiosks','sites')),
  used bigint NOT NULL DEFAULT 0 CHECK(used>=0),
  resource_limit integer CHECK(resource_limit IS NULL OR resource_limit BETWEEN 0 AND 1000000),
  configured boolean NOT NULL DEFAULT false,
  enforced boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,resource),CHECK(NOT enforced OR (configured AND resource_limit IS NOT NULL))
);
CREATE TABLE master_private.plan_resource_limits (
  plan_version_id uuid NOT NULL REFERENCES master_private.plan_versions(id) ON DELETE RESTRICT,
  resource text NOT NULL CHECK(resource IN ('employees','companies','members','kiosks','sites')),
  resource_limit integer CHECK(resource_limit IS NULL OR resource_limit BETWEEN 0 AND 1000000),
  configured_by uuid NOT NULL REFERENCES auth.users(id),configured_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(plan_version_id,resource),CHECK(resource<>'employees' OR resource_limit IS NULL OR resource_limit>0)
);
-- A version remains immutable after its last customer moves to another plan.
-- Include audited historical assignments as well as currently active terms.
CREATE TABLE master_private.plan_version_usage (
  plan_version_id uuid PRIMARY KEY REFERENCES master_private.plan_versions(id) ON DELETE RESTRICT,
  first_assigned_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO master_private.plan_version_usage(plan_version_id,first_assigned_at)
SELECT pv.id,min(a.created_at) FROM master_private.plan_versions pv
JOIN master_private.audit_events a ON a.action='subscription.terms_assigned' AND a.after_data->>'version_id'=pv.id::text
GROUP BY pv.id;
INSERT INTO master_private.plan_version_usage(plan_version_id)
SELECT DISTINCT plan_version_id FROM master_private.subscription_terms ON CONFLICT DO NOTHING;
CREATE TABLE master_private.resource_limit_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request_id uuid NOT NULL UNIQUE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL REFERENCES master_private.plan_versions(id) ON DELETE RESTRICT,
  payload jsonb NOT NULL,actor_id uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.resource_capacity ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.plan_resource_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.plan_version_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.resource_limit_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.resource_capacity,master_private.plan_resource_limits,master_private.plan_version_usage,master_private.resource_limit_changes FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.initialize_resource_capacity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO master_private.resource_capacity(organization_id,resource) SELECT NEW.id,r FROM unnest(ARRAY['companies','members','kiosks','sites']) r;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_resource_capacity_organization AFTER INSERT ON public.organizations FOR EACH ROW EXECUTE FUNCTION master_private.initialize_resource_capacity();

CREATE FUNCTION master_private.track_resource_capacity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_resource text;v_old uuid;v_new uuid;
BEGIN
  IF TG_TABLE_NAME='companies' THEN
    v_resource:='companies';IF TG_OP<>'INSERT' THEN v_old:=OLD.organization_id; END IF;IF TG_OP<>'DELETE' THEN v_new:=NEW.organization_id; END IF;
  ELSIF TG_TABLE_NAME='organization_memberships' THEN
    v_resource:='members';IF TG_OP<>'INSERT' AND OLD.ativo THEN v_old:=OLD.organization_id; END IF;IF TG_OP<>'DELETE' AND NEW.ativo THEN v_new:=NEW.organization_id; END IF;
  ELSIF TG_TABLE_NAME='kiosk_devices' THEN
    v_resource:='kiosks';IF TG_OP<>'INSERT' AND OLD.status<>'revoked' THEN v_old:=OLD.organization_id; END IF;IF TG_OP<>'DELETE' AND NEW.status<>'revoked' THEN v_new:=NEW.organization_id; END IF;
  ELSIF TG_TABLE_NAME='work_sites' THEN
    v_resource:='sites';IF TG_OP<>'INSERT' AND OLD.active THEN v_old:=OLD.organization_id; END IF;IF TG_OP<>'DELETE' AND NEW.active THEN v_new:=NEW.organization_id; END IF;
  ELSE RAISE EXCEPTION 'Recurso desconhecido.' USING ERRCODE='23514'; END IF;
  IF v_old IS NOT DISTINCT FROM v_new THEN RETURN coalesce(NEW,OLD); END IF;
  PERFORM organization_id FROM master_private.resource_capacity WHERE resource=v_resource AND organization_id IN(v_old,v_new) ORDER BY organization_id FOR UPDATE;
  IF v_old IS NOT NULL THEN
    UPDATE master_private.resource_capacity SET used=used-1,updated_at=now() WHERE organization_id=v_old AND resource=v_resource AND used>0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contagem de recursos inconsistente; atualização recusada.' USING ERRCODE='23514'; END IF;
  END IF;
  IF v_new IS NOT NULL THEN
    UPDATE master_private.resource_capacity SET used=used+1,updated_at=now()
      WHERE organization_id=v_new AND resource=v_resource AND (NOT enforced OR used<resource_limit);
    IF NOT FOUND THEN
      IF NOT EXISTS(SELECT 1 FROM master_private.resource_capacity WHERE organization_id=v_new AND resource=v_resource) THEN RAISE EXCEPTION 'Controle de recurso indisponível.' USING ERRCODE='23514'; END IF;
      RAISE EXCEPTION 'Limite contratado para este recurso atingido. Solicite ampliação à plataforma.' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN coalesce(NEW,OLD);
END;
$$;
CREATE TRIGGER master_track_companies AFTER INSERT OR UPDATE OF organization_id OR DELETE ON public.companies FOR EACH ROW EXECUTE FUNCTION master_private.track_resource_capacity();
CREATE TRIGGER master_track_members AFTER INSERT OR UPDATE OF organization_id,ativo OR DELETE ON public.organization_memberships FOR EACH ROW EXECUTE FUNCTION master_private.track_resource_capacity();
CREATE TRIGGER master_track_kiosks AFTER INSERT OR UPDATE OF organization_id,status OR DELETE ON public.kiosk_devices FOR EACH ROW EXECUTE FUNCTION master_private.track_resource_capacity();
CREATE TRIGGER master_track_sites AFTER INSERT OR UPDATE OF organization_id,active OR DELETE ON public.work_sites FOR EACH ROW EXECUTE FUNCTION master_private.track_resource_capacity();
INSERT INTO master_private.resource_capacity(organization_id,resource,used)
SELECT o.id,r.resource,CASE r.resource
  WHEN 'companies' THEN (SELECT count(*) FROM public.companies x WHERE x.organization_id=o.id)
  WHEN 'members' THEN (SELECT count(*) FROM public.organization_memberships x WHERE x.organization_id=o.id AND x.ativo)
  WHEN 'kiosks' THEN (SELECT count(*) FROM public.kiosk_devices x WHERE x.organization_id=o.id AND x.status<>'revoked')
  ELSE (SELECT count(*) FROM public.work_sites x WHERE x.organization_id=o.id AND x.active) END
FROM public.organizations o CROSS JOIN (VALUES('companies'),('members'),('kiosks'),('sites')) r(resource);

-- Serialize assigning a plan against configuration changes, including under
-- repeatable-read isolation. A no-op write creates a row version for conflicts.
CREATE FUNCTION master_private.lock_plan_version_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=NEW.organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='23503'; END IF;
  UPDATE master_private.plan_versions SET version=version WHERE id=NEW.plan_version_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Versão do plano não encontrada.' USING ERRCODE='23503'; END IF;
  INSERT INTO master_private.plan_version_usage(plan_version_id) VALUES(NEW.plan_version_id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_lock_plan_assignment BEFORE INSERT OR UPDATE OF plan_version_id ON master_private.subscription_terms FOR EACH ROW EXECUTE FUNCTION master_private.lock_plan_version_assignment();

CREATE FUNCTION master_private.resource_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_version uuid;v_org uuid;v_request uuid;v_reason text;v_item jsonb;v_resource text;v_limit integer;
  v_count integer;v_seen text[]:=ARRAY[]::text[];v_result jsonb;v_plan master_private.plan_versions%ROWTYPE;
  v_emp master_private.employee_capacity%ROWTYPE;v_cap record;v_previous master_private.resource_limit_changes%ROWTYPE;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='plan.get' THEN
    v_actor:=master_private.require_permission('plans.read');v_version:=(p_payload->>'version_id')::uuid;
    IF NOT EXISTS(SELECT 1 FROM master_private.plan_versions WHERE id=v_version) THEN RAISE EXCEPTION 'Versão do plano não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('resource',r.resource,'limit',l.resource_limit,'configured',l.resource IS NOT NULL) ORDER BY r.position),'[]'::jsonb) INTO v_result
    FROM (VALUES('employees',1),('companies',2),('members',3),('kiosks',4),('sites',5)) r(resource,position)
    LEFT JOIN master_private.plan_resource_limits l ON l.plan_version_id=v_version AND l.resource=r.resource;
    RETURN jsonb_build_object('items',v_result,'locked',EXISTS(SELECT 1 FROM master_private.plan_version_usage WHERE plan_version_id=v_version));
  ELSIF p_action='plan.save' THEN
    v_actor:=master_private.require_permission('plans.write');v_version:=(p_payload->>'version_id')::uuid;
    IF jsonb_typeof(p_payload->'limits') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'limits')<>5 THEN RAISE EXCEPTION 'Informe os cinco limites do plano.' USING ERRCODE='22023'; END IF;
    SELECT pv.* INTO v_plan FROM master_private.plan_versions pv JOIN master_private.plans p ON p.id=pv.plan_id WHERE pv.id=v_version AND p.status<>'archived' FOR UPDATE OF pv;
    IF NOT FOUND THEN RAISE EXCEPTION 'Versão indisponível.' USING ERRCODE='22023'; END IF;
    IF EXISTS(SELECT 1 FROM master_private.plan_version_usage WHERE plan_version_id=v_version) THEN RAISE EXCEPTION 'Esta versão já está contratada; crie uma nova versão.' USING ERRCODE='55000'; END IF;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_payload->'limits') LOOP
      v_resource:=coalesce(v_item->>'resource','');
      IF v_resource NOT IN ('employees','companies','members','kiosks','sites') OR v_resource=ANY(v_seen)
        OR NOT (v_item ? 'limit') OR jsonb_typeof(v_item->'limit') NOT IN ('number','null') THEN RAISE EXCEPTION 'Recurso inválido ou repetido.' USING ERRCODE='22023'; END IF;
      v_seen:=array_append(v_seen,v_resource);v_limit:=nullif(v_item->>'limit','')::integer;
      IF v_limit IS NOT NULL AND (v_limit<0 OR v_limit>1000000 OR (v_resource='employees' AND v_limit=0)) THEN RAISE EXCEPTION 'Limite inválido.' USING ERRCODE='22023'; END IF;
      INSERT INTO master_private.plan_resource_limits(plan_version_id,resource,resource_limit,configured_by) VALUES(v_version,v_resource,v_limit,v_actor)
        ON CONFLICT(plan_version_id,resource) DO UPDATE SET resource_limit=excluded.resource_limit,configured_by=v_actor,configured_at=now();
      IF v_resource='employees' THEN UPDATE master_private.plan_versions SET employee_limit=v_limit WHERE id=v_version; END IF;
    END LOOP;
    PERFORM master_private.log_event(v_actor,'plan.limits_configured','plan_version',v_version,NULL,NULL,jsonb_build_object('limits',p_payload->'limits'));
    RETURN jsonb_build_object('id',v_version);
  ELSIF p_action='customer.get' THEN
    v_actor:=master_private.require_permission('customers.read');v_org:=(p_payload->>'organization_id')::uuid;
    SELECT t.plan_version_id INTO v_version FROM public.organization_subscriptions s LEFT JOIN master_private.subscription_terms t ON t.organization_id=s.organization_id WHERE s.organization_id=v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.position),'[]'::jsonb) INTO v_result FROM (
      SELECT x.resource,x.position,x.used,x.resource_limit,x.configured,x.enforced,l.resource IS NOT NULL AS plan_configured,l.resource_limit AS plan_limit
      FROM (
        SELECT 'employees'::text AS resource,1 AS position,c.active_count AS used,c.employee_limit AS resource_limit,true AS configured,c.enforced FROM master_private.employee_capacity c WHERE c.organization_id=v_org
        UNION ALL SELECT c.resource,CASE c.resource WHEN 'companies' THEN 2 WHEN 'members' THEN 3 WHEN 'kiosks' THEN 4 ELSE 5 END,c.used,c.resource_limit,c.configured,c.enforced FROM master_private.resource_capacity c WHERE c.organization_id=v_org
      ) x LEFT JOIN master_private.plan_resource_limits l ON l.plan_version_id=v_version AND l.resource=x.resource
    ) r;
    RETURN jsonb_build_object('items',v_result,'version_id',v_version,'applied_version_id',
      (SELECT plan_version_id FROM master_private.resource_limit_changes WHERE organization_id=v_org ORDER BY created_at DESC,id DESC LIMIT 1));
  ELSIF p_action='customer.apply_plan' THEN
    v_actor:=master_private.require_permission('terms.write');v_org:=(p_payload->>'organization_id')::uuid;v_version:=(p_payload->>'version_id')::uuid;
    v_request:=(p_payload->>'request_id')::uuid;v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF v_org IS NULL OR v_version IS NULL OR v_request IS NULL OR length(v_reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Dados da alteração inválidos.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=v_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_previous FROM master_private.resource_limit_changes WHERE request_id=v_request;
    IF FOUND THEN
      IF v_previous.organization_id<>v_org OR v_previous.plan_version_id<>v_version OR v_previous.actor_id<>v_actor OR v_previous.payload IS DISTINCT FROM p_payload THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_previous.id,'replayed',true);
    END IF;
    IF NOT EXISTS(SELECT 1 FROM master_private.subscription_terms WHERE organization_id=v_org AND plan_version_id=v_version) THEN RAISE EXCEPTION 'O plano contratado foi alterado; atualize a tela.' USING ERRCODE='40001'; END IF;
    SELECT count(*) INTO v_count FROM master_private.plan_resource_limits WHERE plan_version_id=v_version;
    IF v_count<>5 THEN RAISE EXCEPTION 'Configure todos os limites desta versão antes de aplicá-la.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_emp FROM master_private.employee_capacity WHERE organization_id=v_org FOR UPDATE;
    IF NOT FOUND OR v_emp.employee_limit IS NULL THEN RAISE EXCEPTION 'Controle de funcionários indisponível.' USING ERRCODE='23514'; END IF;
    PERFORM resource FROM master_private.resource_capacity WHERE organization_id=v_org ORDER BY resource FOR UPDATE;
    IF (SELECT count(*) FROM master_private.resource_capacity WHERE organization_id=v_org)<>4 THEN RAISE EXCEPTION 'Controle de recursos incompleto.' USING ERRCODE='23514'; END IF;
    FOR v_cap IN SELECT l.resource,l.resource_limit,c.used FROM master_private.plan_resource_limits l
      JOIN master_private.resource_capacity c ON c.organization_id=v_org AND c.resource=l.resource WHERE l.plan_version_id=v_version LOOP
      IF v_cap.resource_limit IS NOT NULL AND v_cap.used>v_cap.resource_limit THEN RAISE EXCEPTION 'O consumo atual de % excede o limite do plano para %; nenhum dado foi alterado.',v_cap.used,v_cap.resource USING ERRCODE='23514'; END IF;
    END LOOP;
    SELECT resource_limit INTO v_limit FROM master_private.plan_resource_limits WHERE plan_version_id=v_version AND resource='employees';
    IF v_limit IS NOT NULL AND v_emp.active_count>v_limit THEN RAISE EXCEPTION 'O plano comporta % funcionários, mas há % ativos; nenhum dado foi alterado.',v_limit,v_emp.active_count USING ERRCODE='23514'; END IF;
    PERFORM master_private.capacity_api('configure',jsonb_build_object('organization_id',v_org,'employee_limit',coalesce(v_limit,v_emp.employee_limit),
      'enforced',v_limit IS NOT NULL,'reason',v_reason,'request_id',v_request));
    UPDATE master_private.resource_capacity c SET resource_limit=l.resource_limit,configured=true,enforced=(l.resource_limit IS NOT NULL),updated_at=now()
      FROM master_private.plan_resource_limits l WHERE c.organization_id=v_org AND l.plan_version_id=v_version AND c.resource=l.resource;
    INSERT INTO master_private.resource_limit_changes(request_id,organization_id,plan_version_id,payload,actor_id) VALUES(v_request,v_org,v_version,p_payload,v_actor) RETURNING id INTO v_request;
    PERFORM master_private.log_event(v_actor,'plan.limits_applied','organization',v_org,v_org,NULL,jsonb_build_object('plan_version_id',v_version,'reason',v_reason));
    RETURN jsonb_build_object('id',v_request,'replayed',false);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_resources(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.resource_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.initialize_resource_capacity(),master_private.track_resource_capacity(),master_private.lock_plan_version_assignment(),master_private.resource_api(text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.master_resources(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION master_private.resource_api(text,jsonb),public.master_resources(text,jsonb) TO authenticated;
