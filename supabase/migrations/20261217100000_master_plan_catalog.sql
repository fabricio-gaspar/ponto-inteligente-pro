-- Starter plans have no invented prices or limits. Linking an existing trial
-- records only the intended commercial plan; operational entitlements stay put.
CREATE FUNCTION master_private.plan_catalog_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_org uuid;v_plan uuid;v_version uuid;v_row record;v_existing master_private.subscription_terms%ROWTYPE;
  v_name text;v_code text;v_description text;v_source master_private.plans%ROWTYPE;v_source_version master_private.plan_versions%ROWTYPE;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='ensure_defaults' THEN
    v_actor:=master_private.require_permission('plans.write');
    PERFORM pg_advisory_xact_lock(hashtextextended('wf-master-plan-catalog',0));
    FOR v_row IN SELECT * FROM (VALUES ('essencial','Essencial'),('profissional','Profissional'),('empresarial','Empresarial')) AS r(code,name) LOOP
      SELECT id INTO v_plan FROM master_private.plans WHERE code=v_row.code;
      IF v_plan IS NULL THEN
        INSERT INTO master_private.plans(code,name,description,created_by) VALUES(v_row.code,v_row.name,'Condições comerciais pendentes',v_actor) RETURNING id INTO v_plan;
        INSERT INTO master_private.plan_versions(plan_id,version,monthly_cents,employee_limit,created_by) VALUES(v_plan,1,NULL,NULL,v_actor);
        PERFORM master_private.log_event(v_actor,'plan.created','plan',v_plan,NULL,NULL,jsonb_build_object('code',v_row.code,'name',v_row.name,'status','draft'));
      END IF;
    END LOOP;
    RETURN jsonb_build_object('created_or_existing',3);
  ELSIF p_action='edit' THEN
    v_actor:=master_private.require_permission('plans.write');v_plan:=(p_payload->>'plan_id')::uuid;
    v_name:=btrim(coalesce(p_payload->>'name',''));v_description:=btrim(coalesce(p_payload->>'description',''));
    IF length(v_name) NOT BETWEEN 2 AND 100 OR length(v_description)>1000 THEN RAISE EXCEPTION 'Informe nome e descrição válidos.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_source FROM master_private.plans WHERE id=v_plan FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.plans SET name=v_name,description=v_description WHERE id=v_plan;
    PERFORM master_private.log_event(v_actor,'plan.edited','plan',v_plan,NULL,jsonb_build_object('name',v_source.name,'description',v_source.description),jsonb_build_object('name',v_name,'description',v_description));
    RETURN jsonb_build_object('id',v_plan);
  ELSIF p_action='duplicate' THEN
    v_actor:=master_private.require_permission('plans.write');v_plan:=(p_payload->>'plan_id')::uuid;
    v_name:=btrim(coalesce(p_payload->>'name',''));v_code:=lower(btrim(coalesce(p_payload->>'code','')));
    IF length(v_name) NOT BETWEEN 2 AND 100 OR v_code !~ '^[a-z0-9][a-z0-9_-]{1,39}$' THEN RAISE EXCEPTION 'Informe nome e código válidos.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_source FROM master_private.plans WHERE id=v_plan;
    IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_source_version FROM master_private.plan_versions WHERE plan_id=v_plan ORDER BY version DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Versão do plano não encontrada.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.plans(code,name,description,created_by) VALUES(v_code,v_name,v_source.description,v_actor) RETURNING id INTO v_plan;
    INSERT INTO master_private.plan_versions(plan_id,version,monthly_cents,employee_limit,features,created_by)
      VALUES(v_plan,1,v_source_version.monthly_cents,v_source_version.employee_limit,v_source_version.features,v_actor) RETURNING id INTO v_version;
    INSERT INTO master_private.plan_resource_limits(plan_version_id,resource,resource_limit,configured_by)
      SELECT v_version,resource,resource_limit,v_actor FROM master_private.plan_resource_limits WHERE plan_version_id=v_source_version.id;
    PERFORM master_private.log_event(v_actor,'plan.duplicated','plan',v_plan,NULL,NULL,jsonb_build_object('source_plan_id',v_source.id,'code',v_code));
    RETURN jsonb_build_object('id',v_plan,'version_id',v_version);
  ELSIF p_action='link_trial' THEN
    v_actor:=master_private.require_permission('terms.write');v_org:=(p_payload->>'organization_id')::uuid;
    IF v_org IS NULL THEN RAISE EXCEPTION 'Informe a organização.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=v_org AND status='trialing' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Esta ação é exclusiva para uma avaliação existente.' USING ERRCODE='22023'; END IF;
    SELECT pv.id INTO v_version FROM master_private.plans p JOIN master_private.plan_versions pv ON pv.plan_id=p.id
      WHERE p.code='profissional' AND p.status<>'archived' ORDER BY pv.version DESC LIMIT 1;
    IF v_version IS NULL THEN RAISE EXCEPTION 'Crie primeiro o plano Profissional.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_existing FROM master_private.subscription_terms WHERE organization_id=v_org FOR UPDATE;
    IF FOUND THEN
      IF v_existing.plan_version_id=v_version AND v_existing.monthly_cents IS NULL THEN RETURN jsonb_build_object('replayed',true,'version_id',v_version); END IF;
      RAISE EXCEPTION 'Já existem condições comerciais; revise-as antes de alterar.' USING ERRCODE='55000';
    END IF;
    INSERT INTO master_private.subscription_terms(organization_id,plan_version_id,monthly_cents,starts_on,created_by)
      VALUES(v_org,v_version,NULL,(now() AT TIME ZONE 'America/Sao_Paulo')::date,v_actor);
    PERFORM master_private.log_event(v_actor,'subscription.trial_plan_linked','subscription',v_org,v_org,NULL,jsonb_build_object('version_id',v_version,'monthly_cents',NULL));
    RETURN jsonb_build_object('replayed',false,'version_id',v_version);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_plan_catalog(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.plan_catalog_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.plan_catalog_api(text,jsonb),public.master_plan_catalog(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.plan_catalog_api(text,jsonb),public.master_plan_catalog(text,jsonb) TO authenticated;
