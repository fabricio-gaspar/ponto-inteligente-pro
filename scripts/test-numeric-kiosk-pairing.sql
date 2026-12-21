-- Synthetic records only; all changes are rolled back.
BEGIN;
DO $$
DECLARE
  f record;
  admin_id uuid := '10000000-0000-4000-8000-000000000001';
  other_admin uuid := '10000000-0000-4000-8000-000000000002';
  tenant_slug text;
  other_slug text;
  result jsonb;
  stored_hash text;
  pairing_id uuid;
  i integer;
BEGIN
  SELECT * INTO STRICT f FROM punch_fixture;
  SELECT slug INTO STRICT tenant_slug FROM public.organizations WHERE id = f.organization_id;
  SELECT slug INTO STRICT other_slug FROM public.organizations WHERE slug = 'tenant-b';

  ASSERT NOT has_function_privilege('anon', 'public.create_numeric_kiosk_pairing(uuid,uuid,text,text,uuid)', 'EXECUTE');
  ASSERT NOT has_function_privilege('authenticated', 'public.claim_numeric_kiosk_pairing_for_tenant(text,text,text)', 'EXECUTE');
  ASSERT has_function_privilege('service_role', 'public.claim_numeric_kiosk_pairing_for_tenant(text,text,text)', 'EXECUTE');
  ASSERT NOT has_table_privilege('service_role', 'kiosk_private.numeric_pairing_attempts', 'INSERT');
  BEGIN
    PERFORM public.create_numeric_kiosk_pairing(f.organization_id, f.empresa_id, 'Terminal', '01234567', other_admin);
    RAISE EXCEPTION 'Administrador de outra empresa aceito';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM public.create_numeric_kiosk_pairing(f.organization_id, f.empresa_id, 'Numérico', '01234567', admin_id);
  SELECT id, numeric_code_hash INTO STRICT pairing_id, stored_hash FROM kiosk_private.pairings
    WHERE organization_id = f.organization_id AND name = 'Numérico';
  ASSERT stored_hash <> '01234567' AND length(stored_hash) = 60;
  ASSERT extensions.crypt('01234567', stored_hash) = stored_hash;
  ASSERT (SELECT expires_at <= clock_timestamp() + interval '5 minutes' FROM kiosk_private.pairings WHERE id = pairing_id);

  BEGIN
    PERFORM public.create_numeric_kiosk_pairing(f.organization_id, f.empresa_id, 'Duplicado', '01234567', admin_id);
    RAISE EXCEPTION 'Código duplicado aceito';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  result := public.claim_numeric_kiosk_pairing_for_tenant('01234567', repeat('b', 64), other_slug);
  ASSERT result->>'status' = 'invalid';
  ASSERT (SELECT consumed_at IS NULL FROM kiosk_private.pairings WHERE id = pairing_id);
  result := public.claim_numeric_kiosk_pairing_for_tenant('87654321', repeat('b', 64), tenant_slug);
  ASSERT result->>'status' = 'invalid';
  result := public.claim_numeric_kiosk_pairing_for_tenant('01234567', repeat('b', 64), tenant_slug);
  ASSERT result->>'status' = 'paired' AND result->>'organization_id' = f.organization_id::text;
  ASSERT (SELECT consumed_at IS NOT NULL FROM kiosk_private.pairings WHERE id = pairing_id);
  result := public.claim_numeric_kiosk_pairing_for_tenant('01234567', repeat('c', 64), tenant_slug);
  ASSERT result->>'status' = 'invalid';

  PERFORM public.create_numeric_kiosk_pairing(f.organization_id, f.empresa_id, 'Limite', '87654321', admin_id);
  DELETE FROM kiosk_private.numeric_pairing_attempts WHERE organization_id = f.organization_id;
  FOR i IN 1..5 LOOP
    result := public.claim_numeric_kiosk_pairing_for_tenant('00000000', repeat('d', 64), tenant_slug);
    ASSERT result->>'status' = 'invalid';
  END LOOP;
  result := public.claim_numeric_kiosk_pairing_for_tenant('87654321', repeat('d', 64), 'tenant-public-alias');
  ASSERT result->>'status' = 'limited';
  ASSERT (SELECT consumed_at IS NULL FROM kiosk_private.pairings WHERE name = 'Limite' AND organization_id = f.organization_id);
  UPDATE kiosk_private.numeric_pairing_attempts SET attempted_at = clock_timestamp() - interval '6 minutes'
    WHERE organization_id = f.organization_id;
  result := public.claim_numeric_kiosk_pairing_for_tenant('87654321', repeat('d', 64), tenant_slug);
  ASSERT result->>'status' = 'paired';

  PERFORM public.create_numeric_kiosk_pairing(f.organization_id, f.empresa_id, 'Expirado', '22222222', admin_id);
  UPDATE kiosk_private.pairings SET created_at = clock_timestamp() - interval '10 minutes',
    expires_at = clock_timestamp() - interval '1 minute' WHERE name = 'Expirado' AND organization_id = f.organization_id;
  result := public.claim_numeric_kiosk_pairing_for_tenant('22222222', repeat('e', 64), tenant_slug);
  ASSERT result->>'status' = 'invalid';
END $$;
ROLLBACK;
