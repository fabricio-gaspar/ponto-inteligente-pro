-- Run only inside the disposable caller's transaction; all data is synthetic.
DO $$
DECLARE f record; sid uuid; n integer; h text := repeat('a', 64);
BEGIN
 SELECT * INTO STRICT f FROM punch_fixture;
 UPDATE public.employees SET biometric_requested=true WHERE id=f.id;
 INSERT INTO public.employee_portal_sessions(organization_id,employee_id,token_hash,expires_at)
 VALUES(f.organization_id,f.id,'synthetic-biometric-consent',clock_timestamp()+interval '1 hour') RETURNING id INTO sid;
 ASSERT NOT has_function_privilege('authenticated','public.record_employee_biometric_choice(uuid,uuid,uuid,uuid,boolean,text,text,text)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.record_employee_biometric_choice(uuid,uuid,uuid,uuid,boolean,text,text,text)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.record_employee_biometric_choice(uuid,uuid,uuid,uuid,boolean,text,text,text)','EXECUTE');
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,gen_random_uuid(),f.id,f.empresa_id,false,'2.0',h,NULL);
  RAISE EXCEPTION 'wrong organization accepted';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM = 'wrong organization accepted' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,gen_random_uuid(),false,'2.0',h,NULL);
  RAISE EXCEPTION 'wrong company accepted';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM = 'wrong company accepted' THEN RAISE; END IF; END;
 BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'2.0',h,NULL);
  RAISE EXCEPTION 'authenticated executed RPC';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RESET ROLE;
 UPDATE public.employee_portal_sessions SET revoked_at=clock_timestamp() WHERE id=sid;
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'2.0',h,NULL);
  RAISE EXCEPTION 'revoked session accepted';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM = 'revoked session accepted' THEN RAISE; END IF; END;
 UPDATE public.employee_portal_sessions SET revoked_at=NULL, expires_at=clock_timestamp()-interval '1 second' WHERE id=sid;
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'2.0',h,NULL);
  RAISE EXCEPTION 'expired session accepted';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM = 'expired session accepted' THEN RAISE; END IF; END;
 UPDATE public.employee_portal_sessions SET expires_at=clock_timestamp()+interval '1 hour' WHERE id=sid;
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'1.0',h,NULL);
  RAISE EXCEPTION 'wrong version accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 SELECT count(*) INTO n FROM public.biometric_consents WHERE employee_id=f.id AND hash_termo=h;
 ALTER TABLE public.audit_logs ADD CONSTRAINT test_fail_initial_audit CHECK (action <> 'EMPLOYEE_BIOMETRIC_CONSENT_SIGNED') NOT VALID;
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'2.0',h,NULL);
  RAISE EXCEPTION 'initial audit failure not raised';
 EXCEPTION WHEN check_violation THEN NULL; END;
 ASSERT NOT (SELECT facial_enabled FROM public.employees WHERE id=f.id);
 ASSERT (SELECT count(*)=n FROM public.biometric_consents WHERE employee_id=f.id AND hash_termo=h);
 ALTER TABLE public.audit_logs DROP CONSTRAINT test_fail_initial_audit;
 PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'2.0',h,'127.0.0.1');
 ASSERT (SELECT facial_enabled FROM public.employees WHERE id=f.id);
 ASSERT (SELECT count(*)=n+1 FROM public.biometric_consents WHERE employee_id=f.id AND hash_termo=h AND versao_termo='2.0');
 ASSERT EXISTS (SELECT FROM public.audit_logs WHERE entity_id=f.id::text AND action='EMPLOYEE_BIOMETRIC_CONSENT_SIGNED' AND details->>'sessionId'=sid::text AND details->>'version'='2.0' AND details->>'termHash'=h);
 INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
 VALUES(f.organization_id,f.id,'synthetic','synthetic-created','created',clock_timestamp()+interval '1 hour'),
       (f.organization_id,f.id,'synthetic','synthetic-passed','passed',clock_timestamp()+interval '1 hour');
 -- Constraint forces the final audit insert to fail, after the preceding writes.
 ALTER TABLE public.audit_logs ADD CONSTRAINT test_fail_consent_audit CHECK (action NOT IN ('EMPLOYEE_BIOMETRIC_CONSENT_SIGNED','EMPLOYEE_BIOMETRIC_CONSENT_REVOKED')) NOT VALID;
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,true,'2.0',h,NULL);
  RAISE EXCEPTION 'audit failure not raised';
 EXCEPTION WHEN check_violation THEN NULL; END;
 ASSERT (SELECT facial_enabled FROM public.employees WHERE id=f.id);
 ASSERT (SELECT count(*)=2 FROM public.biometric_sessions WHERE provider_session_id IN ('synthetic-created','synthetic-passed') AND status IN ('created','passed'));
 BEGIN
  PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,false,'2.0',h,NULL);
  RAISE EXCEPTION 'audit failure not raised';
 EXCEPTION WHEN check_violation THEN NULL; END;
 ASSERT (SELECT count(*)=n+1 FROM public.biometric_consents WHERE employee_id=f.id AND hash_termo=h);
 ALTER TABLE public.audit_logs DROP CONSTRAINT test_fail_consent_audit;
 PERFORM public.record_employee_biometric_choice(sid,f.organization_id,f.id,f.empresa_id,true,'2.0',h,NULL);
 ASSERT NOT (SELECT facial_enabled FROM public.employees WHERE id=f.id);
 ASSERT (SELECT count(*)=2 FROM public.biometric_sessions WHERE provider_session_id IN ('synthetic-created','synthetic-passed') AND status='failed');
 ASSERT EXISTS (SELECT FROM public.audit_logs WHERE entity_id=f.id::text AND action='EMPLOYEE_BIOMETRIC_CONSENT_REVOKED' AND details->>'sessionId'=sid::text);
 BEGIN
  UPDATE public.employees SET facial_enabled=true WHERE id=f.id;
  RAISE EXCEPTION 'old consent enabled biometrics after revocation';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
  VALUES(f.organization_id,f.id,'synthetic','after-revocation','created',clock_timestamp()+interval '1 hour');
  RAISE EXCEPTION 'session created after revocation';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Administrative request never grants consent by itself.
DO $$
DECLARE f record;
BEGIN
 SELECT * INTO STRICT f FROM punch_fixture;
 UPDATE public.employees SET biometric_requested=false WHERE id=f.id;
 UPDATE public.employees SET biometric_requested=true WHERE id=f.id;
 ASSERT NOT (SELECT facial_enabled FROM public.employees WHERE id=f.id);
 BEGIN
  UPDATE public.employees SET facial_enabled=true WHERE id=f.id;
  RAISE EXCEPTION 'administrative request bypassed personal consent';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.employees SET biometric_requested=false WHERE id=f.id;
 BEGIN
  UPDATE public.employees SET facial_enabled=true WHERE id=f.id;
  RAISE EXCEPTION 'biometrics enabled without request';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Synthetic data only; run inside a transaction that will be rolled back.
DO $$
DECLARE f record; emp uuid; aid uuid; sid uuid; consent_session uuid; digest_value text;
 aws_attempt uuid; aws_session uuid;
 owner_id uuid := '10000000-0000-4000-8000-000000000001';
 outsider uuid := '10000000-0000-4000-8000-000000000002';
 operator_id uuid := '10000000-0000-4000-8000-000000000003';
 n int;
BEGIN
 SELECT * INTO STRICT f FROM punch_fixture;
 INSERT INTO public.employees(nome,cpf,matricula,empresa_id,horario_id,organization_id,foto_base64)
 SELECT 'Teste autorização','11111111111','ADMIN-BIO',empresa_id,horario_id,organization_id,'synthetic-photo'
 FROM public.employees WHERE id=f.id RETURNING id INTO emp;
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,emp);
 ASSERT NOT has_function_privilege('anon','public.biometric_employee_eligible(uuid,uuid)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.biometric_employee_eligible(uuid,uuid)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.biometric_employee_eligible(uuid,uuid)','EXECUTE');
 ASSERT NOT has_table_privilege('authenticated','public.biometric_administrative_authorizations','INSERT');
 ASSERT NOT has_function_privilege('anon','public.set_biometric_administrative_authorization(uuid,uuid,boolean,text,text)','EXECUTE');
 PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,true,'hipótese informada',NULL);
  RAISE EXCEPTION 'outro tenant aceito'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',operator_id::text,true);
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,true,'hipótese informada',NULL);
  RAISE EXCEPTION 'operador aceito'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,true,'   ',NULL);
  RAISE EXCEPTION 'base vazia aceita'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,gen_random_uuid(),true,'hipótese informada',NULL);
  RAISE EXCEPTION 'funcionário ausente aceito'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 ALTER TABLE public.audit_logs ADD CONSTRAINT test_admin_audit_failure CHECK (action <> 'BIOMETRIC_ADMIN_AUTHORIZED') NOT VALID;
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,true,'hipótese informada',NULL);
  RAISE EXCEPTION 'falha de auditoria ignorada'; EXCEPTION WHEN check_violation THEN NULL; END;
 ASSERT NOT EXISTS(SELECT FROM public.biometric_administrative_authorizations WHERE employee_id=emp);
 ASSERT NOT (SELECT facial_enabled FROM public.employees WHERE id=emp);
 ALTER TABLE public.audit_logs DROP CONSTRAINT test_admin_audit_failure;
 aid := public.set_biometric_administrative_authorization(f.organization_id,emp,true,'hipótese informada pelo controlador',NULL);
 ASSERT public.biometric_employee_eligible(f.organization_id,emp);
 SET LOCAL ROLE service_role;
 ASSERT public.biometric_employee_eligible(f.organization_id,emp);
 RESET ROLE;
 ASSERT NOT public.biometric_employee_eligible(gen_random_uuid(),emp);
 ASSERT (SELECT facial_enabled AND biometric_requested FROM public.employees WHERE id=emp);
 ASSERT NOT EXISTS(SELECT FROM public.biometric_consents WHERE employee_id=emp);
 SET LOCAL ROLE authenticated;
 ASSERT (SELECT count(*)=1 FROM public.biometric_administrative_authorizations WHERE employee_id=emp);
 PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
 ASSERT NOT EXISTS(SELECT FROM public.biometric_administrative_authorizations WHERE employee_id=emp);
 PERFORM set_config('request.jwt.claim.sub',operator_id::text,true);
 ASSERT NOT EXISTS(SELECT FROM public.biometric_administrative_authorizations WHERE employee_id=emp);
 RESET ROLE;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 ASSERT EXISTS(SELECT FROM public.audit_logs WHERE entity_id=emp::text AND action='BIOMETRIC_ADMIN_AUTHORIZED' AND user_id=owner_id AND details->>'authorizationId'=aid::text);
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,true,'outra',NULL);
  RAISE EXCEPTION 'duplicata aceita'; EXCEPTION WHEN unique_violation THEN NULL; END;
 IF to_regprocedure('public.store_uniface_face_reference(uuid,uuid,text,text,text,uuid,text,uuid)') IS NOT NULL THEN
  digest_value := encode(digest(convert_to('synthetic-photo','UTF8'),'sha256'),'hex');
  ASSERT public.store_uniface_face_reference(f.organization_id,emp,digest_value,repeat('x',80),'admin',NULL,NULL,owner_id);
 END IF;
 IF to_regclass('public.aws_face_enrollments') IS NOT NULL THEN
  INSERT INTO public.aws_face_enrollments(organization_id,company_id,employee_id,administrative_authorization_id,face_id,photo_sha256)
  VALUES(f.organization_id,f.empresa_id,emp,aid,'synthetic-face',repeat('a',64));
  BEGIN UPDATE public.aws_face_enrollments SET administrative_authorization_id=gen_random_uuid() WHERE employee_id=emp;
   RAISE EXCEPTION 'autorização AWS inexistente aceita'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.aws_liveness_attempts(organization_id,company_id,user_id,provider_session_id,status,expires_at)
  VALUES(f.organization_id,f.empresa_id,owner_id,'synthetic-aws-admin','processing',clock_timestamp()+interval '5 minutes') RETURNING id INTO aws_attempt;
  aws_session := public.finish_aws_liveness_attempt(aws_attempt,emp,0.9,0.99,repeat('b',64));
  ASSERT EXISTS(SELECT FROM public.biometric_sessions WHERE id=aws_session AND status='passed');
 END IF;
 INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
 VALUES(f.organization_id,emp,'uniface-4.5.0-passive-v1','synthetic-admin-proof','passed',clock_timestamp()+interval '5 minutes') RETURNING id INTO sid;
 ALTER TABLE public.audit_logs ADD CONSTRAINT test_admin_revoke_audit_failure CHECK (action <> 'BIOMETRIC_ADMIN_REVOKED') NOT VALID;
 BEGIN PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,false,NULL,'encerramento');
  RAISE EXCEPTION 'falha de auditoria na revogação ignorada'; EXCEPTION WHEN check_violation THEN NULL; END;
 ASSERT public.biometric_employee_eligible(f.organization_id,emp);
 ASSERT (SELECT facial_enabled FROM public.employees WHERE id=emp);
 ASSERT (SELECT status='passed' FROM public.biometric_sessions WHERE id=sid);
 ALTER TABLE public.audit_logs DROP CONSTRAINT test_admin_revoke_audit_failure;
 PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,false,NULL,'encerramento');
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,emp);
 ASSERT (SELECT NOT facial_enabled FROM public.employees WHERE id=emp);
 ASSERT (SELECT status='failed' FROM public.biometric_sessions WHERE id=sid);
 IF aws_session IS NOT NULL THEN ASSERT (SELECT status='failed' FROM public.biometric_sessions WHERE id=aws_session); END IF;
 IF to_regclass('public.uniface_face_references') IS NOT NULL THEN
  ASSERT NOT EXISTS(SELECT FROM public.uniface_face_references WHERE employee_id=emp);
 END IF;
 ASSERT EXISTS(SELECT FROM public.biometric_administrative_authorizations WHERE id=aid AND revoked_by=owner_id AND revocation_reason='encerramento');
 ASSERT EXISTS(SELECT FROM public.audit_logs WHERE entity_id=emp::text AND action='BIOMETRIC_ADMIN_REVOKED' AND user_id=owner_id);
 BEGIN UPDATE public.employees SET facial_enabled=true WHERE id=emp;
  RAISE EXCEPTION 'habilitação sem autorização aceita'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
  VALUES(f.organization_id,emp,'test','synthetic-denied','passed',clock_timestamp()+interval '5 minutes');
  RAISE EXCEPTION 'sessão sem autorização aceita'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- A real personal consent remains independent, and its revocation still disables biometric use.
 INSERT INTO public.employee_portal_sessions(organization_id,employee_id,token_hash,expires_at)
 VALUES(f.organization_id,emp,'synthetic-admin-portal',clock_timestamp()+interval '1 hour') RETURNING id INTO consent_session;
 PERFORM public.record_employee_biometric_choice(consent_session,f.organization_id,emp,f.empresa_id,false,'2.0',repeat('a',64),NULL);
 ASSERT public.biometric_employee_eligible(f.organization_id,emp);
 PERFORM public.record_employee_biometric_choice(consent_session,f.organization_id,emp,f.empresa_id,true,'2.0',repeat('a',64),NULL);
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,emp);
 ASSERT NOT (SELECT facial_enabled FROM public.employees WHERE id=emp);
 SELECT count(*) INTO n FROM public.biometric_consents WHERE employee_id=emp;
 aid := public.set_biometric_administrative_authorization(f.organization_id,emp,true,'nova hipótese declarada',NULL);
 ASSERT public.biometric_employee_eligible(f.organization_id,emp);
 ASSERT (SELECT count(*)=n FROM public.biometric_consents WHERE employee_id=emp);
 ASSERT (SELECT count(*)=2 FROM public.biometric_administrative_authorizations WHERE employee_id=emp);
 UPDATE public.employees SET ativo=false WHERE id=emp;
 PERFORM public.set_biometric_administrative_authorization(f.organization_id,emp,false,NULL,'inativo');
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,emp);
END $$;

-- Reproduce pre-migration enabled employees with actual legacy v1 consent.
-- The guard is bypassed only while preparing synthetic historical rows.
DO $$
DECLARE f record; legacy uuid; revoked uuid; portal uuid; sid uuid; revoked_sid uuid; consents_before integer;
BEGIN
 SELECT * INTO STRICT f FROM punch_fixture;
 INSERT INTO public.employees(nome,cpf,matricula,empresa_id,horario_id,organization_id)
 SELECT 'Legado ativo','22222222222','BIO-LEGACY',empresa_id,horario_id,organization_id
 FROM public.employees WHERE id=f.id RETURNING id INTO legacy;
 INSERT INTO public.employees(nome,cpf,matricula,empresa_id,horario_id,organization_id)
 SELECT 'Legado revogado','33333333333','BIO-REVOKED',empresa_id,horario_id,organization_id
 FROM public.employees WHERE id=f.id RETURNING id INTO revoked;
 INSERT INTO public.biometric_consents(organization_id,employee_id,versao_termo,hash_termo,data_aceite)
 VALUES(f.organization_id,legacy,'1.0','synthetic-v1',clock_timestamp()-interval '1 hour'),
       (f.organization_id,revoked,'1.0','synthetic-v1-revoked',clock_timestamp()-interval '1 hour');
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,legacy);
 UPDATE public.employees SET biometric_requested=true WHERE id IN (legacy,revoked);
 BEGIN
  UPDATE public.employees SET facial_enabled=true WHERE id=legacy;
  RAISE EXCEPTION 'v1 enabled disabled employee';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 ALTER TABLE public.employees DISABLE TRIGGER zz_guard_employee_biometric_enable;
 UPDATE public.employees SET facial_enabled=true WHERE id IN (legacy,revoked);
 ALTER TABLE public.employees ENABLE TRIGGER zz_guard_employee_biometric_enable;
 SELECT count(*) INTO consents_before FROM public.biometric_consents WHERE employee_id IN (legacy,revoked);
 ASSERT public.biometric_employee_eligible(f.organization_id,legacy), 'active v1 denied';
 ASSERT NOT public.biometric_employee_eligible(gen_random_uuid(),legacy), 'cross-tenant v1 accepted';
 INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
 VALUES(f.organization_id,legacy,'synthetic','synthetic-legacy-active','created',clock_timestamp()+interval '1 hour') RETURNING id INTO sid;
 UPDATE public.employees SET facial_enabled=false WHERE id=legacy;
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,legacy), 'disabled v1 accepted';
 BEGIN UPDATE public.employees SET facial_enabled=true WHERE id=legacy;
  RAISE EXCEPTION 'legacy v1 reactivated'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
 VALUES(f.organization_id,revoked,'synthetic','synthetic-legacy-before-revocation','passed',clock_timestamp()+interval '1 hour') RETURNING id INTO revoked_sid;
 INSERT INTO public.audit_logs(organization_id,action,entity_type,entity_id,"timestamp")
 VALUES(f.organization_id,'EMPLOYEE_BIOMETRIC_CONSENT_REVOKED','employee',revoked::text,clock_timestamp());
 ASSERT (SELECT facial_enabled FROM public.employees WHERE id=revoked);
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,revoked), 'revoked v1 accepted while enabled';
 BEGIN INSERT INTO public.biometric_sessions(organization_id,employee_id,provider,provider_session_id,status,expires_at)
  VALUES(f.organization_id,revoked,'synthetic','synthetic-legacy-revoked','created',clock_timestamp()+interval '1 hour');
  RAISE EXCEPTION 'revoked v1 allowed session'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.employee_portal_sessions(organization_id,employee_id,token_hash,expires_at)
 VALUES(f.organization_id,revoked,'synthetic-v1-revoke-portal',clock_timestamp()+interval '1 hour') RETURNING id INTO portal;
 PERFORM public.record_employee_biometric_choice(portal,f.organization_id,revoked,f.empresa_id,true,'2.0',repeat('a',64),NULL);
 ASSERT NOT (SELECT facial_enabled FROM public.employees WHERE id=revoked);
 ASSERT (SELECT status='failed' FROM public.biometric_sessions WHERE id=revoked_sid);
 BEGIN UPDATE public.employees SET facial_enabled=true WHERE id=revoked;
  RAISE EXCEPTION 'revoked v1 reactivated'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 ASSERT (SELECT count(*)=consents_before FROM public.biometric_consents WHERE employee_id IN (legacy,revoked));
 ASSERT NOT EXISTS(SELECT FROM public.biometric_administrative_authorizations WHERE employee_id IN (legacy,revoked));
 -- A subsequent genuine v2 choice remains able to enable the disabled employee.
 INSERT INTO public.employee_portal_sessions(organization_id,employee_id,token_hash,expires_at)
 VALUES(f.organization_id,legacy,'synthetic-v1-to-v2-portal',clock_timestamp()+interval '1 hour') RETURNING id INTO portal;
 PERFORM public.record_employee_biometric_choice(portal,f.organization_id,legacy,f.empresa_id,false,'2.0',repeat('a',64),NULL);
 ASSERT (SELECT facial_enabled FROM public.employees WHERE id=legacy);
 ASSERT public.biometric_employee_eligible(f.organization_id,legacy);
 PERFORM public.record_employee_biometric_choice(portal,f.organization_id,legacy,f.empresa_id,true,'2.0',repeat('a',64),NULL);
 ASSERT NOT public.biometric_employee_eligible(f.organization_id,legacy);
END $$;
