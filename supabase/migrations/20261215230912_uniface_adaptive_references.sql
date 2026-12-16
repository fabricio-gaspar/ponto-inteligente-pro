-- Adaptive references contain encrypted face vectors, never the captured photos.
ALTER TABLE public.biometric_sessions
  ADD COLUMN IF NOT EXISTS uniface_capture_digest text,
  ADD COLUMN IF NOT EXISTS uniface_reference_digest text;

CREATE TABLE IF NOT EXISTS public.uniface_face_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  reference_digest text NOT NULL CHECK (reference_digest ~ '^[0-9a-f]{64}$'),
  encrypted_vector text NOT NULL CHECK (length(encrypted_vector) BETWEEN 40 AND 20000),
  source text NOT NULL CHECK (source IN ('admin', 'punch')),
  source_session_id uuid UNIQUE REFERENCES public.biometric_sessions(id),
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((source = 'punch') = (source_session_id IS NOT NULL)),
  CHECK ((source = 'admin') = (created_by IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS uniface_face_references_employee_idx
  ON public.uniface_face_references (organization_id, employee_id, reference_digest, source, created_at DESC);
ALTER TABLE public.uniface_face_references ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniface_face_references FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.uniface_face_references TO service_role;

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
          AND EXISTS (SELECT 1 FROM public.punches p
            WHERE p.organization_id = s.organization_id AND p.employee_id = s.employee_id
              AND p.biometric_proof->>'sessionId' = s.id::text)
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
REVOKE ALL ON FUNCTION public.store_uniface_face_reference(uuid, uuid, text, text, text, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_uniface_face_reference(uuid, uuid, text, text, text, uuid, text, uuid)
  TO service_role;

CREATE SCHEMA IF NOT EXISTS uniface_private;
REVOKE ALL ON SCHEMA uniface_private FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION uniface_private.clear_employee_references()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.foto_base64 IS DISTINCT FROM NEW.foto_base64
    OR (OLD.facial_enabled AND NOT NEW.facial_enabled)
    OR (OLD.ativo AND NOT NEW.ativo) THEN
    DELETE FROM public.uniface_face_references WHERE employee_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION uniface_private.clear_employee_references() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS clear_uniface_references_on_employee_update ON public.employees;
CREATE TRIGGER clear_uniface_references_on_employee_update
AFTER UPDATE OF foto_base64, facial_enabled, ativo ON public.employees
FOR EACH ROW EXECUTE FUNCTION uniface_private.clear_employee_references();

-- Self-hosted Supabase may apply migrations with its bootstrap superuser.
-- Keep the objects owned by the regular database administrator afterwards.
ALTER SCHEMA uniface_private OWNER TO postgres;
ALTER TABLE public.uniface_face_references OWNER TO postgres;
ALTER FUNCTION public.store_uniface_face_reference(uuid, uuid, text, text, text, uuid, text, uuid) OWNER TO postgres;
ALTER FUNCTION uniface_private.clear_employee_references() OWNER TO postgres;
