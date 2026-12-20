-- Synthetic pairing and punches in a disposable validation database only.
DO $$
DECLARE f record; admin_id uuid:='10000000-0000-4000-8000-000000000001'; wrong_admin uuid:='10000000-0000-4000-8000-000000000002';
  result jsonb;device_id uuid; tenant_slug text; first_punch jsonb; second_punch jsonb;stamp timestamptz:='2030-02-02 10:00:00-03';key text:=gen_random_uuid()::text;
BEGIN
  SELECT * INTO STRICT f FROM punch_fixture;
  ASSERT NOT has_function_privilege('authenticated','public.create_kiosk_pairing(uuid,uuid,text,text,uuid)','execute');
  ASSERT NOT has_function_privilege('anon','public.claim_kiosk_pairing(text,text)','execute');
  ASSERT NOT has_function_privilege('anon','public.claim_kiosk_pairing_for_tenant(text,text,text)','execute');
  ASSERT NOT has_function_privilege('authenticated','public.claim_kiosk_pairing_for_tenant(text,text,text)','execute');
  ASSERT has_function_privilege('service_role','public.claim_kiosk_pairing_for_tenant(text,text,text)','execute');
  ASSERT NOT has_function_privilege('authenticated','public.record_terminal_punch(uuid,uuid,timestamptz,text,double precision,double precision,text,uuid)','execute');
  BEGIN
    PERFORM public.create_kiosk_pairing(f.organization_id,f.empresa_id,'Terminal teste',repeat('a',64),wrong_admin);
    RAISE EXCEPTION 'Administrador de outra empresa aceito';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.create_kiosk_pairing(f.organization_id,f.empresa_id,'Terminal expirado',repeat('e',64),admin_id);
  UPDATE kiosk_private.pairings SET created_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE code_hash=repeat('e',64);
  BEGIN
    PERFORM public.claim_kiosk_pairing(repeat('e',64),repeat('f',64));
    RAISE EXCEPTION 'Código expirado aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.create_kiosk_pairing(f.organization_id,f.empresa_id,'Terminal teste',repeat('a',64),admin_id);
  BEGIN
    PERFORM public.claim_kiosk_pairing(repeat('c',64),repeat('b',64));
    RAISE EXCEPTION 'Código incorreto aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub','',true);
  SELECT slug INTO STRICT tenant_slug FROM public.organizations WHERE id=f.organization_id;
  UPDATE public.organizations SET domain_slug='tenant-public-alias' WHERE id=f.organization_id;
  BEGIN
    PERFORM public.claim_kiosk_pairing_for_tenant(repeat('e',64),repeat('b',64),'tenant-public-alias');
    RAISE EXCEPTION 'Código expirado aceito pelo domínio';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('b',64),'master');
    RAISE EXCEPTION 'Domínio master aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('b',64),'tenant-a-quiosque');
    RAISE EXCEPTION 'Domínio com sufixo reservado aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT (SELECT consumed_at IS NULL FROM kiosk_private.pairings WHERE code_hash=repeat('a',64));
  -- The wrong tenant must not consume the code, even if it is another valid alias.
  UPDATE public.organizations SET domain_slug='tenant-other-alias' WHERE slug='tenant-b';
  BEGIN
    PERFORM public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('b',64),'tenant-other-alias');
    RAISE EXCEPTION 'Apelido de outra organização aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT (SELECT consumed_at IS NULL FROM kiosk_private.pairings WHERE code_hash=repeat('a',64));
  result:=public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('b',64),'tenant-public-alias');
  ASSERT result->>'organization_id'=f.organization_id::text;
  BEGIN
    PERFORM public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('d',64),tenant_slug);
    RAISE EXCEPTION 'Código reutilizado pelo slug interno';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.create_kiosk_pairing(f.organization_id,f.empresa_id,'Terminal legado',repeat('1',64),admin_id);
  BEGIN
    PERFORM public.claim_kiosk_pairing_for_tenant(repeat('1',64),repeat('b',64),'outra-empresa');
    RAISE EXCEPTION 'Código de outra organização aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT (SELECT consumed_at IS NULL FROM kiosk_private.pairings WHERE code_hash=repeat('1',64));
  result:=public.claim_kiosk_pairing_for_tenant(repeat('1',64),repeat('b',64),tenant_slug);
  SELECT id INTO STRICT device_id FROM public.kiosk_devices WHERE public_id=(result->>'public_id')::uuid;
  ASSERT result->>'organization_id'=f.organization_id::text AND result->>'company_id'=f.empresa_id::text;
  ASSERT (SELECT secret_hash=repeat('b',64) AND status='active' FROM public.kiosk_devices WHERE id=device_id);
  BEGIN
    PERFORM public.claim_kiosk_pairing(repeat('a',64),repeat('d',64));
    RAISE EXCEPTION 'Código reutilizado';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  UPDATE public.companies SET rep_config='{}' WHERE id=f.empresa_id;
  first_punch:=public.record_terminal_punch(f.organization_id,f.id,stamp,device_id::text,NULL,NULL,key,NULL);
  ASSERT first_punch->>'type'='ENTRADA';
  ASSERT public.record_terminal_punch(f.organization_id,f.id,stamp,device_id::text,NULL,NULL,key,NULL)=first_punch;
  second_punch:=public.record_terminal_punch(f.organization_id,f.id,stamp+interval '4 hours',device_id::text,NULL,NULL,gen_random_uuid()::text,NULL);
  ASSERT second_punch->>'type'='SAIDA';
END $$;
