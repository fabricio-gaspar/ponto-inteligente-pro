-- Reserve attempts under a transaction lock before password verification.
CREATE OR REPLACE FUNCTION public.reserve_portal_login_attempt(p_identifier_hash text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE attempt_id uuid;
BEGIN
  IF p_identifier_hash IS NULL OR p_identifier_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid identifier hash' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_identifier_hash, 0));
  IF (SELECT count(*) FROM public.portal_login_attempts
      WHERE identifier_hash = p_identifier_hash AND NOT succeeded
        AND attempted_at >= now() - interval '15 minutes') >= 5 THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.portal_login_attempts(identifier_hash, succeeded)
    VALUES (p_identifier_hash, false) RETURNING id INTO attempt_id;
  RETURN attempt_id;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_portal_login_attempt(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_portal_login_attempt(text) TO service_role;
REVOKE ALL ON TABLE public.portal_login_attempts FROM anon, authenticated;
NOTIFY pgrst, 'reload schema';
