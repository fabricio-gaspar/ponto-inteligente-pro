DO $$
DECLARE
  f record;
  lines jsonb;
  first_line text;
  second_line text;
  org_b uuid := '20000000-0000-4000-8000-000000000002';
BEGIN
  SELECT * INTO STRICT f FROM punch_fixture;
  lines := public.afd_punch_period(f.organization_id,f.empresa_id,'2026-11-01','2026-11-30');
  ASSERT jsonb_array_length(lines)>2;
  first_line := lines->>0;
  second_line := lines->>1;
  ASSERT length(first_line)=137 AND left(first_line,10)='0000000017';
  ASSERT substring(first_line,11,24)='2026-11-23T07:59:00-0300';
  ASSERT right(first_line,64)=encode(digest(left(first_line,73),'sha256'),'hex');
  ASSERT right(second_line,64)=encode(digest(left(second_line,73)||right(first_line,64),'sha256'),'hex');
  UPDATE public.employees SET cpf='00000000001' WHERE id=f.id;
  ASSERT public.afd_punch_period(f.organization_id,f.empresa_id,'2026-11-01','2026-11-30')=lines;
  ASSERT public.afd_punch_period(org_b,f.empresa_id,'2026-11-01','2026-11-30')='[]';
  ASSERT public.closure_punch_evidence(org_b,f.empresa_id,'2026-11-01','2026-11-30')='[]';
  ASSERT NOT has_schema_privilege('authenticated','fiscal_private','usage');
  ASSERT NOT has_function_privilege('authenticated','public.afd_punch_period(uuid,uuid,date,date)','EXECUTE');

  -- Test authenticated administrative changes and interleaving of NSRs.
  ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb;
  UPDATE auth.users SET raw_app_meta_data='{"cpf":"12345678901"}' WHERE id=auth.uid();
  UPDATE public.companies SET rep_p=true,endereco='Rua Teste',rep_config='{}' WHERE id=f.empresa_id;
  UPDATE public.employees SET nome='Pessoa Teste' WHERE id=f.id;
  ASSERT EXISTS (SELECT FROM fiscal_private.admin_events WHERE company_id=f.empresa_id AND substring(body,10,1)='2' AND length(body)=327);
  ASSERT EXISTS (SELECT FROM fiscal_private.admin_events WHERE company_id=f.empresa_id AND substring(body,10,1)='5' AND length(body)=114);
  PERFORM pg_temp.punch('2026-11-23T18:00:00Z');
  ASSERT EXISTS (SELECT FROM fiscal_private.punch_facts WHERE company_id=f.empresa_id AND nsr=(SELECT max(nsr)+1 FROM fiscal_private.admin_events WHERE company_id=f.empresa_id) AND length(type7)=137);
  PERFORM public.record_rep_event(f.organization_id,f.empresa_id,f.id,'07','2026-11-20T20:00:45Z');
  PERFORM public.record_rep_event(f.organization_id,f.empresa_id,f.id,'07','2026-11-20T20:00:45Z');
  ASSERT (SELECT count(*)=1 FROM fiscal_private.admin_events WHERE company_id=f.empresa_id AND substr(body,10,1)='6');
  PERFORM public.record_rep_event(f.organization_id,f.empresa_id,gen_random_uuid(),'clock','2026-11-20T20:01Z','2026-11-20T20:02Z','12345678901');
  ASSERT EXISTS(SELECT FROM fiscal_private.admin_events WHERE company_id=f.empresa_id AND substr(body,10,1)='4' AND length(body)=69);
  ASSERT NOT has_function_privilege('authenticated','public.record_rep_event(uuid,uuid,uuid,text,timestamptz,timestamptz,text)','EXECUTE');
END;
$$;
