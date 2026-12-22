-- Runs inside verify.sql's disposable savepoint; all identities are synthetic.
DO $$
DECLARE f regprocedure := 'public.manage_organization_member(uuid,uuid,uuid,text,text)'::regprocedure;
BEGIN
  IF has_function_privilege('anon', f, 'EXECUTE')
    OR has_function_privilege('authenticated', f, 'EXECUTE')
    OR NOT has_function_privilege('service_role', f, 'EXECUTE')
    OR (SELECT prosecdef FROM pg_proc WHERE oid = f)
    OR EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = f AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    RAISE EXCEPTION 'Permissões indevidas ou SECURITY DEFINER no controle de acesso';
  END IF;
END $$;

INSERT INTO auth.users (id, email) VALUES
  ('10000000-0000-4000-8000-000000000004', 'access-admin@example.test'),
  ('10000000-0000-4000-8000-000000000005', 'access-owner@example.test'),
  ('10000000-0000-4000-8000-000000000006', 'access-inactive@example.test'),
  ('10000000-0000-4000-8000-000000000007', 'access-manager@example.test'),
  ('10000000-0000-4000-8000-000000000008', 'access-platform@example.test');
INSERT INTO public.organization_memberships (organization_id, user_id, role, ativo) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'admin', true),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'owner', true),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', 'owner', false),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000007', 'manager', true);
INSERT INTO public.platform_administrators (user_id) VALUES ('10000000-0000-4000-8000-000000000008');

SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.manage_organization_member('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'deactivate', NULL);
    RAISE EXCEPTION 'authenticated conseguiu executar a função';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$
DECLARE
  org constant uuid := '20000000-0000-4000-8000-000000000001';
  owner_a constant uuid := '10000000-0000-4000-8000-000000000001';
  owner_b constant uuid := '10000000-0000-4000-8000-000000000005';
  inactive constant uuid := '10000000-0000-4000-8000-000000000006';
  admin constant uuid := '10000000-0000-4000-8000-000000000004';
  manager constant uuid := '10000000-0000-4000-8000-000000000007';
  platform constant uuid := '10000000-0000-4000-8000-000000000008';
  other_tenant constant uuid := '10000000-0000-4000-8000-000000000002';
BEGIN
  BEGIN
    PERFORM public.manage_organization_member(org, admin, owner_b, 'deactivate', NULL);
    RAISE EXCEPTION 'Administrador desativou proprietário com outro proprietário ativo';
  EXCEPTION WHEN SQLSTATE 'P4103' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, admin, owner_b, 'change-role', 'operator');
    RAISE EXCEPTION 'Administrador alterou perfil de proprietário';
  EXCEPTION WHEN SQLSTATE 'P4103' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, admin, manager, 'change-role', 'owner');
    RAISE EXCEPTION 'Administrador promoveu proprietário';
  EXCEPTION WHEN SQLSTATE 'P4103' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, manager, owner_b, 'deactivate', NULL);
    RAISE EXCEPTION 'Gestor conseguiu alterar membro';
  EXCEPTION WHEN SQLSTATE 'P4101' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, inactive, owner_b, 'deactivate', NULL);
    RAISE EXCEPTION 'Proprietário inativo conseguiu alterar membro';
  EXCEPTION WHEN SQLSTATE 'P4101' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, other_tenant, owner_b, 'deactivate', NULL);
    RAISE EXCEPTION 'Ator de outra organização conseguiu alterar membro';
  EXCEPTION WHEN SQLSTATE 'P4101' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, owner_a, other_tenant, 'deactivate', NULL);
    RAISE EXCEPTION 'Membro de outra organização foi alterado';
  EXCEPTION WHEN SQLSTATE 'P4102' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, owner_a, owner_a, 'deactivate', NULL);
    RAISE EXCEPTION 'Proprietário desativou a si mesmo';
  EXCEPTION WHEN SQLSTATE 'P4104' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, owner_a, manager, 'change-role', 'invalido');
    RAISE EXCEPTION 'Perfil inválido aceito';
  EXCEPTION WHEN SQLSTATE 'P4100' THEN NULL; END;

  IF NOT public.manage_organization_member(org, admin, manager, 'change-role', 'operator') THEN
    RAISE EXCEPTION 'Administrador não conseguiu alterar perfil permitido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = org AND user_id = manager AND role = 'operator' AND ativo)
    OR NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE organization_id = org AND user_id = admin AND entity_id = manager::text
      AND action = 'ORGANIZATION_ROLE_CHANGED' AND details = '{"previousRole":"manager","role":"operator"}'::jsonb) THEN
    RAISE EXCEPTION 'Alteração de perfil ou auditoria incorreta';
  END IF;
  IF NOT public.manage_organization_member(org, admin, '10000000-0000-4000-8000-000000000003', 'deactivate', NULL) THEN
    RAISE EXCEPTION 'Administrador não conseguiu desativar não proprietário';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = org AND user_id = '10000000-0000-4000-8000-000000000003' AND NOT ativo)
    OR NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE organization_id = org AND user_id = admin AND entity_id = '10000000-0000-4000-8000-000000000003'
      AND action = 'ORGANIZATION_USER_DEACTIVATED' AND details = '{"role":"operator"}'::jsonb) THEN
    RAISE EXCEPTION 'Administrador não conseguiu desativar não proprietário com auditoria';
  END IF;
  IF NOT public.manage_organization_member(org, owner_a, owner_b, 'deactivate', NULL) THEN
    RAISE EXCEPTION 'Proprietário não conseguiu desativar outro proprietário';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = org AND user_id = owner_b AND NOT ativo)
    OR NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE organization_id = org AND user_id = owner_a AND entity_id = owner_b::text
      AND action = 'ORGANIZATION_USER_DEACTIVATED' AND details = '{"role":"owner"}'::jsonb) THEN
    RAISE EXCEPTION 'Desativação ou auditoria incorreta';
  END IF;
  -- An inactive owner is not part of the active-owner invariant.
  IF NOT public.manage_organization_member(org, platform, owner_b, 'change-role', 'manager') THEN
    RAISE EXCEPTION 'Administrador da plataforma não conseguiu alterar proprietário inativo';
  END IF;
  BEGIN
    PERFORM public.manage_organization_member(org, platform, owner_a, 'change-role', 'admin');
    RAISE EXCEPTION 'Último proprietário ativo perdeu o perfil';
  EXCEPTION WHEN SQLSTATE 'P4105' THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member(org, platform, owner_a, 'deactivate', NULL);
    RAISE EXCEPTION 'Último proprietário ativo foi desativado';
  EXCEPTION WHEN SQLSTATE 'P4105' THEN NULL; END;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = org AND user_id = owner_a AND role = 'owner' AND ativo)
    OR NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id <> org AND user_id = other_tenant AND role = 'owner' AND ativo) THEN
    RAISE EXCEPTION 'Último proprietário ou outro tenant alterado indevidamente';
  END IF;
END $$;
RESET ROLE;

-- Failure to record the audit must undo the preceding UPDATE.
REVOKE INSERT ON public.audit_logs FROM service_role;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  BEGIN
    PERFORM public.manage_organization_member('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000007', 'deactivate', NULL);
    RAISE EXCEPTION 'Alteração foi aceita apesar de falha de auditoria';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.manage_organization_member('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000007', 'change-role', 'auditor');
    RAISE EXCEPTION 'Perfil foi alterado apesar de falha de auditoria';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = '20000000-0000-4000-8000-000000000001' AND user_id = '10000000-0000-4000-8000-000000000007' AND ativo)
    OR NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = '20000000-0000-4000-8000-000000000001' AND user_id = '10000000-0000-4000-8000-000000000007' AND role = 'operator')
    OR EXISTS (SELECT 1 FROM public.audit_logs WHERE entity_id = '10000000-0000-4000-8000-000000000007' AND action = 'ORGANIZATION_USER_DEACTIVATED') THEN
    RAISE EXCEPTION 'Falha de auditoria não reverteu a alteração';
  END IF;
END $$;
RESET ROLE;
GRANT INSERT ON public.audit_logs TO service_role;

-- Existing customer hold/archive workflows can still deactivate all members.
DO $$
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = '20000000-0000-4000-8000-000000000001' FOR UPDATE;
  UPDATE public.organization_memberships SET ativo = false WHERE organization_id = '20000000-0000-4000-8000-000000000001' AND ativo;
  IF EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = '20000000-0000-4000-8000-000000000001' AND ativo) THEN
    RAISE EXCEPTION 'Bloqueio administrativo não conseguiu desativar membros';
  END IF;
END $$;
