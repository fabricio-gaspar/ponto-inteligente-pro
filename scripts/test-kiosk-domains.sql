-- Run only against the synthetic, disposable migration fixture.
DO $$
DECLARE org_a uuid; org_b uuid; label text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  SELECT id INTO STRICT org_a FROM public.organizations WHERE slug='tenant-a';
  SELECT id INTO STRICT org_b FROM public.organizations WHERE slug='tenant-b';
  ASSERT NOT has_table_privilege('anon','kiosk_private.organization_domain_names','SELECT');
  ASSERT NOT has_table_privilege('authenticated','kiosk_private.organization_domain_names','SELECT');
  FOREACH label IN ARRAY ARRAY['master','empresa-quiosque','api',repeat('a',55),'Invalido'] LOOP
    BEGIN
      UPDATE public.organizations SET domain_slug=label WHERE id=org_a;
      RAISE EXCEPTION 'Apelido inválido aceito: %',label;
    EXCEPTION WHEN check_violation THEN NULL; END;
    BEGIN
      UPDATE public.organizations SET slug=label WHERE id=org_a;
      RAISE EXCEPTION 'Slug inválido aceito: %',label;
    EXCEPTION WHEN check_violation THEN NULL; END;
  END LOOP;
  UPDATE public.organizations SET domain_slug=repeat('a',54) WHERE id=org_a;
  ASSERT (SELECT domain_slug=repeat('a',54) FROM public.organizations WHERE id=org_a);
  UPDATE public.organizations SET domain_slug='public-domain-a' WHERE id=org_a;
  BEGIN
    UPDATE public.organizations SET domain_slug='tenant-a' WHERE id=org_b;
    RAISE EXCEPTION 'Colisão alias x slug aceita';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    UPDATE public.organizations SET slug='public-domain-a' WHERE id=org_b;
    RAISE EXCEPTION 'Colisão slug x alias aceita';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    UPDATE public.organizations SET domain_slug='public-domain-a' WHERE id=org_b;
    RAISE EXCEPTION 'Colisão alias x alias aceita';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  -- An organization may use the same identifier in its own two columns.
  UPDATE public.organizations SET domain_slug=slug WHERE id=org_a;
  ASSERT (SELECT count(*)=1 FROM kiosk_private.organization_domain_names WHERE organization_id=org_a);
  UPDATE public.organizations SET domain_slug=NULL WHERE id=org_a;
  ASSERT (SELECT count(*)=1 FROM kiosk_private.organization_domain_names WHERE organization_id=org_a);
END $$;
