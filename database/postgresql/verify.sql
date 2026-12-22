\set ON_ERROR_STOP on

DO $structure$
DECLARE
  actual integer;
BEGIN
  SELECT count(*) INTO actual
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p');
  IF actual <> 50 THEN
    RAISE EXCEPTION 'Esperadas 50 tabelas públicas; encontradas %', actual;
  END IF;

  SELECT count(*) INTO actual
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public';
  IF actual <> 71 THEN
    RAISE EXCEPTION 'Esperadas 71 funções públicas; encontradas %', actual;
  END IF;

  SELECT count(*) INTO actual
  FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public';
  IF actual <> 148 THEN
    RAISE EXCEPTION 'Esperados 148 índices públicos; encontrados %', actual;
  END IF;

  SELECT count(*) INTO actual
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal;
  IF actual <> 68 THEN
    RAISE EXCEPTION 'Esperados 68 triggers públicos; encontrados %', actual;
  END IF;

  SELECT count(*) INTO actual
  FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public';
  IF actual <> 84 THEN
    RAISE EXCEPTION 'Esperadas 84 políticas públicas; encontradas %', actual;
  END IF;

  SELECT count(*) INTO actual
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
    AND NOT c.relrowsecurity;
  IF actual <> 0 THEN
    RAISE EXCEPTION '% tabelas públicas estão sem RLS', actual;
  END IF;

  IF has_table_privilege('authenticated', 'public.assinaturas', 'INSERT')
    OR has_table_privilege('authenticated', 'public.biometric_consents', 'INSERT')
    OR has_table_privilege('authenticated', 'public.organization_subscriptions', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.overtime_rule_versions', 'INSERT')
    OR has_table_privilege('authenticated', 'public.overtime_rule_versions', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.overtime_rule_versions', 'DELETE') THEN
    RAISE EXCEPTION 'Permissão administrativa indevida concedida a authenticated';
  END IF;

  IF has_function_privilege(
    'anon',
    'public.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Fechamento de período acessível a anon';
  END IF;
  IF has_function_privilege('anon',
    'public.schedule_overtime_rule_version(uuid,date,integer,integer,integer,integer,integer,integer)',
    'EXECUTE') THEN
    RAISE EXCEPTION 'Configuração de horas extras acessível a anon';
  END IF;
  IF has_function_privilege('anon', 'public.claim_numeric_kiosk_pairing_for_tenant(text,text,text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.create_numeric_kiosk_pairing(uuid,uuid,text,text,uuid)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.claim_numeric_kiosk_pairing_for_tenant(text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Permissões indevidas para vinculação numérica';
  END IF;
END
$structure$;

BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('10000000-0000-4000-8000-000000000001', 'tenant-a@example.test', '{"nome":"Teste A"}'),
  ('10000000-0000-4000-8000-000000000002', 'tenant-b@example.test', '{"nome":"Teste B"}'),
  ('10000000-0000-4000-8000-000000000003', 'operator@example.test', '{"nome":"Operador"}');
INSERT INTO public.organizations (id, nome, slug) VALUES
  ('20000000-0000-4000-8000-000000000001', 'Tenant A', 'tenant-a'),
  ('20000000-0000-4000-8000-000000000002', 'Tenant B', 'tenant-b');
INSERT INTO public.organization_memberships (organization_id, user_id, role) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owner'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'owner'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'operator');
INSERT INTO public.companies (
  nome, tipo_documento, cnpj, responsavel_nome, responsavel_cargo, organization_id
) VALUES
  ('Empresa A', 'CNPJ', '00000000000001', 'Responsável A', 'Direção', '20000000-0000-4000-8000-000000000001'),
  ('Empresa B', 'CNPJ', '00000000000002', 'Responsável B', 'Direção', '20000000-0000-4000-8000-000000000002');
INSERT INTO public.organization_subscriptions (organization_id, plan, status, employee_limit) VALUES
  ('20000000-0000-4000-8000-000000000001', 'trial', 'trialing', 50),
  ('20000000-0000-4000-8000-000000000002', 'trial', 'trialing', 50);

-- Verify kiosk device permissions using only this disposable transaction.
\ir verify-kiosk-device-security.sql
\ir verify-rep-config-cas.sql
\ir verify-kiosk-disconnect.sql
SAVEPOINT access_admin_check;
\ir verify-access-admin.sql
ROLLBACK TO SAVEPOINT access_admin_check;
RELEASE SAVEPOINT access_admin_check;

SET ROLE authenticated;
SELECT set_config(
  'request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000001',
  false
);

DO $tenant_isolation$
DECLARE
  visible_companies integer;
BEGIN
  SELECT count(*) INTO visible_companies FROM public.companies;
  IF visible_companies <> 1 THEN
    RAISE EXCEPTION 'Isolamento de leitura falhou: % empresas visíveis', visible_companies;
  END IF;

  BEGIN
    INSERT INTO public.companies (
      nome, tipo_documento, cnpj, responsavel_nome, responsavel_cargo, organization_id
    ) VALUES (
      'Empresa invasora', 'CNPJ', '00000000000003', 'Responsável', 'Direção',
      '20000000-0000-4000-8000-000000000002'
    );
    RAISE EXCEPTION 'Isolamento de escrita falhou';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END
$tenant_isolation$;

SAVEPOINT overtime_check;
DO $overtime_isolation$
DECLARE
  rule_id uuid;
BEGIN
  rule_id := public.schedule_overtime_rule_version(
    '20000000-0000-4000-8000-000000000001',
    (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + 1,
    50, 70, 100, 100, 100, 0
  );
  IF rule_id IS NULL OR (SELECT count(*) FROM public.overtime_rule_versions) <> 1 THEN
    RAISE EXCEPTION 'Regra própria de horas extras não foi registrada';
  END IF;
  BEGIN
    PERFORM public.schedule_overtime_rule_version(
      '20000000-0000-4000-8000-000000000002',
      (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + 1,
      50, 70, 100, 100, 100, 0
    );
    RAISE EXCEPTION 'Configuração de outra organização foi aceita';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$overtime_isolation$;
ROLLBACK TO SAVEPOINT overtime_check;
RELEASE SAVEPOINT overtime_check;

RESET ROLE;

-- Exercise real punch integrity, idempotency, biometric consumption and
-- operation-window rules using only this disposable transaction.
\ir ../../scripts/test-punch-rules.sql

-- The preceding synthetic punch fixture enabled biometrics; start the
-- transactional consent test from the disabled state.
UPDATE public.employees SET facial_enabled=false WHERE id=(SELECT id FROM punch_fixture);
\ir ../../scripts/test-transactional-biometric-consent.sql

ROLLBACK;

SELECT 'Estrutura, permissões, isolamento e marcações validados; dados de teste descartados.' AS resultado;
