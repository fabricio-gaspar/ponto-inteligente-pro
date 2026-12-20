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
