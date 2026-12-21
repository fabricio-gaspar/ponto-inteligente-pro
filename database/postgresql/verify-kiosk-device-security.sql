-- Run inside verify.sql's transaction, after its synthetic organizations exist.
DO $kiosk_device_catalog$
DECLARE
  tested_role text;
  tested_privilege text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class WHERE oid = 'public.kiosk_devices'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS desabilitada em kiosk_devices';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.kiosk_devices'::regclass) THEN
    RAISE EXCEPTION 'kiosk_devices não deve ter políticas de acesso direto';
  END IF;

  FOREACH tested_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH tested_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege(tested_role, 'public.kiosk_devices', tested_privilege) THEN
        RAISE EXCEPTION '% possui privilégio % em kiosk_devices', tested_role, tested_privilege;
      END IF;
    END LOOP;
    FOREACH tested_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] LOOP
      IF has_any_column_privilege(tested_role, 'public.kiosk_devices', tested_privilege) THEN
        RAISE EXCEPTION '% possui privilégio % em coluna de kiosk_devices', tested_role, tested_privilege;
      END IF;
    END LOOP;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role' AND rolbypassrls) THEN
    RAISE EXCEPTION 'service_role não pode operar com RLS ativa';
  END IF;
  FOREACH tested_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('service_role', 'public.kiosk_devices', tested_privilege) THEN
      RAISE EXCEPTION 'service_role não possui privilégio % em kiosk_devices', tested_privilege;
    END IF;
  END LOOP;
END
$kiosk_device_catalog$;

SET LOCAL ROLE service_role;
DO $kiosk_device_service_write$
DECLARE
  affected integer;
BEGIN
  INSERT INTO public.kiosk_devices (id, organization_id, name, secret_hash, status) VALUES (
    '40000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'Quiosque de teste', repeat('a', 64), 'active'
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.kiosk_devices
    WHERE id = '40000000-0000-4000-8000-000000000001' AND secret_hash = repeat('a', 64)
  ) THEN
    RAISE EXCEPTION 'service_role não conseguiu ler o quiosque';
  END IF;
  UPDATE public.kiosk_devices SET name = 'Quiosque atualizado'
  WHERE id = '40000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN
    RAISE EXCEPTION 'service_role não conseguiu atualizar o quiosque';
  END IF;
END
$kiosk_device_service_write$;
RESET ROLE;

DO $kiosk_device_denials$
DECLARE
  tested_role text;
  statement text;
BEGIN
  FOREACH tested_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    -- The authenticated user is an owner of the synthetic organization.
    PERFORM set_config('request.jwt.claim.sub', CASE WHEN tested_role = 'authenticated'
      THEN '10000000-0000-4000-8000-000000000001' ELSE '' END, true);
    EXECUTE format('SET LOCAL ROLE %I', tested_role);
    FOREACH statement IN ARRAY ARRAY[
      'SELECT secret_hash FROM public.kiosk_devices',
      $sql$INSERT INTO public.kiosk_devices (organization_id, name, secret_hash) VALUES
        ('20000000-0000-4000-8000-000000000001', 'Indevido', repeat('b', 64))$sql$,
      $sql$UPDATE public.kiosk_devices SET name = 'Indevido'
        WHERE id = '40000000-0000-4000-8000-000000000001'$sql$,
      $sql$DELETE FROM public.kiosk_devices
        WHERE id = '40000000-0000-4000-8000-000000000001'$sql$
    ] LOOP
      BEGIN
        EXECUTE statement;
        RAISE EXCEPTION '% conseguiu executar % em kiosk_devices', tested_role, statement;
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    END LOOP;
    EXECUTE 'RESET ROLE';
  END LOOP;
END
$kiosk_device_denials$;

SET LOCAL ROLE service_role;
DO $kiosk_device_service_delete$
DECLARE
  affected integer;
BEGIN
  DELETE FROM public.kiosk_devices WHERE id = '40000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN
    RAISE EXCEPTION 'service_role não conseguiu remover o quiosque';
  END IF;
END
$kiosk_device_service_delete$;
RESET ROLE;
