-- Run inside verify.sql's disposable transaction, after its organizations exist.
DO $cas_catalog$
DECLARE
  fn regprocedure := 'public.compare_and_set_company_rep_config(uuid,uuid,jsonb,boolean,jsonb)'::regprocedure;
BEGIN
  IF (SELECT prosecdef FROM pg_proc WHERE oid = fn) THEN
    RAISE EXCEPTION 'CAS de configuração deve ser SECURITY INVOKER';
  END IF;
  IF has_function_privilege('anon', fn, 'EXECUTE')
    OR has_function_privilege('service_role', fn, 'EXECUTE')
    OR NOT has_function_privilege('authenticated', fn, 'EXECUTE')
    OR EXISTS (
      SELECT 1 FROM pg_proc p,
        LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
      WHERE p.oid = fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
    ) THEN
    RAISE EXCEPTION 'Permissões incorretas na RPC de configuração';
  END IF;
END
$cas_catalog$;

SAVEPOINT rep_config_cas_check;
CREATE TEMP TABLE rep_config_cas_fixture ON COMMIT DROP AS
  SELECT id, organization_id FROM public.companies
  WHERE organization_id IN (
    '20000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002'
  );
GRANT SELECT ON rep_config_cas_fixture TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

DO $cas_behavior$
DECLARE
  org_a constant uuid := '20000000-0000-4000-8000-000000000001';
  org_b constant uuid := '20000000-0000-4000-8000-000000000002';
  company_a uuid;
  company_b uuid;
  affected integer;
  expected jsonb := '{"oculta":{"texto":"preservado"},"limiar":37}'::jsonb;
  saved jsonb;
BEGIN
  SELECT id INTO STRICT company_a FROM rep_config_cas_fixture WHERE organization_id = org_a;
  SELECT id INTO STRICT company_b FROM rep_config_cas_fixture WHERE organization_id = org_b;

  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, true, expected
  );
  IF affected <> 1 THEN RAISE EXCEPTION 'CAS de NULL SQL não salvou'; END IF;

  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, true, '{"perda":true}'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'CAS aceitou base obsoleta'; END IF;

  SELECT rep_config INTO saved FROM public.compare_and_set_company_rep_config(
    org_a, company_a, '{"limiar":37,"oculta":{"texto":"preservado"}}'::jsonb,
    false, expected || '{"editada":true}'::jsonb
  );
  IF saved IS DISTINCT FROM expected || '{"editada":true}'::jsonb THEN
    RAISE EXCEPTION 'CAS não preservou as chaves nem retornou a nova base';
  END IF;

  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_b, company_b, NULL, true, '{"invasao":true}'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'CAS permitiu alteração em outro tenant'; END IF;
  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_b, company_a, saved, false, '{"invasao":true}'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'CAS ignorou a combinação de empresa e tenant'; END IF;

  UPDATE public.companies SET rep_config = 'null'::jsonb WHERE id = company_a;
  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, true, '{"erro":true}'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'NULL SQL foi confundido com null JSON'; END IF;
  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, false, '{"jsonNull":true}'::jsonb
  );
  IF affected <> 1 THEN RAISE EXCEPTION 'CAS de null JSON não salvou'; END IF;

  UPDATE public.companies SET rep_config = NULL WHERE id = company_a;
  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, false, '{"erro":true}'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'null JSON foi confundido com NULL SQL'; END IF;
  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, true, 'null'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'CAS aceitou configuração não objeto'; END IF;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
  SELECT count(*) INTO affected FROM public.compare_and_set_company_rep_config(
    org_a, company_a, NULL, true, '{"invasao":true}'::jsonb
  );
  IF affected <> 0 THEN RAISE EXCEPTION 'Operador sem gestão conseguiu alterar configuração'; END IF;
END
$cas_behavior$;
RESET ROLE;
ROLLBACK TO SAVEPOINT rep_config_cas_check;
RELEASE SAVEPOINT rep_config_cas_check;
