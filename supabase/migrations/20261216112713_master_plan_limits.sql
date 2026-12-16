-- Apply transactionally: trigger creation locks writes while the initial counts
-- are populated. Existing organizations keep enforcement disabled until an
-- authorized operator explicitly enables it.
CREATE TABLE master_private.employee_capacity (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
  active_count bigint NOT NULL DEFAULT 0 CHECK (active_count >= 0),
  employee_limit integer CHECK (employee_limit IS NULL OR employee_limit > 0),
  enforced boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enforced OR employee_limit IS NOT NULL)
);
ALTER TABLE master_private.employee_capacity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.employee_capacity FROM PUBLIC, anon, authenticated;

CREATE TABLE master_private.capacity_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  employee_limit integer NOT NULL CHECK(employee_limit > 0),
  enforced boolean NOT NULL,
  reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 5 AND 500),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.capacity_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.capacity_changes FROM PUBLIC, anon, authenticated;

CREATE FUNCTION master_private.initialize_employee_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO master_private.employee_capacity(organization_id) VALUES(NEW.id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_employee_capacity_organization AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION master_private.initialize_employee_capacity();

CREATE FUNCTION master_private.synchronize_employee_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_count bigint; v_enforced boolean;
BEGIN
  SELECT active_count,enforced INTO v_count,v_enforced FROM master_private.employee_capacity
    WHERE organization_id=NEW.organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Controle de capacidade indisponível para a organização.' USING ERRCODE='23514'; END IF;
  IF v_enforced AND NEW.employee_limit<v_count THEN
    RAISE EXCEPTION 'O limite de % é menor que os % funcionários ativos. Nenhum funcionário foi alterado.',NEW.employee_limit,v_count USING ERRCODE='23514';
  END IF;
  UPDATE master_private.employee_capacity SET employee_limit=NEW.employee_limit,updated_at=now()
    WHERE organization_id=NEW.organization_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_sync_employee_limit AFTER INSERT OR UPDATE OF employee_limit ON public.organization_subscriptions
FOR EACH ROW EXECUTE FUNCTION master_private.synchronize_employee_limit();

CREATE FUNCTION master_private.track_active_employees() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_old uuid; v_new uuid; v_count bigint;
BEGIN
  IF TG_OP<>'INSERT' AND OLD.ativo THEN v_old:=OLD.organization_id; END IF;
  IF TG_OP<>'DELETE' AND NEW.ativo THEN v_new:=NEW.organization_id; END IF;
  IF v_old IS NOT DISTINCT FROM v_new THEN RETURN coalesce(NEW,OLD); END IF;
  -- A stable order prevents opposite tenant transfers from deadlocking each other.
  PERFORM organization_id FROM master_private.employee_capacity
    WHERE organization_id IN (v_old,v_new) ORDER BY organization_id FOR UPDATE;
  IF v_old IS NOT NULL THEN
    UPDATE master_private.employee_capacity SET active_count=active_count-1,updated_at=now()
      WHERE organization_id=v_old AND active_count>0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contagem de funcionários inconsistente; atualização recusada.' USING ERRCODE='23514'; END IF;
  END IF;
  IF v_new IS NOT NULL THEN
    UPDATE master_private.employee_capacity SET active_count=active_count+1,updated_at=now()
      WHERE organization_id=v_new AND (NOT enforced OR active_count<employee_limit)
      RETURNING active_count INTO v_count;
    IF NOT FOUND THEN
      IF NOT EXISTS(SELECT 1 FROM master_private.employee_capacity WHERE organization_id=v_new) THEN
        RAISE EXCEPTION 'Controle de capacidade indisponível para a organização.' USING ERRCODE='23514';
      END IF;
      RAISE EXCEPTION 'Limite de funcionários ativos atingido. Solicite ampliação à plataforma.' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN coalesce(NEW,OLD);
END;
$$;
CREATE TRIGGER master_track_active_employees AFTER INSERT OR UPDATE OF ativo,organization_id OR DELETE ON public.employees
FOR EACH ROW EXECUTE FUNCTION master_private.track_active_employees();

-- CREATE TRIGGER holds a write-conflicting table lock until the migration
-- transaction commits, making this baseline consistent with later increments.
INSERT INTO master_private.employee_capacity(organization_id,active_count,employee_limit)
SELECT o.id,count(e.id) FILTER (WHERE e.ativo),s.employee_limit
FROM public.organizations o LEFT JOIN public.employees e ON e.organization_id=o.id
LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
GROUP BY o.id,s.employee_limit;

CREATE FUNCTION master_private.capacity_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid; v_org uuid; v_id uuid; v_limit integer; v_enforced boolean; v_reason text;
  v_before master_private.employee_capacity%ROWTYPE; v_prior master_private.capacity_changes%ROWTYPE;
  v_result jsonb;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  v_org:=(p_payload->>'organization_id')::uuid;
  IF p_action='status' THEN
    v_actor:=master_private.require_permission('customers.read');
    SELECT jsonb_build_object('organization_id',c.organization_id,'employee_limit',c.employee_limit,'active_count',c.active_count,
      'enforced',c.enforced,'plan_limit',pv.employee_limit,'available',CASE WHEN c.employee_limit IS NULL THEN NULL ELSE greatest(c.employee_limit-c.active_count,0) END,
      'excess',CASE WHEN c.employee_limit IS NULL THEN NULL ELSE greatest(c.active_count-c.employee_limit,0) END) INTO v_result
    FROM master_private.employee_capacity c LEFT JOIN master_private.subscription_terms t ON t.organization_id=c.organization_id
      LEFT JOIN master_private.plan_versions pv ON pv.id=t.plan_version_id WHERE c.organization_id=v_org;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Organização não encontrada.' USING ERRCODE='22023'; END IF;
    RETURN v_result;
  ELSIF p_action='configure' THEN
    v_actor:=master_private.require_permission('terms.write');
    v_id:=(p_payload->>'request_id')::uuid;v_limit:=(p_payload->>'employee_limit')::integer;
    v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF p_payload->'enforced' NOT IN ('true'::jsonb,'false'::jsonb) OR p_payload->'enforced' IS NULL THEN
      RAISE EXCEPTION 'Informe se a aplicação do limite está ativa.' USING ERRCODE='22023'; END IF;
    v_enforced:=(p_payload->>'enforced')::boolean;
    IF v_org IS NULL OR v_id IS NULL OR v_limit IS NULL OR v_limit NOT BETWEEN 1 AND 1000000 OR length(v_reason) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Dados do limite inválidos.' USING ERRCODE='22023'; END IF;
    -- Subscription first, capacity second: this also matches legacy direct updates.
    PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=v_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_before FROM master_private.employee_capacity WHERE organization_id=v_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Controle de capacidade indisponível.' USING ERRCODE='23514'; END IF;
    SELECT * INTO v_prior FROM master_private.capacity_changes WHERE request_id=v_id;
    IF FOUND THEN
      IF v_prior.organization_id<>v_org OR v_prior.employee_limit<>v_limit OR v_prior.enforced<>v_enforced OR v_prior.reason<>v_reason OR v_prior.actor_id<>v_actor THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_prior.id,'replayed',true);
    END IF;
    IF v_enforced AND v_before.active_count>v_limit THEN
      RAISE EXCEPTION 'Há % funcionários ativos, % acima do limite solicitado. Nenhum funcionário foi alterado.',v_before.active_count,v_before.active_count-v_limit USING ERRCODE='23514'; END IF;
    UPDATE master_private.employee_capacity SET enforced=v_enforced WHERE organization_id=v_org;
    UPDATE public.organization_subscriptions SET employee_limit=v_limit,updated_at=now() WHERE organization_id=v_org;
    INSERT INTO master_private.capacity_changes(request_id,organization_id,employee_limit,enforced,reason,actor_id)
      VALUES(v_id,v_org,v_limit,v_enforced,v_reason,v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'capacity.configured','organization',v_org,v_org,
      jsonb_build_object('limit',v_before.employee_limit,'enforced',v_before.enforced,'active_count',v_before.active_count),
      jsonb_build_object('limit',v_limit,'enforced',v_enforced,'reason',v_reason));
    RETURN jsonb_build_object('id',v_id,'replayed',false);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;

CREATE FUNCTION public.master_capacity(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.capacity_api(p_action,p_payload); $$;
CREATE FUNCTION master_private.client_capacity_api(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=auth.uid();v_result jsonb;
BEGIN
  IF v_user IS NULL OR NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=p_organization_id AND user_id=v_user AND ativo AND role IN ('owner','admin')) THEN
    RAISE EXCEPTION 'Acesso à assinatura não autorizado.' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object('employee_limit',employee_limit,'active_count',active_count,'enforced',enforced,
    'available',CASE WHEN employee_limit IS NULL THEN NULL ELSE greatest(employee_limit-active_count,0) END,
    'excess',CASE WHEN employee_limit IS NULL THEN NULL ELSE greatest(active_count-employee_limit,0) END) INTO v_result
    FROM master_private.employee_capacity WHERE organization_id=p_organization_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'Organização não encontrada.' USING ERRCODE='22023'; END IF;
  RETURN v_result;
END;
$$;
CREATE FUNCTION public.client_capacity(p_organization_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.client_capacity_api(p_organization_id); $$;
REVOKE ALL ON FUNCTION master_private.initialize_employee_capacity() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION master_private.synchronize_employee_limit() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION master_private.track_active_employees() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION master_private.capacity_api(text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION master_private.client_capacity_api(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.master_capacity(text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.client_capacity(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION master_private.capacity_api(text,jsonb),master_private.client_capacity_api(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_capacity(text,jsonb),public.client_capacity(uuid) TO authenticated;
