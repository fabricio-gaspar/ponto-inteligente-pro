-- A tenant URL is an identifier, never a substitute for the one-use code.
CREATE FUNCTION public.claim_kiosk_pairing_for_tenant(p_hash text, p_secret_hash text, p_slug text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(p_slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_slug) > 80 THEN
    RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023';
  END IF;
  PERFORM p.id FROM kiosk_private.pairings p
    JOIN public.organizations o ON o.id=p.organization_id
    WHERE p.code_hash=p_hash AND o.slug=p_slug
      AND o.status IN ('active','ACTIVE','ativa','ATIVA')
    FOR UPDATE OF p;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023';
  END IF;
  RETURN public.claim_kiosk_pairing(p_hash,p_secret_hash);
END $$;
REVOKE ALL ON FUNCTION public.claim_kiosk_pairing_for_tenant(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kiosk_pairing_for_tenant(text,text,text) TO service_role;
