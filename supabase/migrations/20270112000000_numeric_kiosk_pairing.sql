-- Short codes are used only with a tenant-specific kiosk address. Existing
-- long codes and device credentials remain valid and use the previous flow.
ALTER TABLE kiosk_private.pairings
  ADD COLUMN numeric_code_hash text
  CHECK (numeric_code_hash IS NULL OR length(numeric_code_hash) = 60);
CREATE INDEX pairings_numeric_active_idx
  ON kiosk_private.pairings (organization_id, expires_at)
  WHERE numeric_code_hash IS NOT NULL AND consumed_at IS NULL;

CREATE TABLE kiosk_private.numeric_pairing_attempts (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  attempted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX numeric_pairing_attempts_window_idx
  ON kiosk_private.numeric_pairing_attempts (organization_id, attempted_at);
ALTER TABLE kiosk_private.numeric_pairing_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kiosk_private.numeric_pairing_attempts FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.create_numeric_kiosk_pairing(
  p_org uuid, p_company uuid, p_name text, p_code text, p_actor uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_expires timestamptz := clock_timestamp() + interval '5 minutes';
BEGIN
  IF p_org IS NULL OR p_company IS NULL OR p_actor IS NULL
     OR length(btrim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 120
     OR coalesce(p_code, '') !~ '^[0-9]{8}$' THEN
    RAISE EXCEPTION 'Dados de vinculação inválidos.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships
      WHERE organization_id = p_org AND user_id = p_actor AND ativo AND role IN ('owner', 'admin'))
     AND NOT EXISTS (SELECT 1 FROM public.platform_administrators WHERE user_id = p_actor) THEN
    RAISE EXCEPTION 'Administrador não autorizado.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.companies c JOIN public.organizations o ON o.id = c.organization_id
      WHERE c.id = p_company AND c.organization_id = p_org AND c.ativo
        AND o.status IN ('active', 'ACTIVE', 'ativa', 'ATIVA')) THEN
    RAISE EXCEPTION 'Empresa indisponível.' USING ERRCODE = '22023';
  END IF;

  -- Share the legacy creation lock and pending-code limit.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_org::text, 96381));
  IF (SELECT count(*) FROM kiosk_private.pairings
      WHERE organization_id = p_org AND consumed_at IS NULL AND expires_at > clock_timestamp()) >= 10 THEN
    RAISE EXCEPTION 'Há muitos códigos de vinculação pendentes.' USING ERRCODE = '54000';
  END IF;
  IF EXISTS (SELECT 1 FROM kiosk_private.pairings p
      WHERE p.organization_id = p_org AND p.numeric_code_hash IS NOT NULL
        AND p.consumed_at IS NULL AND p.expires_at > clock_timestamp()
        AND extensions.crypt(p_code, p.numeric_code_hash) = p.numeric_code_hash) THEN
    RAISE EXCEPTION 'Código temporário já existente.' USING ERRCODE = '23505';
  END IF;

  INSERT INTO kiosk_private.pairings (
    organization_id, company_id, name, code_hash, numeric_code_hash, created_by, expires_at
  ) VALUES (
    p_org, p_company, btrim(p_name), encode(extensions.gen_random_bytes(32), 'hex'),
    extensions.crypt(p_code, extensions.gen_salt('bf', 10)), p_actor, v_expires
  ) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
    VALUES (p_org, 'KIOSK_PAIRING_CREATED', 'kiosk_pairing', v_id::text, p_actor,
      jsonb_build_object('company_id', p_company, 'expires_at', v_expires, 'format', 'numeric'));
  RETURN jsonb_build_object('expires_at', v_expires);
END $$;

CREATE FUNCTION public.claim_numeric_kiosk_pairing_for_tenant(
  p_code text, p_secret_hash text, p_slug text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_org uuid;
  v_hash text;
  v_result jsonb;
BEGIN
  IF coalesce(p_code, '') !~ '^[0-9]{8}$'
     OR coalesce(p_secret_hash, '') !~ '^[0-9a-f]{64}$'
     OR coalesce(p_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR length(p_slug) > 54 OR p_slug IN ('www', 'api', 'admin', 'mail', 'app', 'status', 'master')
     OR p_slug LIKE '%-quiosque' THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT o.id INTO v_org FROM public.organizations o
    WHERE (o.slug = p_slug OR o.domain_slug = p_slug)
      AND o.status IN ('active', 'ACTIVE', 'ativa', 'ATIVA') FOR SHARE OF o;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'invalid'); END IF;

  -- Serialize both aliases of an organization and reserve every attempt in the
  -- same transaction. Returning a status commits rejected attempts as well.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_org::text, 96382));
  DELETE FROM kiosk_private.numeric_pairing_attempts
    WHERE organization_id = v_org AND attempted_at <= clock_timestamp() - interval '5 minutes';
  IF (SELECT count(*) FROM kiosk_private.numeric_pairing_attempts
      WHERE organization_id = v_org AND attempted_at > clock_timestamp() - interval '5 minutes') >= 5 THEN
    RETURN jsonb_build_object('status', 'limited');
  END IF;
  INSERT INTO kiosk_private.numeric_pairing_attempts (organization_id) VALUES (v_org);

  BEGIN
    SELECT p.code_hash INTO v_hash FROM kiosk_private.pairings p
      WHERE p.organization_id = v_org AND p.numeric_code_hash IS NOT NULL
        AND p.consumed_at IS NULL AND p.expires_at > clock_timestamp()
        AND extensions.crypt(p_code, p.numeric_code_hash) = p.numeric_code_hash
      FOR UPDATE OF p;
    IF NOT FOUND THEN RETURN jsonb_build_object('status', 'invalid'); END IF;
    v_result := public.claim_kiosk_pairing(v_hash, p_secret_hash);
    RETURN v_result || jsonb_build_object('status', 'paired');
  EXCEPTION WHEN OTHERS THEN
    -- The inner subtransaction rolls back a partial claim while the attempt
    -- reservation remains committed, including on operational failures.
    RETURN jsonb_build_object('status', 'unavailable');
  END;
END $$;

REVOKE ALL ON FUNCTION public.create_numeric_kiosk_pairing(uuid, uuid, text, text, uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_numeric_kiosk_pairing_for_tenant(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_numeric_kiosk_pairing(uuid, uuid, text, text, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_numeric_kiosk_pairing_for_tenant(text, text, text)
  TO service_role;
NOTIFY pgrst, 'reload schema';
