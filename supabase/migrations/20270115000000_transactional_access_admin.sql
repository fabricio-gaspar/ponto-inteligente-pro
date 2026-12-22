-- The service authenticates the caller; recheck authorization under the same
-- locks as the membership change. Administrative customer holds/archive take
-- the organization lock first as well and intentionally remain unaffected.
CREATE OR REPLACE FUNCTION public.manage_organization_member(
  p_organization_id uuid,
  p_actor_id uuid,
  p_user_id uuid,
  p_action text,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_role public.organization_role;
  v_platform_admin boolean;
  v_target_role public.organization_role;
  v_target_active boolean;
BEGIN
  -- Each statement must see the preceding lock holder's committed changes.
  -- A repeatable-read snapshot could otherwise retain a stale owner count.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Controle de acesso exige READ COMMITTED.' USING ERRCODE = 'P4106';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('change-role', 'deactivate') OR
    (p_action = 'change-role' AND (p_role IS NULL OR p_role NOT IN ('owner', 'admin', 'manager', 'operator', 'auditor'))) THEN
    RAISE EXCEPTION 'Ação ou perfil inválido.' USING ERRCODE = 'P4100';
  END IF;

  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organização não encontrada.' USING ERRCODE = 'P4102';
  END IF;

  -- Lock the authorization row too: other workflows can modify memberships
  -- without taking the organization lock, including invitations.
  PERFORM 1 FROM public.platform_administrators WHERE user_id = p_actor_id FOR SHARE;
  v_platform_admin := FOUND;
  IF NOT v_platform_admin THEN
    SELECT role INTO v_actor_role FROM public.organization_memberships
      WHERE organization_id = p_organization_id AND user_id = p_actor_id AND ativo = true
      FOR SHARE;
    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Sem permissão para gerenciar membros.' USING ERRCODE = 'P4101';
    END IF;
  END IF;

  SELECT role, ativo INTO v_target_role, v_target_active
    FROM public.organization_memberships
    WHERE organization_id = p_organization_id AND user_id = p_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vínculo não encontrado.' USING ERRCODE = 'P4102';
  END IF;

  IF (v_target_role = 'owner' OR (p_action = 'change-role' AND p_role = 'owner'))
    AND NOT v_platform_admin AND v_actor_role <> 'owner' THEN
    RAISE EXCEPTION 'Somente o proprietário pode alterar ou desativar outro proprietário.' USING ERRCODE = 'P4103';
  END IF;
  IF p_action = 'deactivate' AND p_user_id = p_actor_id THEN
    RAISE EXCEPTION 'Você não pode desativar seu próprio acesso.' USING ERRCODE = 'P4104';
  END IF;
  IF v_target_active AND v_target_role = 'owner'
    AND (p_action = 'deactivate' OR p_role <> 'owner')
    AND (SELECT count(*) FROM public.organization_memberships
      WHERE organization_id = p_organization_id AND ativo = true AND role = 'owner') <= 1 THEN
    RAISE EXCEPTION 'A organização precisa manter ao menos um proprietário.' USING ERRCODE = 'P4105';
  END IF;

  IF p_action = 'change-role' THEN
    UPDATE public.organization_memberships SET role = p_role::public.organization_role
      WHERE organization_id = p_organization_id AND user_id = p_user_id;
    INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
      VALUES (p_organization_id, 'ORGANIZATION_ROLE_CHANGED', 'organization_membership', p_user_id::text,
        p_actor_id, jsonb_build_object('previousRole', v_target_role, 'role', p_role));
  ELSE
    UPDATE public.organization_memberships SET ativo = false
      WHERE organization_id = p_organization_id AND user_id = p_user_id;
    INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
      VALUES (p_organization_id, 'ORGANIZATION_USER_DEACTIVATED', 'organization_membership', p_user_id::text,
        p_actor_id, jsonb_build_object('role', v_target_role));
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.manage_organization_member(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_organization_member(uuid, uuid, uuid, text, text) TO service_role;
