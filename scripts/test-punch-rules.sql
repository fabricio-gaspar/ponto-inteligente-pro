-- Synthetic fixtures in the disposable validation database.
CREATE TEMP TABLE punch_fixture AS
WITH schedule AS (
  INSERT INTO public.schedules (numero, descricao, tipo, empresa_id, config, organization_id)
  SELECT 'QA', 'Teste', 'SEMANAL', id, '{}', organization_id FROM public.companies WHERE nome = 'Empresa A'
  RETURNING id, empresa_id, organization_id
), employees AS (
  INSERT INTO public.employees (nome, cpf, matricula, empresa_id, horario_id, organization_id)
  SELECT 'Teste', '00000000000', 'QA-1', empresa_id, id, organization_id FROM schedule
  RETURNING id, empresa_id, organization_id
)
SELECT * FROM employees;

CREATE FUNCTION pg_temp.punch(instant timestamptz, key text DEFAULT gen_random_uuid()::text,
  session_id uuid DEFAULT NULL, device text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.record_verified_punch(organization_id, id, instant, 'ENTRADA', 'web', device,
    NULL, NULL, key, session_id) FROM punch_fixture;
$$;

DO $$
DECLARE
  f record;
  instant timestamptz := '2026-11-23 07:59:59-03';
  proof_id uuid;
  expired_id uuid;
  key text := gen_random_uuid()::text;
  punch jsonb;
  flag text;
  example record;
BEGIN
  SELECT * INTO STRICT f FROM punch_fixture;
  UPDATE public.organizations SET timezone = 'America/Sao_Paulo' WHERE id = f.organization_id;
  FOR example IN SELECT * FROM (VALUES
    ('08:00', '17:00', '07:59:59', true), ('08:00', '17:00', '08:00:00', false),
    ('08:00', '17:00', '17:00:59', false), ('08:00', '17:00', '17:01:00', true),
    ('22:00', '06:00', '23:00:00', false), ('22:00', '06:00', '05:59:00', false),
    ('22:00', '06:00', '12:00:00', true), ('22:00', '06:00', '06:00:59', false)
  ) t(start_time, end_time, capture_time, outside) LOOP
    UPDATE public.companies SET rep_config = jsonb_build_object('horarioInicio',example.start_time,
      'horarioFim',example.end_time) WHERE id = f.empresa_id;
    punch := pg_temp.punch(('2026-11-23 ' || example.capture_time || '-03')::timestamptz);
    ASSERT (punch->>'outside_operation_window')::boolean = example.outside;
    ASSERT (punch->>'timestamp')::timestamptz = ('2026-11-23 ' || example.capture_time || '-03')::timestamptz;
  END LOOP;

  FOREACH flag IN ARRAY ARRAY['biometriaObrigatoria','validacaoBiometrica','biometriaAtiva'] LOOP
    UPDATE public.companies SET rep_config = jsonb_build_object(flag,true) WHERE id = f.empresa_id;
    BEGIN
      PERFORM pg_temp.punch(instant);
      RAISE EXCEPTION 'Obrigatoriedade ignorada para %', flag;
    EXCEPTION WHEN SQLSTATE 'PB401' THEN NULL;
    END;
  END LOOP;
  -- Synthetic eligibility is required before creating a biometric proof.
  INSERT INTO public.biometric_consents(employee_id,organization_id,versao_termo,hash_termo)
    VALUES(f.id,f.organization_id,'2.0','synthetic-test-consent');
  UPDATE public.employees SET biometric_requested=true, facial_enabled=true WHERE id=f.id;
  INSERT INTO public.biometric_sessions (organization_id,employee_id,provider,provider_session_id,
    status,expires_at,proof_hash) VALUES (f.organization_id,f.id,'aws_rekognition','qa-valid',
    'passed',clock_timestamp()+interval '10 minutes','qa-hash') RETURNING id INTO proof_id;
  INSERT INTO public.biometric_sessions (organization_id,employee_id,provider,provider_session_id,
    status,expires_at) VALUES (f.organization_id,f.id,'aws_rekognition','qa-expired',
    'passed',clock_timestamp()-interval '1 second') RETURNING id INTO expired_id;
  BEGIN
    PERFORM pg_temp.punch(instant,key,expired_id);
    RAISE EXCEPTION 'Prova expirada aceita';
  EXCEPTION WHEN SQLSTATE 'PB403' THEN NULL;
  END;
  BEGIN
    PERFORM pg_temp.punch(instant,key,proof_id,gen_random_uuid()::text);
    RAISE EXCEPTION 'Terminal diferente aceito';
  EXCEPTION WHEN SQLSTATE 'PB403' THEN NULL;
  END;
  -- An error rolling back the punch must also roll back consumption of the proof.
  BEGIN
    PERFORM pg_temp.punch(instant,key,proof_id);
    RAISE EXCEPTION USING ERRCODE = 'PQA01';
  EXCEPTION WHEN SQLSTATE 'PQA01' THEN NULL;
  END;
  ASSERT (SELECT status = 'passed' FROM public.biometric_sessions WHERE id=proof_id);
  ASSERT NOT EXISTS (SELECT FROM public.punches WHERE idempotency_key=key);
  -- Exercise the original RPC signature during the staged rollout.
  punch := public.record_punch_secure(f.organization_id,f.id,instant,'ENTRADA','web',NULL,NULL,NULL,key,
    jsonb_build_object('sessionId',proof_id));
  ASSERT punch->'biometric_proof'->>'proofHash' = 'qa-hash';
  ASSERT NOT (punch->>'outside_operation_window')::boolean;
  ASSERT (SELECT status = 'consumed' AND consumed_at IS NOT NULL FROM public.biometric_sessions WHERE id=proof_id);
  ASSERT pg_temp.punch(instant,key,proof_id) = punch;
  BEGIN
    PERFORM pg_temp.punch(instant,gen_random_uuid()::text,proof_id);
    RAISE EXCEPTION 'Prova consumida reutilizada';
  EXCEPTION WHEN SQLSTATE 'PB403' THEN NULL;
  END;
  ASSERT (SELECT count(*) = 1 FROM public.punches WHERE biometric_proof->>'sessionId'=proof_id::text);
  ASSERT NOT EXISTS (
    SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
    AND proname IN ('record_punch_secure','record_verified_punch')
    AND (has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')
         OR NOT has_function_privilege('service_role',oid,'EXECUTE'))
  );
END;
$$;
