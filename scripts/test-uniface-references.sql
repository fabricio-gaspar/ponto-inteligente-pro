-- Synthetic fixtures only; no production employee data is used.
DO $$
DECLARE
  f record;
  admin_a uuid := '10000000-0000-4000-8000-000000000001';
  admin_b uuid := '10000000-0000-4000-8000-000000000002';
  digest_value text;
  capture_digest text := repeat('b', 64);
  session_id uuid;
  result jsonb;
BEGIN
  SELECT * INTO STRICT f FROM punch_fixture;
  INSERT INTO public.biometric_consents (employee_id, organization_id, hash_termo, versao_termo)
  VALUES (f.id, f.organization_id, 'synthetic-consent', '2.0');
  UPDATE public.employees SET foto_base64 = 'synthetic-reference', biometric_requested = true, facial_enabled = true WHERE id = f.id;
  digest_value := encode(digest(convert_to('synthetic-reference', 'UTF8'), 'sha256'), 'hex');

  ASSERT NOT public.store_uniface_face_reference(f.organization_id, f.id, digest_value, repeat('x', 80),
    'admin', NULL, NULL, admin_b), 'Administrador de outra organização aceito';
  ASSERT NOT public.store_uniface_face_reference(f.organization_id, f.id, repeat('a', 64), repeat('x', 80),
    'admin', NULL, NULL, admin_a), 'Referência de outra foto aceita';
  FOR counter IN 1..3 LOOP
    ASSERT public.store_uniface_face_reference(f.organization_id, f.id, digest_value, repeat('x', 80),
      'admin', NULL, NULL, admin_a), 'Cadastro administrativo recusado';
  END LOOP;
  ASSERT (SELECT count(*) = 2 FROM public.uniface_face_references WHERE employee_id = f.id AND source = 'admin');

  INSERT INTO public.biometric_sessions (
    organization_id, employee_id, provider, provider_session_id, status, expires_at,
    confidence, liveness_score, uniface_capture_digest, uniface_reference_digest
  ) VALUES (
    f.organization_id, f.id, 'uniface-4.5.0-passive-v1', 'synthetic-learning', 'passed',
    clock_timestamp() + interval '5 minutes', 0.90, 0.99, capture_digest, digest_value
  ) RETURNING id INTO session_id;
  ASSERT NOT public.store_uniface_face_reference(f.organization_id, f.id, digest_value, repeat('y', 80),
    'punch', session_id, capture_digest, NULL), 'Referência aprendida antes de registrar ponto';
  result := pg_temp.punch(clock_timestamp(), gen_random_uuid()::text, session_id);
  ASSERT result->'biometric_proof'->>'sessionId' = session_id::text;
  ASSERT NOT public.store_uniface_face_reference(f.organization_id, f.id, digest_value, repeat('y', 80),
    'punch', session_id, repeat('c', 64), NULL), 'Imagem diferente da sessão aceita';
  ASSERT public.store_uniface_face_reference(f.organization_id, f.id, digest_value, repeat('y', 80),
    'punch', session_id, capture_digest, NULL), 'Referência de batida confirmada recusada';
  ASSERT public.store_uniface_face_reference(f.organization_id, f.id, digest_value, repeat('y', 80),
    'punch', session_id, capture_digest, NULL), 'Repetição idempotente recusada';
  ASSERT (SELECT count(*) = 1 FROM public.uniface_face_references WHERE employee_id = f.id AND source = 'punch');
  ASSERT uniface_private.has_verified_punch(session_id, f.organization_id, f.id);
  EXECUTE 'CREATE SCHEMA punch_proof_private';
  EXECUTE 'CREATE TABLE punch_proof_private.punch_proofs (punch_id uuid, session_id uuid)';
  EXECUTE 'INSERT INTO punch_proof_private.punch_proofs VALUES ($1, $2)'
    USING (result->>'id')::uuid, session_id;
  ASSERT uniface_private.has_verified_punch(session_id, f.organization_id, f.id), 'Prova privada não reconhecida';
  ASSERT NOT uniface_private.has_verified_punch(session_id, f.organization_id, gen_random_uuid()),
    'Prova privada aceita para outro funcionário';
  EXECUTE 'DROP SCHEMA punch_proof_private CASCADE';
  ASSERT NOT has_table_privilege('anon', 'public.uniface_face_references', 'SELECT');
  ASSERT NOT has_table_privilege('authenticated', 'public.uniface_face_references', 'SELECT');
  ASSERT NOT has_function_privilege('authenticated',
    'public.store_uniface_face_reference(uuid,uuid,text,text,text,uuid,text,uuid)', 'EXECUTE');
  UPDATE public.employees SET facial_enabled = false WHERE id = f.id;
  ASSERT NOT EXISTS (SELECT 1 FROM public.uniface_face_references WHERE employee_id = f.id),
    'Referências não removidas ao desativar a biometria';
END;
$$;
