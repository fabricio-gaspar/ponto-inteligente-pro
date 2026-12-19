-- Bank movements remain the existing, revisioned journey decisions.
-- Never infer credits from overtime or turn absences into bank debits.
CREATE FUNCTION fiscal_private.guard_hour_bank_balance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous fiscal_private.journey_day_revisions%ROWTYPE;
  lowest bigint;
BEGIN
  SELECT * INTO previous FROM fiscal_private.journey_day_revisions
  WHERE organization_id=NEW.organization_id AND company_id=NEW.company_id
    AND employee_id=NEW.employee_id AND work_date=NEW.work_date AND revision<NEW.revision
  ORDER BY revision DESC LIMIT 1;
  IF coalesce(previous.credit50,0)=NEW.credit50 AND coalesce(previous.credit70,0)=NEW.credit70
    AND coalesce(previous.credit100,0)=NEW.credit100 AND coalesce(previous.used,0)=NEW.used THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT FROM public.period_closures WHERE organization_id=NEW.organization_id
    AND company_id=NEW.company_id AND status='closed' AND ends_on>=NEW.work_date) THEN
    RAISE EXCEPTION 'Reabra os períodos fechados afetados antes de alterar o banco de horas.'
      USING ERRCODE='55000';
  END IF;
  SELECT min(balance) INTO lowest FROM (
    SELECT sum(credit50::bigint+credit70+credit100-used) OVER (ORDER BY work_date) AS balance
    FROM (
      SELECT DISTINCT ON (work_date) work_date,credit50,credit70,credit100,used
      FROM fiscal_private.journey_day_revisions
      WHERE organization_id=NEW.organization_id AND company_id=NEW.company_id AND employee_id=NEW.employee_id
      ORDER BY work_date,revision DESC
    ) latest
  ) running;
  IF lowest < 0 THEN
    RAISE EXCEPTION 'Saldo insuficiente na data da compensação ou em movimento posterior.'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fiscal_private.guard_hour_bank_balance() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER guard_hour_bank_balance AFTER INSERT ON fiscal_private.journey_day_revisions
FOR EACH ROW EXECUTE FUNCTION fiscal_private.guard_hour_bank_balance();

CREATE FUNCTION public.hour_bank_statement(p_org uuid,p_company uuid,p_employee uuid,p_start date,p_end date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE opening bigint; credits bigint; debits bigint; history jsonb;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR NOT EXISTS (
    SELECT FROM public.employees WHERE id=p_employee AND organization_id=p_org AND empresa_id=p_company
  ) THEN RAISE EXCEPTION 'Vínculo ou período inválido.' USING ERRCODE='22023'; END IF;
  WITH latest AS (
    SELECT DISTINCT ON (work_date) work_date,credit50,credit70,credit100,used
    FROM fiscal_private.journey_day_revisions
    WHERE organization_id=p_org AND company_id=p_company AND employee_id=p_employee AND work_date<=p_end
    ORDER BY work_date,revision DESC
  )
  SELECT coalesce(sum(credit50::bigint+credit70+credit100-used) FILTER (WHERE work_date<p_start),0),
    coalesce(sum(credit50::bigint+credit70+credit100) FILTER (WHERE work_date>=p_start),0),
    coalesce(sum(used) FILTER (WHERE work_date>=p_start),0)
    INTO opening,credits,debits FROM latest;
  SELECT coalesce(jsonb_agg(jsonb_build_object('date',work_date,'revision',revision,
    'credit50',credit50,'credit70',credit70,'credit100',credit100,'used',used,
    'reason',reason,'actor',actor,'recordedAt',recorded_at) ORDER BY work_date,revision),'[]'::jsonb)
    INTO history FROM fiscal_private.journey_day_revisions
    WHERE organization_id=p_org AND company_id=p_company AND employee_id=p_employee
      AND work_date BETWEEN p_start AND p_end;
  RETURN jsonb_build_object('opening',opening,'credits',credits,'used',debits,
    'closing',opening+credits-debits,'history',history);
END $$;
REVOKE ALL ON FUNCTION public.hour_bank_statement(uuid,uuid,uuid,date,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hour_bank_statement(uuid,uuid,uuid,date,date) TO service_role;

-- Reject a save if any evidence used to calculate the card changed while it was read.
CREATE FUNCTION public.save_journey_day_checked(p_org uuid,p_company uuid,p_employee uuid,p_date date,
  p_expected integer,p_rest text,p_credit50 integer,p_credit70 integer,p_credit100 integer,
  p_used integer,p_reason text,p_actor uuid,p_source_revision text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_revision bigint;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR p_source_revision IS NULL
    OR p_source_revision !~ '^(0|[1-9][0-9]*)$' THEN
    RAISE EXCEPTION 'Revisão das evidências inválida.' USING ERRCODE='40001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company::text,714007));
  SELECT revision INTO current_revision FROM period_closure_private.source_revisions
    WHERE organization_id=p_org FOR UPDATE;
  IF p_source_revision IS DISTINCT FROM coalesce(current_revision,0)::text THEN
    RAISE EXCEPTION 'As evidências mudaram. Atualize o cartão e tente novamente.' USING ERRCODE='40001';
  END IF;
  RETURN public.save_journey_day(p_org,p_company,p_employee,p_date,p_expected,p_rest,
    p_credit50,p_credit70,p_credit100,p_used,p_reason,p_actor);
END $$;
REVOKE ALL ON FUNCTION public.save_journey_day_checked(uuid,uuid,uuid,date,integer,text,integer,integer,integer,integer,text,uuid,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_journey_day_checked(uuid,uuid,uuid,date,integer,text,integer,integer,integer,integer,text,uuid,text)
  TO service_role;
