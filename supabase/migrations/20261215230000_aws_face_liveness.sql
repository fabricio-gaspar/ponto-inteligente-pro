-- AWS liveness begins before an employee is identified. The attempt is bound
-- to the organization, company, caller, and a single provider session.
CREATE TABLE IF NOT EXISTS public.aws_liveness_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  employee_id uuid REFERENCES public.employees(id),
  device_id uuid REFERENCES public.kiosk_devices(id),
  user_id uuid REFERENCES auth.users(id),
  provider_session_id text UNIQUE,
  status text NOT NULL DEFAULT 'initializing'
    CHECK (status IN ('initializing', 'created', 'processing', 'passed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  completed_at timestamptz,
  CHECK ((device_id IS NOT NULL) <> (user_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS aws_liveness_attempts_actor_idx
  ON public.aws_liveness_attempts (organization_id, company_id, created_at DESC);

-- Track only the current AWS face vector for each employee and establishment.
CREATE TABLE IF NOT EXISTS public.aws_face_enrollments (
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  consent_id uuid NOT NULL REFERENCES public.biometric_consents(id),
  face_id text NOT NULL,
  photo_sha256 text NOT NULL CHECK (photo_sha256 ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, company_id, employee_id),
  UNIQUE (organization_id, company_id, face_id)
);

ALTER TABLE public.aws_liveness_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aws_face_enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aws_liveness_attempts, public.aws_face_enrollments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.aws_liveness_attempts, public.aws_face_enrollments TO service_role;

-- The proof is created only after AWS verification and eligibility checks.
-- Both the attempt and the resulting proof change in a single transaction.
CREATE OR REPLACE FUNCTION public.finish_aws_liveness_attempt(
  p_attempt_id uuid,
  p_employee_id uuid,
  p_face_confidence numeric,
  p_liveness_confidence numeric,
  p_proof_hash text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  attempt public.aws_liveness_attempts%ROWTYPE;
  session_id uuid;
BEGIN
  SELECT * INTO attempt FROM public.aws_liveness_attempts
    WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR attempt.status <> 'processing' OR attempt.expires_at <= clock_timestamp()
    OR attempt.provider_session_id IS NULL THEN
    RAISE EXCEPTION 'Sessão AWS inválida ou expirada' USING ERRCODE = 'P0001';
  END IF;
  IF p_face_confidence IS NULL OR p_face_confidence NOT BETWEEN 0 AND 1
    OR p_liveness_confidence IS NULL OR p_liveness_confidence NOT BETWEEN 0 AND 1
    OR p_proof_hash IS NULL OR p_proof_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Comprovação biométrica inválida' USING ERRCODE = 'P0001';
  END IF;
  IF attempt.employee_id IS NOT NULL AND attempt.employee_id <> p_employee_id THEN
    RAISE EXCEPTION 'Funcionário diferente da sessão' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.employees employee
    WHERE employee.id = p_employee_id
      AND employee.organization_id = attempt.organization_id
      AND employee.empresa_id = attempt.company_id
      AND employee.ativo AND employee.facial_enabled AND employee.foto_base64 IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.biometric_consents consent
        WHERE consent.employee_id = employee.id
          AND consent.organization_id = attempt.organization_id
      )
  ) THEN
    RAISE EXCEPTION 'Funcionário sem habilitação biométrica' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.biometric_sessions (
    organization_id, employee_id, device_id, provider, provider_session_id,
    purpose, status, confidence, liveness_score, proof_hash, expires_at, verified_at
  ) VALUES (
    attempt.organization_id, p_employee_id, attempt.device_id, 'aws_rekognition',
    attempt.provider_session_id, 'punch', 'passed', p_face_confidence,
    p_liveness_confidence, p_proof_hash, attempt.expires_at, clock_timestamp()
  ) RETURNING id INTO session_id;
  UPDATE public.aws_liveness_attempts
    SET status = 'passed', completed_at = clock_timestamp()
    WHERE id = attempt.id;
  RETURN session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finish_aws_liveness_attempt(uuid, uuid, numeric, numeric, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_aws_liveness_attempt(uuid, uuid, numeric, numeric, text)
  TO service_role;
