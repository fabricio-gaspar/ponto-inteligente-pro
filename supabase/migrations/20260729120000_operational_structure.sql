-- Operational dimensions used by payroll, costing and authorized work sites.

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_organization_id_id
  ON public.employees (organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_organization_id_id
  ON public.companies (organization_id, id);

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  code text NOT NULL,
  name text NOT NULL,
  document text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS public.cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, code),
  FOREIGN KEY (organization_id, company_id)
    REFERENCES public.companies(organization_id, id)
);

CREATE TABLE IF NOT EXISTS public.work_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid,
  name text NOT NULL,
  address text,
  latitude numeric(10,7),
  longitude numeric(10,7),
  radius_meters integer NOT NULL DEFAULT 100 CHECK (radius_meters BETWEEN 10 AND 50000),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, company_id)
    REFERENCES public.companies(organization_id, id)
);

CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid,
  customer_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  starts_on date,
  ends_on date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, code),
  FOREIGN KEY (organization_id, customer_id)
    REFERENCES public.customers(organization_id, id),
  FOREIGN KEY (organization_id, company_id)
    REFERENCES public.companies(organization_id, id),
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.employee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL,
  cost_center_id uuid,
  project_id uuid,
  work_site_id uuid,
  valid_from date NOT NULL,
  valid_to date,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, employee_id, valid_from),
  FOREIGN KEY (organization_id, employee_id)
    REFERENCES public.employees(organization_id, id),
  FOREIGN KEY (organization_id, cost_center_id)
    REFERENCES public.cost_centers(organization_id, id),
  FOREIGN KEY (organization_id, project_id)
    REFERENCES public.projects(organization_id, id),
  FOREIGN KEY (organization_id, work_site_id)
    REFERENCES public.work_sites(organization_id, id),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'customers', 'cost_centers', 'work_sites', 'projects',
    'employee_assignments'
  ]
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_organization_member(organization_id))',
      table_name || '_tenant_select',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.can_manage_organization(organization_id))',
      table_name || '_tenant_insert',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.can_manage_organization(organization_id)) WITH CHECK (public.can_manage_organization(organization_id))',
      table_name || '_tenant_update',
      table_name
    );
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_assignments_employee_dates
  ON public.employee_assignments (organization_id, employee_id, valid_from, valid_to);
CREATE INDEX IF NOT EXISTS idx_projects_customer
  ON public.projects (organization_id, customer_id);

CREATE OR REPLACE FUNCTION public.prevent_assignment_overlap()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.employee_assignments assignment
    WHERE assignment.organization_id = NEW.organization_id
      AND assignment.employee_id = NEW.employee_id
      AND assignment.id <> NEW.id
      AND daterange(
        assignment.valid_from,
        COALESCE(assignment.valid_to, 'infinity'::date),
        '[]'
      ) && daterange(
        NEW.valid_from,
        COALESCE(NEW.valid_to, 'infinity'::date),
        '[]'
      )
  ) THEN
    RAISE EXCEPTION 'Já existe uma alocação vigente neste período'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_assignment_overlap
  ON public.employee_assignments;
CREATE TRIGGER trg_prevent_assignment_overlap
  BEFORE INSERT OR UPDATE ON public.employee_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_assignment_overlap();
