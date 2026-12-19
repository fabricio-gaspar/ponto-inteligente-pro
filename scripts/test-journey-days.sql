-- Exercise the same service-only functions used by the card and the close-period Edge Function.
DO $$
DECLARE
  f record;
  actor_id uuid := '10000000-0000-4000-8000-000000000001';
  other_org uuid := '20000000-0000-4000-8000-000000000002';
  start_day date := '2026-11-01';
  end_day date := '2026-11-30';
  sunday date := '2026-11-22';
  snapshot_v3 jsonb;
  closed_id uuid;
  original_afd jsonb;
  last_shift uuid;
  next_shift uuid;
BEGIN
  SELECT * INTO STRICT f FROM punch_fixture;
  last_shift := (pg_temp.punch('2026-12-01T05:59:00-03')->>'id')::uuid;
  next_shift := (pg_temp.punch('2026-12-01T06:00:00-03')->>'id')::uuid;
  original_afd := public.afd_punch_period(f.organization_id,f.empresa_id,start_day,end_day);
  ASSERT NOT has_function_privilege('authenticated', 'public.journey_days(uuid,uuid,date,date,uuid)', 'execute');
  ASSERT NOT has_function_privilege('anon','public.save_journey_day(uuid,uuid,uuid,date,integer,text,integer,integer,integer,integer,text,uuid)','execute');
  ASSERT NOT has_table_privilege('authenticated','public.period_closures','UPDATE');
  BEGIN
    PERFORM public.save_journey_day(other_org,f.empresa_id,f.id,sunday,0,'dsr',0,0,0,0,'Escala',actor_id);
    RAISE EXCEPTION 'Vínculo de outra organização aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday,0,'dsr',0,-1,0,0,'Escala',actor_id);
    RAISE EXCEPTION 'Crédito negativo aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;
  ASSERT public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday,0,'dsr',0,0,0,0,'Escala',actor_id)=1;
  ASSERT public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday,0,'dsr',0,0,0,0,'Escala',actor_id)=1;
  ASSERT public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday+1,0,'none',35,20,0,0,'Acordo',actor_id)=1;
  ASSERT public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday+2,0,'none',0,0,0,30,'Compensação',actor_id)=1;
  ASSERT (public.hour_bank_statement(f.organization_id,f.empresa_id,f.id,sunday+2,sunday+2)->>'opening')::int=55;
  ASSERT (public.hour_bank_statement(f.organization_id,f.empresa_id,f.id,sunday+2,sunday+2)->>'closing')::int=25;
  ASSERT jsonb_array_length(public.hour_bank_statement(f.organization_id,f.empresa_id,f.id,sunday,end_day)->'history')=3;
  BEGIN
    PERFORM public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday+3,0,'none',0,0,0,26,'Saldo insuficiente',actor_id);
    RAISE EXCEPTION 'Débito acima do saldo aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    PERFORM public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday+1,1,'none',0,0,0,0,'Estorno sem saldo',actor_id);
    RAISE EXCEPTION 'Estorno que invalida débito posterior aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    PERFORM public.hour_bank_statement(other_org,f.empresa_id,f.id,start_day,end_day);
    RAISE EXCEPTION 'Extrato de outra organização aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT NOT has_function_privilege('authenticated','public.hour_bank_statement(uuid,uuid,uuid,date,date)','execute');
  BEGIN
    PERFORM public.save_journey_day_checked(f.organization_id,f.empresa_id,f.id,sunday,0,'dsr',0,0,0,0,'Escala',actor_id,'999999999999');
    RAISE EXCEPTION 'Evidência obsoleta aceita';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  ASSERT public.save_journey_day_checked(f.organization_id,f.empresa_id,f.id,sunday,0,'dsr',0,0,0,0,'Escala',actor_id,public.closure_evidence_revision(f.organization_id))=1;

  ASSERT public.journey_days(other_org,f.empresa_id,start_day,end_day)='[]';
  ASSERT public.journey_days(f.organization_id,f.empresa_id,end_day+1,end_day+30)='[]';
  ASSERT public.journey_days(f.organization_id,f.empresa_id,start_day,end_day,gen_random_uuid())='[]';
  BEGIN
    PERFORM public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday,0,'holiday_rest',0,0,0,0,'Outra escala',actor_id);
    RAISE EXCEPTION 'Edição obsoleta aceita';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  BEGIN
    PERFORM public.close_period_secure(f.organization_id,f.empresa_id,start_day,end_day,'{"version":2}','antigo','{}',actor_id);
    RAISE EXCEPTION 'Fechamento sem evidências aceito';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  snapshot_v3 := jsonb_build_object('version',3,'journeyDays',public.journey_days(f.organization_id,f.empresa_id,start_day,end_day),'sourceEvidenceRevision',public.closure_evidence_revision(f.organization_id));
  ASSERT jsonb_array_length(snapshot_v3->'journeyDays')=3;
  ASSERT snapshot_v3#>>'{journeyDays,0,actor}'=actor_id::text;
  closed_id := (public.close_period_secure(f.organization_id,f.empresa_id,start_day,end_day,snapshot_v3,'primeiro','{}',actor_id)->>'id')::uuid;
  BEGIN
    PERFORM public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday,1,'none',0,0,0,0,'Estorno',actor_id);
    RAISE EXCEPTION 'Alteração em período fechado aceita';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
  ASSERT (SELECT locked FROM public.punches WHERE id=last_shift);
  BEGIN
    UPDATE public.punches SET locked=false, locked_at=NULL WHERE id=last_shift;
    RAISE EXCEPTION 'Desbloqueio direto aceito';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Batida fechada não pode ser reaberta' THEN RAISE; END IF;
  END;
  ASSERT (SELECT NOT locked FROM public.punches WHERE id=next_shift);
  PERFORM public.close_period_secure(f.organization_id,f.empresa_id,end_day+1,end_day+1,
    jsonb_build_object('version',3,'journeyDays','[]'::jsonb,'sourceEvidenceRevision',public.closure_evidence_revision(f.organization_id)), 'dia-seguinte','{}',actor_id);
  PERFORM public.reopen_period_secure(f.organization_id,closed_id,'Conferência da escala do funcionário',actor_id);
  ASSERT (SELECT NOT locked FROM public.punches WHERE id=last_shift);
  ASSERT (SELECT locked FROM public.punches WHERE id=next_shift);
  ASSERT public.save_journey_day(f.organization_id,f.empresa_id,f.id,sunday,1,'none',0,0,0,0,'Estorno',actor_id)=2;
  BEGIN
    PERFORM public.close_period_secure(f.organization_id,f.empresa_id,start_day,end_day,snapshot_v3,'obsoleto','{}',actor_id);
    RAISE EXCEPTION 'Fechamento com revisão desatualizada aceito';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  ASSERT (SELECT snapshot=snapshot_v3 AND status='reopened' FROM public.period_closures WHERE id=closed_id);
  snapshot_v3 := jsonb_set(snapshot_v3,'{journeyDays}',public.journey_days(f.organization_id,f.empresa_id,start_day,end_day));
  ASSERT snapshot_v3#>>'{journeyDays,0,rest}'='none' AND snapshot_v3#>>'{journeyDays,0,revision}'='2';
  snapshot_v3 := jsonb_set(snapshot_v3,'{sourceEvidenceRevision}',to_jsonb(public.closure_evidence_revision(f.organization_id)));
  PERFORM public.close_period_secure(f.organization_id,f.empresa_id,start_day,end_day,snapshot_v3,'segundo','{}',actor_id);
  ASSERT (SELECT count(*)=2 FROM fiscal_private.journey_day_revisions WHERE employee_id=f.id AND work_date=sunday);
  ASSERT original_afd=public.afd_punch_period(f.organization_id,f.empresa_id,start_day,end_day);
END $$;
