-- The VPS keeps biometric proof in a private table; older installations keep
-- it on punches. Both paths require the matching employee and organization.
CREATE OR REPLACE FUNCTION uniface_private.has_verified_punch(
  p_session_id uuid, p_organization_id uuid, p_employee_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE found_proof boolean;
BEGIN
  IF to_regclass('punch_proof_private.punch_proofs') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM punch_proof_private.punch_proofs b
      JOIN public.punches p ON p.id = b.punch_id
      WHERE b.session_id = $1 AND p.organization_id = $2 AND p.employee_id = $3)'
      INTO found_proof USING p_session_id, p_organization_id, p_employee_id;
  ELSE
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.punches p
      WHERE p.biometric_proof->>''sessionId'' = $1::text
        AND p.organization_id = $2 AND p.employee_id = $3)'
      INTO found_proof USING p_session_id, p_organization_id, p_employee_id;
  END IF;
  RETURN found_proof;
END;
$$;
ALTER FUNCTION uniface_private.has_verified_punch(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION uniface_private.has_verified_punch(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA uniface_private TO service_role;
GRANT EXECUTE ON FUNCTION uniface_private.has_verified_punch(uuid, uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.store_uniface_face_reference(
  p_organization_id uuid,
  p_employee_id uuid,
  p_reference_digest text,
  p_encrypted_vector text,
  p_source text,
  p_session_id uuid DEFAULT NULL,
  p_capture_digest text DEFAULT NULL,
  p_admin_id uuid DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  current_photo text;
  keep_count integer;
BEGIN
  IF p_reference_digest IS NULL OR p_reference_digest !~ '^[0-9a-f]{64}$'
    OR p_encrypted_vector IS NULL OR length(p_encrypted_vector) NOT BETWEEN 40 AND 20000
    OR p_source IS NULL OR p_source NOT IN ('admin', 'punch') THEN
    RETURN false;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_employee_id::text, 4901));
  SELECT e.foto_base64 INTO current_photo
  FROM public.employees e
  WHERE e.id = p_employee_id AND e.organization_id = p_organization_id
    AND e.ativo AND e.facial_enabled AND e.foto_base64 IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.biometric_consents c
      WHERE c.employee_id = e.id AND c.organization_id = e.organization_id
    );
  IF current_photo IS NULL OR encode(digest(convert_to(current_photo, 'UTF8'), 'sha256'), 'hex') <> p_reference_digest THEN
    RETURN false;
  END IF;

  IF p_source = 'admin' THEN
    IF p_session_id IS NOT NULL OR p_admin_id IS NULL OR NOT (
      EXISTS (SELECT 1 FROM public.organization_memberships m
        WHERE m.organization_id = p_organization_id AND m.user_id = p_admin_id
          AND m.ativo AND m.role IN ('owner', 'admin'))
      OR EXISTS (SELECT 1 FROM public.platform_administrators a WHERE a.user_id = p_admin_id)
    ) THEN RETURN false; END IF;
    keep_count := 2;
  ELSE
    IF p_session_id IS NULL OR p_admin_id IS NOT NULL OR p_capture_digest IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.biometric_sessions s
        WHERE s.id = p_session_id AND s.organization_id = p_organization_id
          AND s.employee_id = p_employee_id AND s.status = 'consumed'
          AND s.provider = 'uniface-4.5.0-passive-v1'
          AND s.confidence >= 0.75 AND s.liveness_score >= 0.95
          AND s.uniface_capture_digest = p_capture_digest
          AND s.uniface_reference_digest = p_reference_digest
          AND uniface_private.has_verified_punch(s.id, s.organization_id, s.employee_id)
      ) THEN RETURN false; END IF;
    keep_count := 3;
  END IF;

  INSERT INTO public.uniface_face_references (
    organization_id, employee_id, reference_digest, encrypted_vector,
    source, source_session_id, created_by
  ) VALUES (
    p_organization_id, p_employee_id, p_reference_digest, p_encrypted_vector,
    p_source, p_session_id, p_admin_id
  ) ON CONFLICT (source_session_id) DO NOTHING;
  IF p_source = 'admin' THEN
    INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
    VALUES (p_organization_id, 'UNIFACE_REFERENCE_ENROLLED', 'employee', p_employee_id, p_admin_id,
      jsonb_build_object('source', 'admin'));
  END IF;
  DELETE FROM public.uniface_face_references
  WHERE id IN (
    SELECT id FROM public.uniface_face_references
    WHERE organization_id = p_organization_id AND employee_id = p_employee_id AND source = p_source
    ORDER BY created_at DESC, id DESC OFFSET keep_count
  );
  RETURN true;
END;
$$;
ALTER FUNCTION public.store_uniface_face_reference(uuid, uuid, text, text, text, uuid, text, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.store_uniface_face_reference(uuid, uuid, text, text, text, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_uniface_face_reference(uuid, uuid, text, text, text, uuid, text, uuid)
  TO service_role;
