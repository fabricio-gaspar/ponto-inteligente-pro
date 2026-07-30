-- Effective-dated employee schedules and auditable one-day exceptions.
-- employee.horario_id remains a compatibility fallback for legacy records.

CREATE UNIQUE INDEX IF NOT EXISTS idx_schedules_organization_id_id
  ON public.schedules (organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_organization_id_id
  ON public.employees (organization_id, id);

CREATE TABLE IF NOT EXISTS public.employee_schedule_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  reason text NOT NULL CHECK (length(trim(reason)) >= 3),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'cancelled')),
  cancelled_at timestamptz,
  cancellation_reason text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, employee_id)
    REFERENCES public.employees(organization_id, id),
  FOREIGN KEY (organization_id, schedule_id)
    REFERENCES public.schedules(organization_id, id),
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CHECK (
    (status = 'active' AND cancelled_at IS NULL)
    OR
    (status = 'cancelled' AND cancelled_at IS NOT NULL
      AND length(trim(cancellation_reason)) >= 10)
  )
);

CREATE TABLE IF NOT EXISTS public.employee_schedule_day_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL,
  work_date date NOT NULL,
  schedule_id uuid,
  is_day_off boolean NOT NULL DEFAULT false,
  reason text NOT NULL CHECK (length(trim(reason)) >= 3),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'cancelled')),
  cancelled_at timestamptz,
  cancellation_reason text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, employee_id, work_date),
  FOREIGN KEY (organization_id, employee_id)
    REFERENCES public.employees(organization_id, id),
  FOREIGN KEY (organization_id, schedule_id)
    REFERENCES public.schedules(organization_id, id),
  CHECK (schedule_id IS NOT NULL OR is_day_off),
  CHECK (NOT is_day_off OR schedule_id IS NULL),
  CHECK (
    (status = 'active' AND cancelled_at IS NULL)
    OR
    (status = 'cancelled' AND cancelled_at IS NOT NULL
      AND length(trim(cancellation_reason)) >= 10)
  )
);

ALTER TABLE public.employee_schedule_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_schedule_day_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY employee_schedule_assignments_tenant_select
  ON public.employee_schedule_assignments FOR SELECT
  USING (public.is_organization_member(organization_id));
CREATE POLICY employee_schedule_assignments_tenant_insert
  ON public.employee_schedule_assignments FOR INSERT
  WITH CHECK (public.can_manage_organization(organization_id));
CREATE POLICY employee_schedule_assignments_tenant_update
  ON public.employee_schedule_assignments FOR UPDATE
  USING (public.can_manage_organization(organization_id))
  WITH CHECK (public.can_manage_organization(organization_id));

CREATE POLICY employee_schedule_day_overrides_tenant_select
  ON public.employee_schedule_day_overrides FOR SELECT
  USING (public.is_organization_member(organization_id));
CREATE POLICY employee_schedule_day_overrides_tenant_insert
  ON public.employee_schedule_day_overrides FOR INSERT
  WITH CHECK (public.can_manage_organization(organization_id));
CREATE POLICY employee_schedule_day_overrides_tenant_update
  ON public.employee_schedule_day_overrides FOR UPDATE
  USING (public.can_manage_organization(organization_id))
  WITH CHECK (public.can_manage_organization(organization_id));

CREATE INDEX IF NOT EXISTS idx_employee_schedule_assignment_dates
  ON public.employee_schedule_assignments
  (organization_id, employee_id, valid_from, valid_to)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_employee_schedule_override_dates
  ON public.employee_schedule_day_overrides
  (organization_id, employee_id, work_date)
  WHERE status = 'active';

CREATE OR REPLACE FUNCTION public.prevent_employee_schedule_overlap()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.employee_schedule_assignments assignment
    WHERE assignment.organization_id = NEW.organization_id
      AND assignment.employee_id = NEW.employee_id
      AND assignment.status = 'active'
      AND assignment.id <> NEW.id
      AND daterange(
        assignment.valid_from,
        COALESCE(assignment.valid_to + 1, 'infinity'::date),
        '[)'
      ) && daterange(
        NEW.valid_from,
        COALESCE(NEW.valid_to + 1, 'infinity'::date),
        '[)'
      )
  ) THEN
    RAISE EXCEPTION 'Já existe um horário vigente para o funcionário neste período'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prevent_employee_schedule_overlap
  BEFORE INSERT OR UPDATE ON public.employee_schedule_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_employee_schedule_overlap();

CREATE OR REPLACE FUNCTION public.assign_employee_schedule(
  p_organization_id uuid,
  p_employee_id uuid,
  p_schedule_id uuid,
  p_valid_from date,
  p_valid_to date,
  p_reason text
)
RETURNS public.employee_schedule_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_assignment public.employee_schedule_assignments%ROWTYPE;
  original_valid_to date;
  inserted_assignment public.employee_schedule_assignments%ROWTYPE;
BEGIN
  IF NOT public.can_manage_organization(p_organization_id) THEN
    RAISE EXCEPTION 'Acesso negado à organização' USING ERRCODE = '42501';
  END IF;
  IF p_valid_to IS NOT NULL AND p_valid_to < p_valid_from THEN
    RAISE EXCEPTION 'A data final não pode ser anterior à data inicial'
      USING ERRCODE = '22007';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo da alteração de horário'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.employees
    WHERE id = p_employee_id AND organization_id = p_organization_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.schedules
    WHERE id = p_schedule_id AND organization_id = p_organization_id
  ) THEN
    RAISE EXCEPTION 'Funcionário ou horário não pertence à organização'
      USING ERRCODE = '23503';
  END IF;

  -- Serialize schedule changes for this employee and preserve unaffected history.
  PERFORM 1
  FROM public.employee_schedule_assignments
  WHERE organization_id = p_organization_id
    AND employee_id = p_employee_id
    AND status = 'active'
  FOR UPDATE;

  FOR current_assignment IN
    SELECT *
    FROM public.employee_schedule_assignments
    WHERE organization_id = p_organization_id
      AND employee_id = p_employee_id
      AND status = 'active'
      AND daterange(
        valid_from,
        COALESCE(valid_to + 1, 'infinity'::date),
        '[)'
      ) && daterange(
        p_valid_from,
        COALESCE(p_valid_to + 1, 'infinity'::date),
        '[)'
      )
    ORDER BY valid_from
  LOOP
    original_valid_to := current_assignment.valid_to;

    IF current_assignment.valid_from < p_valid_from
      AND p_valid_to IS NOT NULL
      AND (current_assignment.valid_to IS NULL
        OR current_assignment.valid_to > p_valid_to)
    THEN
      UPDATE public.employee_schedule_assignments
      SET valid_to = p_valid_from - 1, updated_at = now()
      WHERE id = current_assignment.id;

      INSERT INTO public.employee_schedule_assignments (
        organization_id, employee_id, schedule_id, valid_from, valid_to,
        reason, created_by
      )
      VALUES (
        p_organization_id, p_employee_id, current_assignment.schedule_id,
        p_valid_to + 1, original_valid_to,
        'Continuidade após alteração: ' || current_assignment.reason,
        auth.uid()
      );
    ELSIF current_assignment.valid_from < p_valid_from THEN
      UPDATE public.employee_schedule_assignments
      SET valid_to = p_valid_from - 1, updated_at = now()
      WHERE id = current_assignment.id;
    ELSIF p_valid_to IS NOT NULL
      AND (current_assignment.valid_to IS NULL
        OR current_assignment.valid_to > p_valid_to)
    THEN
      UPDATE public.employee_schedule_assignments
      SET valid_from = p_valid_to + 1, updated_at = now()
      WHERE id = current_assignment.id;
    ELSE
      UPDATE public.employee_schedule_assignments
      SET
        status = 'cancelled',
        cancelled_at = now(),
        cancellation_reason = 'Substituído por uma nova vigência planejada',
        updated_at = now()
      WHERE id = current_assignment.id;
    END IF;
  END LOOP;

  INSERT INTO public.employee_schedule_assignments (
    organization_id, employee_id, schedule_id, valid_from, valid_to,
    reason, created_by
  )
  VALUES (
    p_organization_id, p_employee_id, p_schedule_id, p_valid_from, p_valid_to,
    trim(p_reason), auth.uid()
  )
  RETURNING * INTO inserted_assignment;

  RETURN inserted_assignment;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_employee_schedule_closed_period()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  employee_company_id uuid;
  affected_start date;
  affected_end date;
BEGIN
  SELECT empresa_id INTO employee_company_id
  FROM public.employees
  WHERE id = NEW.employee_id
    AND organization_id = NEW.organization_id;

  IF TG_TABLE_NAME = 'employee_schedule_day_overrides' THEN
    affected_start := NEW.work_date;
    affected_end := NEW.work_date;
  ELSE
    affected_start := NEW.valid_from;
    affected_end := COALESCE(NEW.valid_to, 'infinity'::date);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.period_closures closure
    WHERE closure.organization_id = NEW.organization_id
      AND closure.company_id = employee_company_id
      AND closure.status = 'closed'
      AND daterange(closure.starts_on, closure.ends_on + 1, '[)')
        && daterange(affected_start, affected_end, '[]')
  ) THEN
    RAISE EXCEPTION 'O horário não pode ser alterado em período fechado'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_employee_schedule_assignment_closed_period
  BEFORE INSERT OR UPDATE ON public.employee_schedule_assignments
  FOR EACH ROW EXECUTE FUNCTION public.protect_employee_schedule_closed_period();
CREATE TRIGGER trg_employee_schedule_override_closed_period
  BEFORE INSERT OR UPDATE ON public.employee_schedule_day_overrides
  FOR EACH ROW EXECUTE FUNCTION public.protect_employee_schedule_closed_period();

-- Preserve the current legacy relationship as the first effective assignment.
INSERT INTO public.employee_schedule_assignments (
  organization_id,
  employee_id,
  schedule_id,
  valid_from,
  reason
)
SELECT
  employee.organization_id,
  employee.id,
  employee.horario_id,
  COALESCE(employee.data_admissao, employee.created_at::date, current_date),
  'Migração do horário inicial do cadastro'
FROM public.employees employee
JOIN public.schedules schedule
  ON schedule.id = employee.horario_id
 AND schedule.organization_id = employee.organization_id
WHERE employee.horario_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.employee_schedule_assignments assignment
    WHERE assignment.organization_id = employee.organization_id
      AND assignment.employee_id = employee.id
      AND assignment.status = 'active'
  );

REVOKE ALL ON FUNCTION public.assign_employee_schedule(
  uuid, uuid, uuid, date, date, text
) FROM public;
GRANT EXECUTE ON FUNCTION public.assign_employee_schedule(
  uuid, uuid, uuid, date, date, text
) TO authenticated, service_role;
