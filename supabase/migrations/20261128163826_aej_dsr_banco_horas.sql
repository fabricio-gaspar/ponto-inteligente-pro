-- close_period_secure and the company model both use this flag. Older installations may lack it.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;

-- Daily decisions belong to the PTRP. They do not consume an NSR in the REP.
CREATE TABLE fiscal_private.journey_day_revisions (
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  work_date date NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  rest text NOT NULL CHECK (rest IN ('none', 'dsr', 'holiday_rest')),
  credit50 integer NOT NULL CHECK (credit50 >= 0),
  credit70 integer NOT NULL CHECK (credit70 >= 0),
  credit100 integer NOT NULL CHECK (credit100 >= 0),
  used integer NOT NULL CHECK (used BETWEEN 0 AND 1440),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  actor uuid NOT NULL REFERENCES auth.users(id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (company_id, work_date, employee_id, revision),
  CHECK (credit50::bigint + credit70 + credit100 <= 1440)
);

REVOKE ALL ON fiscal_private.journey_day_revisions FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.journey_days(p_org uuid, p_company uuid, p_start date, p_end date, p_employee uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'employeeId', employee_id, 'date', work_date, 'revision', revision, 'rest', rest,
    'credit50', credit50, 'credit70', credit70, 'credit100', credit100, 'used', used,
    'reason', reason, 'actor', actor, 'recordedAt', to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  ) ORDER BY employee_id, work_date), '[]'::jsonb)
  FROM (
    SELECT DISTINCT ON (work_date, employee_id) *
    FROM fiscal_private.journey_day_revisions
    WHERE organization_id = p_org AND company_id = p_company AND work_date BETWEEN p_start AND p_end
      AND (p_employee IS NULL OR employee_id = p_employee)
    ORDER BY work_date, employee_id, revision DESC
  ) latest
$$;

CREATE FUNCTION public.save_journey_day(p_org uuid, p_company uuid, p_employee uuid, p_date date,
  p_expected integer, p_rest text, p_credit50 integer, p_credit70 integer, p_credit100 integer,
  p_used integer, p_reason text, p_actor uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous fiscal_private.journey_day_revisions%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT FROM public.employees WHERE id=p_employee AND organization_id=p_org
    AND empresa_id=p_company AND (data_admissao IS NULL OR data_admissao <= p_date)
    AND (data_demissao IS NULL OR data_demissao >= p_date) AND (ativo OR data_demissao IS NOT NULL)) THEN
    RAISE EXCEPTION 'Vínculo indisponível na data informada.' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company::text, 714007));
  SELECT * INTO previous FROM fiscal_private.journey_day_revisions
    WHERE company_id=p_company AND employee_id=p_employee AND work_date=p_date ORDER BY revision DESC LIMIT 1;
  IF previous.revision=p_expected+1 AND
    ROW(previous.rest,previous.credit50,previous.credit70,previous.credit100,previous.used,previous.reason,previous.actor)
    IS NOT DISTINCT FROM ROW(p_rest,p_credit50,p_credit70,p_credit100,p_used,trim(p_reason),p_actor) THEN
    RETURN previous.revision;
  END IF;
  IF EXISTS (SELECT FROM public.period_closures WHERE organization_id=p_org AND company_id=p_company
    AND status='closed' AND p_date BETWEEN starts_on AND ends_on) THEN
    RAISE EXCEPTION 'Reabra o período antes de alterar o lançamento.' USING ERRCODE='55000';
  END IF;
  IF p_expected IS DISTINCT FROM coalesce(previous.revision,0) THEN
    RAISE EXCEPTION 'O lançamento foi alterado. Recarregue o cartão.' USING ERRCODE='40001';
  END IF;
  INSERT INTO fiscal_private.journey_day_revisions
    (organization_id,company_id,employee_id,work_date,revision,rest,credit50,credit70,credit100,used,reason,actor)
  VALUES (p_org,p_company,p_employee,p_date,p_expected+1,p_rest,p_credit50,p_credit70,p_credit100,p_used,trim(p_reason),p_actor);
  RETURN p_expected+1;
END $$;

REVOKE ALL ON FUNCTION public.journey_days(uuid,uuid,date,date,uuid),
  public.save_journey_day(uuid,uuid,uuid,date,integer,text,integer,integer,integer,integer,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.journey_days(uuid,uuid,date,date,uuid),
  public.save_journey_day(uuid,uuid,uuid,date,integer,text,integer,integer,integer,integer,text,uuid)
  TO service_role;

-- Protect the establishment and local workday actually covered by each closing.
CREATE FUNCTION fiscal_private.guard_closed_punch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT FROM (VALUES (OLD.organization_id, OLD.empresa_id, OLD.timestamp),
                        (NEW.organization_id, NEW.empresa_id, NEW.timestamp)) mark(org,company,instant)
    JOIN public.period_closures pc ON pc.organization_id=mark.org AND pc.company_id=mark.company AND pc.status='closed'
    JOIN public.organizations o ON o.id=pc.organization_id
    WHERE (((mark.instant AT TIME ZONE coalesce(pc.snapshot #>> '{organization,timezone}',o.timezone,'America/Sao_Paulo'))
      - interval '6 hours')::date) BETWEEN pc.starts_on AND pc.ends_on
  ) THEN
    RAISE EXCEPTION 'Período fechado: reabra-o formalmente antes de alterar a jornada' USING ERRCODE='55000';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
REVOKE ALL ON FUNCTION fiscal_private.guard_closed_punch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_closed_punches ON public.punches;
CREATE TRIGGER trg_guard_closed_punches BEFORE INSERT OR UPDATE OR DELETE ON public.punches
  FOR EACH ROW EXECUTE FUNCTION fiscal_private.guard_closed_punch();

-- Use the same local workday boundaries as closure_punch_evidence, including overnight shifts.
CREATE FUNCTION fiscal_private.set_closure_punch_lock(p_org uuid, p_company uuid, p_start date, p_end date, p_zone text, p_lock boolean)
RETURNS void LANGUAGE sql SET search_path = '' AS $$
  UPDATE public.punches p SET locked = p_lock, locked_at = CASE WHEN p_lock THEN now() END
  FROM public.organizations o
  WHERE o.id=p_org AND p.organization_id=o.id AND p.empresa_id=p_company
    AND p.timestamp >= (p_start + time '06:00') AT TIME ZONE coalesce(p_zone,o.timezone,'America/Sao_Paulo')
    AND p.timestamp < ((p_end+1) + time '06:00') AT TIME ZONE coalesce(p_zone,o.timezone,'America/Sao_Paulo')
    AND (NOT p_lock OR p.status='ATIVO');
$$;
REVOKE ALL ON FUNCTION fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.close_period_secure(
  p_organization_id uuid,
  p_company_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_snapshot jsonb,
  p_snapshot_hash text,
  p_rules_snapshot jsonb,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  closure_record public.period_closures%ROWTYPE;
BEGIN
  IF p_ends_on < p_starts_on THEN
    RAISE EXCEPTION 'Período inválido' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.companies
    WHERE id = p_company_id AND organization_id = p_organization_id AND ativo
  ) THEN
    RAISE EXCEPTION 'Empresa não encontrada' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_company_id::text, 714007));
  IF (CASE WHEN p_snapshot->>'version' = '3' THEN p_snapshot->'journeyDays' ELSE '[]'::jsonb END)
      IS DISTINCT FROM public.journey_days(p_organization_id,p_company_id,p_starts_on,p_ends_on) THEN
    RAISE EXCEPTION 'Os lançamentos de DSR ou banco mudaram. Atualize o cartão e feche novamente.' USING ERRCODE='40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.period_closures
    WHERE organization_id = p_organization_id
      AND company_id = p_company_id
      AND status = 'closed'
      AND daterange(starts_on, ends_on, '[]')
        && daterange(p_starts_on, p_ends_on, '[]')
  ) THEN
    RAISE EXCEPTION 'Já existe fechamento ativo sobreposto'
      USING ERRCODE = '23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.attendance_occurrences ao
    JOIN public.employees e ON e.id = ao.employee_id
    WHERE ao.organization_id = p_organization_id
      AND e.empresa_id = p_company_id
      AND ao.status = 'pending'
      AND daterange(ao.starts_on, ao.ends_on, '[]')
        && daterange(p_starts_on, p_ends_on, '[]')
  ) THEN
    RAISE EXCEPTION 'Existem ocorrências pendentes no período'
      USING ERRCODE = '55000';
  END IF;

  PERFORM fiscal_private.set_closure_punch_lock(p_organization_id, p_company_id, p_starts_on, p_ends_on,
    p_snapshot #>> '{organization,timezone}', true);

  INSERT INTO public.period_closures (
    organization_id, company_id, starts_on, ends_on, status,
    snapshot, snapshot_hash, rules_snapshot, closed_by
  )
  VALUES (
    p_organization_id, p_company_id, p_starts_on, p_ends_on, 'closed',
    p_snapshot, p_snapshot_hash, p_rules_snapshot, p_actor
  )
  RETURNING * INTO closure_record;

  INSERT INTO public.audit_logs (
    organization_id, action, entity_type, entity_id, user_id, details
  )
  VALUES (
    p_organization_id,
    'period.closed',
    'period_closure',
    closure_record.id::text,
    p_actor,
    jsonb_build_object(
      'companyId', p_company_id,
      'startsOn', p_starts_on,
      'endsOn', p_ends_on,
      'snapshotHash', p_snapshot_hash
    )
  );
  RETURN to_jsonb(closure_record);
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_period_secure(
  p_organization_id uuid,
  p_closure_id uuid,
  p_reason text,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  closure_record public.period_closures%ROWTYPE;
BEGIN
  IF length(trim(COALESCE(p_reason, ''))) < 20 THEN
    RAISE EXCEPTION 'Justificativa de reabertura deve ter pelo menos 20 caracteres'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO closure_record
  FROM public.period_closures
  WHERE id = p_closure_id
    AND organization_id = p_organization_id
    AND status = 'closed'
  FOR UPDATE;
  IF closure_record.id IS NULL THEN
    RAISE EXCEPTION 'Fechamento ativo não encontrado' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(closure_record.company_id::text, 714007));
  UPDATE public.period_closures
  SET
    status = 'reopened',
    reopened_by = p_actor,
    reopened_at = now(),
    reopen_reason = trim(p_reason)
  WHERE id = closure_record.id
  RETURNING * INTO closure_record;

  PERFORM fiscal_private.set_closure_punch_lock(p_organization_id, closure_record.company_id,
    closure_record.starts_on, closure_record.ends_on, closure_record.snapshot #>> '{organization,timezone}', false);

  INSERT INTO public.audit_logs (
    organization_id, action, entity_type, entity_id, user_id, details
  )
  VALUES (
    p_organization_id,
    'period.reopened',
    'period_closure',
    closure_record.id::text,
    p_actor,
    jsonb_build_object('reason', trim(p_reason))
  );
  RETURN to_jsonb(closure_record);
END;
$$;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.period_closures FROM PUBLIC, anon, authenticated;

-- Keep every reopened snapshot and allow a new active closing for the same period.
DO $$
DECLARE old_key text;
BEGIN
  FOR old_key IN SELECT conname FROM pg_constraint WHERE conrelid='public.period_closures'::regclass
    AND pg_get_constraintdef(oid)='UNIQUE (organization_id, company_id, starts_on, ends_on)' LOOP
    EXECUTE format('ALTER TABLE public.period_closures DROP CONSTRAINT %I', old_key);
  END LOOP;
END $$;
CREATE UNIQUE INDEX period_closures_active_month ON public.period_closures
  (organization_id,company_id,starts_on,ends_on) WHERE status='closed';
