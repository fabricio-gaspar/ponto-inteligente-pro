ALTER TABLE public.punches ADD COLUMN outside_operation_window boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.record_verified_punch(
  p_organization_id uuid,
  p_employee_id uuid,
  p_timestamp timestamptz,
  p_type text,
  p_source text,
  p_device_id text,
  p_lat double precision,
  p_lng double precision,
  p_idempotency_key text,
  p_biometric_session_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  employee_record record;
  existing_record public.punches%ROWTYPE;
  session_row public.biometric_sessions%ROWTYPE;
  proof jsonb;
  local_minute time;
  start_at time;
  end_at time;
  outside_window boolean := false;
  previous_hash text;
  next_nsr bigint;
  new_hash text;
  new_record public.punches%ROWTYPE;
BEGIN
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 16 THEN
    RAISE EXCEPTION 'Chave de idempotência inválida' USING ERRCODE = '22023';
  END IF;
  IF p_type NOT IN ('ENTRADA', 'SAIDA', 'INICIO_INTERVALO', 'FIM_INTERVALO') THEN
    RAISE EXCEPTION 'Tipo de batida inválido' USING ERRCODE = '22023';
  END IF;

  SELECT e.id, e.empresa_id, e.ativo, c.rep_config AS config, o.timezone
  INTO employee_record
  FROM public.employees e
  JOIN public.companies c ON c.id = e.empresa_id AND c.organization_id = e.organization_id
  JOIN public.organizations o ON o.id = e.organization_id
  WHERE e.id = p_employee_id AND e.organization_id = p_organization_id;

  IF employee_record.id IS NULL OR NOT employee_record.ativo THEN
    RAISE EXCEPTION 'Funcionário não encontrado ou inativo' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(employee_record.empresa_id::text, 671)
  );

  SELECT * INTO existing_record
  FROM public.punches
  WHERE organization_id = p_organization_id
    AND idempotency_key = p_idempotency_key;
  IF existing_record.id IS NOT NULL THEN
    IF existing_record.employee_id IS DISTINCT FROM p_employee_id
      OR existing_record.type IS DISTINCT FROM p_type
      OR existing_record.device_id IS DISTINCT FROM p_device_id
      OR (existing_record.biometric_proof->>'sessionId') IS DISTINCT FROM p_biometric_session_id::text THEN
      RAISE EXCEPTION 'Chave de idempotência já utilizada em outra marcação';
    END IF;
    RETURN to_jsonb(existing_record);
  END IF;

  IF p_biometric_session_id IS NOT NULL THEN
    UPDATE public.biometric_sessions SET status = 'consumed', consumed_at = clock_timestamp()
    WHERE id = p_biometric_session_id
      AND organization_id = p_organization_id AND employee_id = p_employee_id
      AND device_id::text IS NOT DISTINCT FROM p_device_id
      AND purpose = 'punch' AND status = 'passed' AND expires_at > clock_timestamp()
    RETURNING * INTO session_row;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Comprovação biométrica inválida ou expirada.' USING ERRCODE = 'PB403';
    END IF;
    proof := jsonb_build_object(
      'sessionId', session_row.id, 'provider', session_row.provider,
      'providerSessionId', session_row.provider_session_id, 'confidence', session_row.confidence,
      'livenessScore', session_row.liveness_score, 'proofHash', session_row.proof_hash
    );
  ELSIF employee_record.config @> '{"biometriaObrigatoria":true}'
     OR employee_record.config @> '{"validacaoBiometrica":true}'
     OR employee_record.config @> '{"biometriaAtiva":true}' THEN
    RAISE EXCEPTION 'A empresa exige validação biométrica.' USING ERRCODE = 'PB401';
  END IF;

  -- Only annotate the original instant; operational hours never shift or reject it.
  IF employee_record.config ?| ARRAY['horarioInicio', 'horarioFim'] THEN
    start_at := CASE WHEN employee_record.config->>'horarioInicio' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      THEN (employee_record.config->>'horarioInicio')::time ELSE time '00:00' END;
    end_at := CASE WHEN employee_record.config->>'horarioFim' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      THEN (employee_record.config->>'horarioFim')::time ELSE time '23:59' END;
    BEGIN
      local_minute := date_trunc('minute', p_timestamp AT TIME ZONE coalesce(employee_record.timezone, 'America/Sao_Paulo'))::time;
    EXCEPTION WHEN invalid_parameter_value THEN
      local_minute := date_trunc('minute', p_timestamp AT TIME ZONE 'America/Sao_Paulo')::time;
    END;
    outside_window := CASE WHEN start_at <= end_at THEN local_minute NOT BETWEEN start_at AND end_at
      ELSE local_minute > end_at AND local_minute < start_at END;
  END IF;

  INSERT INTO public.company_punch_sequences (company_id, last_nsr)
  VALUES (employee_record.empresa_id, 1)
  ON CONFLICT (company_id)
  DO UPDATE SET
    last_nsr = public.company_punch_sequences.last_nsr + 1,
    updated_at = now()
  RETURNING last_nsr INTO next_nsr;

  SELECT hash INTO previous_hash
  FROM public.punches
  WHERE organization_id = p_organization_id
    AND empresa_id = employee_record.empresa_id
  ORDER BY nsr DESC
  LIMIT 1;

  new_hash := encode(
    digest(
      concat_ws(
        '|',
        p_organization_id::text,
        employee_record.empresa_id::text,
        p_employee_id::text,
        p_timestamp::text,
        p_type,
        next_nsr::text,
        COALESCE(previous_hash, ''),
        p_idempotency_key
      ),
      'sha256'
    ),
    'hex'
  );

  INSERT INTO public.punches (
    organization_id, empresa_id, employee_id, "timestamp", type,
    source, device_id, lat, lng, idempotency_key, biometric_proof,
    nsr, hash, hash_anterior, received_at, synced, status, outside_operation_window
  )
  VALUES (
    p_organization_id, employee_record.empresa_id, p_employee_id, p_timestamp, p_type,
    p_source, p_device_id, p_lat, p_lng, p_idempotency_key, proof,
    next_nsr, new_hash, previous_hash, now(), true, 'ATIVO', outside_window
  )
  RETURNING * INTO new_record;

  RETURN to_jsonb(new_record);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_punch_secure(
  p_organization_id uuid,
  p_employee_id uuid,
  p_timestamp timestamptz,
  p_type text,
  p_source text,
  p_device_id text,
  p_lat double precision,
  p_lng double precision,
  p_idempotency_key text,
  p_biometric_proof jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT public.record_verified_punch(
    p_organization_id, p_employee_id, p_timestamp, p_type, p_source, p_device_id,
    p_lat, p_lng, p_idempotency_key, (p_biometric_proof->>'sessionId')::uuid
  );
$$;

REVOKE ALL ON FUNCTION public.record_verified_punch(uuid, uuid, timestamptz, text, text, text, float8, float8, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_punch(uuid, uuid, timestamptz, text, text, text, float8, float8, text, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.record_punch_secure(uuid, uuid, timestamptz, text, text, text, float8, float8, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_punch_secure(uuid, uuid, timestamptz, text, text, text, float8, float8, text, jsonb) TO service_role;
