-- Commercial tenant isolation and authoritative attendance workflow.
-- This migration is intentionally idempotent because some environments were
-- evolved manually before the schema was fully versioned in this repository.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  CREATE TYPE public.organization_role AS ENUM (
    'owner', 'admin', 'manager', 'operator', 'auditor'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'cancelled')),
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.organization_role NOT NULL DEFAULT 'operator',
  ativo boolean NOT NULL DEFAULT true,
  invited_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.platform_administrators (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_administrators ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_platform_administrator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_administrators pa
    WHERE pa.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_organization_member(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_platform_administrator() OR EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    WHERE om.organization_id = p_organization_id
      AND om.user_id = auth.uid()
      AND om.ativo
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_organization(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_platform_administrator() OR EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    WHERE om.organization_id = p_organization_id
      AND om.user_id = auth.uid()
      AND om.ativo
      AND om.role IN ('owner', 'admin', 'manager')
  );
$$;

-- Bootstrap existing single-tenant installations into one organization.
INSERT INTO public.organizations (nome, slug)
SELECT 'Organização Principal', 'organizacao-principal'
WHERE NOT EXISTS (SELECT 1 FROM public.organizations);

DO $$
DECLARE
  table_name text;
  default_organization uuid;
BEGIN
  SELECT id INTO default_organization
  FROM public.organizations
  ORDER BY created_at
  LIMIT 1;

  FOREACH table_name IN ARRAY ARRAY[
    'companies', 'departments', 'funcoes', 'schedules', 'employees',
    'punches', 'holidays', 'escalas_mensais', 'justificativas', 'abonos',
    'timecard_edits', 'assinaturas', 'audit_logs', 'extra_config',
    'employee_leaves', 'employee_documents', 'biometric_consents',
    'export_logs'
  ]
  LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id)',
        table_name
      );
      EXECUTE format(
        'UPDATE public.%I SET organization_id = $1 WHERE organization_id IS NULL',
        table_name
      ) USING default_organization;
      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN organization_id SET NOT NULL',
        table_name
      );
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (organization_id)',
        'idx_' || table_name || '_organization_id',
        table_name
      );
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.punches
  ADD COLUMN IF NOT EXISTS empresa_id uuid REFERENCES public.companies(id),
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS integrity_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'web',
  ADD COLUMN IF NOT EXISTS biometric_proof jsonb;

UPDATE public.punches p
SET empresa_id = e.empresa_id
FROM public.employees e
WHERE p.employee_id = e.id
  AND p.empresa_id IS NULL;
ALTER TABLE public.punches ALTER COLUMN empresa_id SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.company_punch_sequences (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id),
  last_nsr bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.punch_cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  punch_id uuid NOT NULL UNIQUE REFERENCES public.punches(id),
  reason text NOT NULL,
  cancelled_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_punch_sequences ENABLE ROW LEVEL SECURITY;
-- No client policy by design: sequence allocation is server-only.

-- Natural identifiers may repeat in different tenants, never inside one tenant.
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_cpf_key;
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_matricula_key;
ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_cnpj_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_org_cpf
  ON public.employees (organization_id, cpf);
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_org_cnpj
  ON public.companies (organization_id, cnpj);

-- Existing users retain access to legacy data, without ever sharing future tenants.
INSERT INTO public.organization_memberships (organization_id, user_id, role)
SELECT
  (SELECT id FROM public.organizations ORDER BY created_at LIMIT 1),
  p.user_id,
  CASE
    WHEN ur.role::text = 'admin' THEN 'owner'::public.organization_role
    WHEN ur.role::text = 'gestor' THEN 'manager'::public.organization_role
    ELSE 'operator'::public.organization_role
  END
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
ON CONFLICT (organization_id, user_id) DO NOTHING;

DROP POLICY IF EXISTS "Members can read organizations" ON public.organizations;
DROP POLICY IF EXISTS "Managers can update organizations" ON public.organizations;
CREATE POLICY "Members can read organizations"
  ON public.organizations FOR SELECT
  USING (public.is_organization_member(id));
CREATE POLICY "Managers can update organizations"
  ON public.organizations FOR UPDATE
  USING (public.can_manage_organization(id))
  WITH CHECK (public.can_manage_organization(id));

DROP POLICY IF EXISTS "Users can read own memberships" ON public.organization_memberships;
DROP POLICY IF EXISTS "Managers can manage memberships" ON public.organization_memberships;
CREATE POLICY "Users can read own memberships"
  ON public.organization_memberships FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.can_manage_organization(organization_id)
  );
CREATE POLICY "Managers can manage memberships"
  ON public.organization_memberships FOR ALL
  USING (public.can_manage_organization(organization_id))
  WITH CHECK (public.can_manage_organization(organization_id));

DROP POLICY IF EXISTS "Platform admins can read administrators" ON public.platform_administrators;
CREATE POLICY "Platform admins can read administrators"
  ON public.platform_administrators FOR SELECT
  USING (public.is_platform_administrator());

-- Remove all legacy cross-tenant policies and install consistent tenant policies.
DO $$
DECLARE
  table_name text;
  policy_record record;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'companies', 'departments', 'funcoes', 'schedules', 'employees',
    'punches', 'holidays', 'escalas_mensais', 'justificativas', 'abonos',
    'timecard_edits', 'assinaturas', 'audit_logs', 'extra_config',
    'employee_leaves', 'employee_documents', 'biometric_consents',
    'export_logs', 'punch_cancellations'
  ]
  LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
      FOR policy_record IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = table_name
      LOOP
        EXECUTE format(
          'DROP POLICY IF EXISTS %I ON public.%I',
          policy_record.policyname,
          table_name
        );
      END LOOP;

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

      -- Regulated evidence is append-only; other master data may be removed by managers.
      IF table_name NOT IN (
        'punches', 'audit_logs', 'assinaturas', 'biometric_consents', 'export_logs'
      ) THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR DELETE USING (public.can_manage_organization(organization_id))',
          table_name || '_tenant_delete',
          table_name
        );
      END IF;
    END IF;
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS public.schedule_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  schedule_id uuid NOT NULL REFERENCES public.schedules(id),
  valid_from date NOT NULL,
  valid_to date,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  workday_cutoff time NOT NULL DEFAULT '06:00',
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  UNIQUE (schedule_id, valid_from)
);

INSERT INTO public.schedule_versions (
  organization_id, schedule_id, valid_from, timezone, rules
)
SELECT
  s.organization_id,
  s.id,
  COALESCE(s.created_at::date, current_date),
  COALESCE(o.timezone, 'America/Sao_Paulo'),
  to_jsonb(s)
FROM public.schedules s
JOIN public.organizations o ON o.id = s.organization_id
WHERE s.organization_id IS NOT NULL
ON CONFLICT (schedule_id, valid_from) DO NOTHING;

CREATE OR REPLACE FUNCTION public.version_schedule_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  organization_timezone text;
BEGIN
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT timezone INTO organization_timezone
  FROM public.organizations
  WHERE id = NEW.organization_id;

  UPDATE public.schedule_versions
  SET valid_to = current_date - 1
  WHERE schedule_id = NEW.id
    AND valid_to IS NULL
    AND valid_from < current_date;

  INSERT INTO public.schedule_versions (
    organization_id, schedule_id, valid_from, timezone, rules, created_by
  )
  VALUES (
    NEW.organization_id,
    NEW.id,
    current_date,
    COALESCE(organization_timezone, 'America/Sao_Paulo'),
    to_jsonb(NEW),
    auth.uid()
  )
  ON CONFLICT (schedule_id, valid_from) DO UPDATE
  SET
    organization_id = EXCLUDED.organization_id,
    timezone = EXCLUDED.timezone,
    rules = EXCLUDED.rules,
    valid_to = NULL,
    created_by = EXCLUDED.created_by;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_version_schedule_rules ON public.schedules;
CREATE TRIGGER trg_version_schedule_rules
  AFTER INSERT OR UPDATE ON public.schedules
  FOR EACH ROW EXECUTE FUNCTION public.version_schedule_rules();

CREATE TABLE IF NOT EXISTS public.attendance_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  occurrence_type text NOT NULL CHECK (
    occurrence_type IN (
      'justification', 'absence_credit', 'leave', 'vacation',
      'manual_adjustment', 'punch_correction'
    )
  ),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  minutes_credit integer NOT NULL DEFAULT 0 CHECK (minutes_credit >= 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'cancelled')
  ),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_by uuid REFERENCES auth.users(id),
  decided_by uuid REFERENCES auth.users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);

-- Consolidate legacy modules without deleting their historical records.
INSERT INTO public.attendance_occurrences (
  organization_id, employee_id, occurrence_type, starts_on, ends_on,
  minutes_credit, reason, status, evidence, created_at
)
SELECT
  j.organization_id,
  j.funcionario_id,
  'justification',
  j.data_inicio,
  j.data_fim,
  0,
  concat_ws(' — ', j.motivo, j.observacao),
  CASE j.status
    WHEN 'APROVADO' THEN 'approved'
    WHEN 'REJEITADO' THEN 'rejected'
    ELSE 'pending'
  END,
  jsonb_build_object('legacyTable', 'justificativas', 'legacyId', j.id),
  j.created_at
FROM public.justificativas j
WHERE NOT EXISTS (
  SELECT 1 FROM public.attendance_occurrences ao
  WHERE ao.evidence @> jsonb_build_object(
    'legacyTable', 'justificativas', 'legacyId', j.id
  )
);

INSERT INTO public.attendance_occurrences (
  organization_id, employee_id, occurrence_type, starts_on, ends_on,
  minutes_credit, reason, status, evidence, created_at
)
SELECT
  a.organization_id,
  a.funcionario_id,
  'absence_credit',
  a.data,
  a.data,
  GREATEST(
    0,
    COALESCE(NULLIF(split_part(a.horas, ':', 1), '')::integer, 0) * 60
    + COALESCE(NULLIF(split_part(a.horas, ':', 2), '')::integer, 0)
  ),
  COALESCE(a.motivo, a.tipo),
  'approved',
  jsonb_build_object('legacyTable', 'abonos', 'legacyId', a.id),
  a.created_at
FROM public.abonos a
WHERE NOT EXISTS (
  SELECT 1 FROM public.attendance_occurrences ao
  WHERE ao.evidence @> jsonb_build_object(
    'legacyTable', 'abonos', 'legacyId', a.id
  )
);

INSERT INTO public.attendance_occurrences (
  organization_id, employee_id, occurrence_type, starts_on, ends_on,
  minutes_credit, reason, status, evidence, created_at
)
SELECT
  el.organization_id,
  el.employee_id,
  CASE WHEN lower(el.tipo) LIKE '%férias%' OR lower(el.tipo) LIKE '%ferias%'
    THEN 'vacation'
    ELSE 'leave'
  END,
  el.data_inicio,
  COALESCE(el.data_fim, el.data_inicio),
  0,
  concat_ws(' — ', el.tipo, el.motivo),
  'approved',
  jsonb_build_object('legacyTable', 'employee_leaves', 'legacyId', el.id),
  el.created_at
FROM public.employee_leaves el
WHERE NOT EXISTS (
  SELECT 1 FROM public.attendance_occurrences ao
  WHERE ao.evidence @> jsonb_build_object(
    'legacyTable', 'employee_leaves', 'legacyId', el.id
  )
);

CREATE TABLE IF NOT EXISTS public.period_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid REFERENCES public.companies(id),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'closed' CHECK (status IN ('closed', 'reopened')),
  snapshot jsonb NOT NULL,
  snapshot_hash text NOT NULL,
  rules_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  closed_by uuid NOT NULL REFERENCES auth.users(id),
  closed_at timestamptz NOT NULL DEFAULT now(),
  reopened_by uuid REFERENCES auth.users(id),
  reopened_at timestamptz,
  reopen_reason text,
  CHECK (ends_on >= starts_on),
  UNIQUE (organization_id, company_id, starts_on, ends_on)
);

CREATE TABLE IF NOT EXISTS public.kiosk_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  company_id uuid REFERENCES public.companies(id),
  name text NOT NULL,
  public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  secret_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'blocked', 'revoked')),
  allowed_origins text[] NOT NULL DEFAULT '{}',
  last_seen_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.biometric_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  provider text NOT NULL,
  provider_subject_id text NOT NULL,
  template_version text NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked', 'pending_deletion')),
  consent_id uuid REFERENCES public.biometric_consents(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (organization_id, employee_id, provider, template_version)
);

CREATE TABLE IF NOT EXISTS public.biometric_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  device_id uuid REFERENCES public.kiosk_devices(id),
  provider text NOT NULL,
  provider_session_id text NOT NULL UNIQUE,
  purpose text NOT NULL DEFAULT 'punch',
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'passed', 'failed', 'expired', 'consumed')),
  confidence numeric(6,5),
  liveness_score numeric(6,5),
  proof_hash text,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.punch_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  punch_id uuid NOT NULL UNIQUE REFERENCES public.punches(id),
  receipt_number text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  server_signature text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp', 'webhook', 'in_app')),
  recipient text NOT NULL,
  template text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.employee_portal_credentials (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  password_hash text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  must_change_password boolean NOT NULL DEFAULT true,
  password_updated_at timestamptz NOT NULL DEFAULT now(),
  password_updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_subscriptions (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id),
  plan text NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial', 'pro', 'enterprise')),
  status text NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'past_due', 'suspended', 'cancelled')),
  employee_limit integer NOT NULL DEFAULT 50 CHECK (employee_limit > 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  trial_ends_at timestamptz,
  current_period_ends_at timestamptz,
  billing_customer_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.organization_subscriptions (
  organization_id, plan, status, employee_limit, trial_ends_at
)
SELECT id, 'trial', 'trialing', 50, now() + interval '14 days'
FROM public.organizations
ON CONFLICT (organization_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.employee_portal_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  ip text,
  user_agent text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.portal_login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id),
  identifier_hash text NOT NULL,
  source_ip text,
  succeeded boolean NOT NULL DEFAULT false,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.assinaturas
  ADD COLUMN IF NOT EXISTS period_closure_id uuid REFERENCES public.period_closures(id),
  ADD COLUMN IF NOT EXISTS signed_payload jsonb,
  ADD COLUMN IF NOT EXISTS auth_method text;

CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  employee_id uuid REFERENCES public.employees(id),
  request_type text NOT NULL CHECK (
    request_type IN ('access', 'correction', 'portability', 'deletion', 'revoke_consent')
  ),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_review', 'completed', 'rejected')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  due_at timestamptz,
  completed_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.record_punch_secure(
  p_organization_id uuid,
  p_employee_id uuid,
  p_timestamp timestamptz,
  p_type text,
  p_source text,
  p_device_id text,
  p_lat double precision,
  p_lng double precision,
  p_idempotency_key text,
  p_biometric_proof jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  employee_record record;
  existing_record public.punches%ROWTYPE;
  previous_hash text;
  next_nsr bigint;
  new_hash text;
  new_record public.punches%ROWTYPE;
BEGIN
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 16 THEN
    RAISE EXCEPTION 'Chave de idempotência inválida' USING ERRCODE = '22023';
  END IF;
  IF p_type NOT IN ('ENTRADA', 'SAIDA', 'INICIO_INTERVALO', 'FIM_INTERVALO') THEN
    RAISE EXCEPTION 'Tipo de batida inválido' USING ERRCODE = '22023';
  END IF;

  SELECT id, empresa_id, organization_id, ativo
  INTO employee_record
  FROM public.employees
  WHERE id = p_employee_id
    AND organization_id = p_organization_id;

  IF employee_record.id IS NULL OR NOT employee_record.ativo THEN
    RAISE EXCEPTION 'Funcionário não encontrado ou inativo' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO existing_record
  FROM public.punches
  WHERE organization_id = p_organization_id
    AND idempotency_key = p_idempotency_key;
  IF existing_record.id IS NOT NULL THEN
    RETURN to_jsonb(existing_record);
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(employee_record.empresa_id::text, 671)
  );

  INSERT INTO public.company_punch_sequences (company_id, last_nsr)
  VALUES (employee_record.empresa_id, 1)
  ON CONFLICT (company_id)
  DO UPDATE SET
    last_nsr = public.company_punch_sequences.last_nsr + 1,
    updated_at = now()
  RETURNING last_nsr INTO next_nsr;

  SELECT hash INTO previous_hash
  FROM public.punches
  WHERE organization_id = p_organization_id
    AND empresa_id = employee_record.empresa_id
  ORDER BY nsr DESC
  LIMIT 1;

  new_hash := encode(
    digest(
      concat_ws(
        '|',
        p_organization_id::text,
        employee_record.empresa_id::text,
        p_employee_id::text,
        p_timestamp::text,
        p_type,
        next_nsr::text,
        COALESCE(previous_hash, ''),
        p_idempotency_key
      ),
      'sha256'
    ),
    'hex'
  );

  INSERT INTO public.punches (
    organization_id, empresa_id, employee_id, "timestamp", type,
    source, device_id, lat, lng, idempotency_key, biometric_proof,
    nsr, hash, hash_anterior, received_at, synced, status
  )
  VALUES (
    p_organization_id, employee_record.empresa_id, p_employee_id, p_timestamp, p_type,
    p_source, p_device_id, p_lat, p_lng, p_idempotency_key, p_biometric_proof,
    next_nsr, new_hash, previous_hash, now(), true, 'ATIVO'
  )
  RETURNING * INTO new_record;

  RETURN to_jsonb(new_record);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_punch_secure(
  p_organization_id uuid,
  p_punch_id uuid,
  p_reason text,
  p_cancelled_by uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  punch_record public.punches%ROWTYPE;
BEGIN
  IF length(trim(COALESCE(p_reason, ''))) < 10 THEN
    RAISE EXCEPTION 'Informe uma justificativa com pelo menos 10 caracteres'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO punch_record
  FROM public.punches
  WHERE id = p_punch_id
    AND organization_id = p_organization_id
  FOR UPDATE;
  IF punch_record.id IS NULL THEN
    RAISE EXCEPTION 'Batida não encontrada' USING ERRCODE = '22023';
  END IF;
  IF punch_record.status = 'CANCELADO' THEN
    RETURN to_jsonb(punch_record);
  END IF;

  INSERT INTO public.punch_cancellations (
    organization_id, punch_id, reason, cancelled_by
  )
  VALUES (p_organization_id, p_punch_id, trim(p_reason), p_cancelled_by);

  UPDATE public.punches
  SET
    status = 'CANCELADO',
    cancelado_por = p_cancelled_by,
    cancelado_em = now(),
    motivo_cancelamento = trim(p_reason)
  WHERE id = p_punch_id
  RETURNING * INTO punch_record;

  RETURN to_jsonb(punch_record);
END;
$$;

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
SET search_path = public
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

  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      concat_ws('|', p_organization_id, p_company_id, p_starts_on, p_ends_on),
      671
    )
  );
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

  UPDATE public.punches
  SET locked = true, locked_at = now()
  WHERE organization_id = p_organization_id
    AND empresa_id = p_company_id
    AND "timestamp" >= p_starts_on::timestamptz
    AND "timestamp" < (p_ends_on + 2)::timestamptz
    AND status = 'ATIVO';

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
SET search_path = public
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

  UPDATE public.period_closures
  SET
    status = 'reopened',
    reopened_by = p_actor,
    reopened_at = now(),
    reopen_reason = trim(p_reason)
  WHERE id = closure_record.id
  RETURNING * INTO closure_record;

  UPDATE public.punches
  SET locked = false, locked_at = NULL
  WHERE organization_id = p_organization_id
    AND empresa_id = closure_record.company_id
    AND "timestamp" >= closure_record.starts_on::timestamptz
    AND "timestamp" < (closure_record.ends_on + 2)::timestamptz;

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

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'schedule_versions', 'attendance_occurrences', 'period_closures',
    'kiosk_devices', 'biometric_templates', 'biometric_sessions',
    'punch_receipts', 'notification_outbox', 'privacy_requests'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON public.%I (organization_id)',
      'idx_' || table_name || '_organization_id',
      table_name
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      table_name || '_tenant_select',
      table_name
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      table_name || '_tenant_manage',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_organization_member(organization_id))',
      table_name || '_tenant_select',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING (public.can_manage_organization(organization_id)) WITH CHECK (public.can_manage_organization(organization_id))',
      table_name || '_tenant_manage',
      table_name
    );
  END LOOP;
END $$;

ALTER TABLE public.employee_portal_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_portal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_subscriptions ENABLE ROW LEVEL SECURITY;
-- Portal authentication tables have no browser policies; Edge Functions use service_role.
DROP POLICY IF EXISTS "Members read subscription" ON public.organization_subscriptions;
DROP POLICY IF EXISTS "Admins manage subscription" ON public.organization_subscriptions;
CREATE POLICY "Members read subscription"
  ON public.organization_subscriptions FOR SELECT
  USING (public.is_organization_member(organization_id));
CREATE POLICY "Admins manage subscription"
  ON public.organization_subscriptions FOR ALL
  USING (
    public.is_platform_administrator()
    OR EXISTS (
      SELECT 1 FROM public.organization_memberships om
      WHERE om.organization_id = organization_subscriptions.organization_id
        AND om.user_id = auth.uid()
        AND om.ativo
        AND om.role IN ('owner', 'admin')
    )
  )
  WITH CHECK (
    public.is_platform_administrator()
    OR EXISTS (
      SELECT 1 FROM public.organization_memberships om
      WHERE om.organization_id = organization_subscriptions.organization_id
        AND om.user_id = auth.uid()
        AND om.ativo
        AND om.role IN ('owner', 'admin')
    )
  );

CREATE OR REPLACE FUNCTION public.mirror_employee_leave_occurrence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  occurrence_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT id INTO occurrence_id
    FROM public.attendance_occurrences
    WHERE evidence @> jsonb_build_object(
      'legacyTable', 'employee_leaves', 'legacyId', OLD.id
    )
    LIMIT 1;
    IF occurrence_id IS NOT NULL THEN
      UPDATE public.attendance_occurrences
      SET
        status = 'cancelled',
        updated_at = now(),
        evidence = evidence || jsonb_build_object(
          'legacyDeletedAt', now(),
          'legacyDeletePreserved', true
        )
      WHERE id = occurrence_id;
    END IF;
    RETURN OLD;
  END IF;

  SELECT id INTO occurrence_id
  FROM public.attendance_occurrences
  WHERE evidence @> jsonb_build_object(
    'legacyTable', 'employee_leaves', 'legacyId', NEW.id
  )
  LIMIT 1;

  IF occurrence_id IS NULL THEN
    INSERT INTO public.attendance_occurrences (
      organization_id, employee_id, occurrence_type, starts_on, ends_on,
      reason, status, evidence
    )
    VALUES (
      NEW.organization_id,
      NEW.employee_id,
      CASE
        WHEN lower(NEW.tipo) LIKE '%férias%' OR lower(NEW.tipo) LIKE '%ferias%'
          THEN 'vacation'
        ELSE 'leave'
      END,
      NEW.data_inicio,
      COALESCE(NEW.data_fim, NEW.data_inicio),
      concat_ws(' — ', NEW.tipo, NEW.motivo),
      'approved',
      jsonb_build_object(
        'legacyTable', 'employee_leaves',
        'legacyId', NEW.id,
        'crm', NEW.crm,
        'documentNumber', NEW.documento_numero
      )
    );
  ELSE
    UPDATE public.attendance_occurrences
    SET
      starts_on = NEW.data_inicio,
      ends_on = COALESCE(NEW.data_fim, NEW.data_inicio),
      occurrence_type = CASE
        WHEN lower(NEW.tipo) LIKE '%férias%' OR lower(NEW.tipo) LIKE '%ferias%'
          THEN 'vacation'
        ELSE 'leave'
      END,
      reason = concat_ws(' — ', NEW.tipo, NEW.motivo),
      updated_at = now()
    WHERE id = occurrence_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mirror_employee_leave_occurrence ON public.employee_leaves;
CREATE TRIGGER trg_mirror_employee_leave_occurrence
  AFTER INSERT OR UPDATE OR DELETE ON public.employee_leaves
  FOR EACH ROW EXECUTE FUNCTION public.mirror_employee_leave_occurrence();

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_org_matricula
  ON public.employees (organization_id, matricula);
CREATE UNIQUE INDEX IF NOT EXISTS idx_punches_org_idempotency
  ON public.punches (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_occurrences_employee_dates
  ON public.attendance_occurrences (organization_id, employee_id, starts_on, ends_on);
CREATE INDEX IF NOT EXISTS idx_closures_dates
  ON public.period_closures (organization_id, starts_on, ends_on)
  WHERE status = 'closed';
CREATE INDEX IF NOT EXISTS idx_biometric_sessions_expiry
  ON public.biometric_sessions (expires_at)
  WHERE status IN ('created', 'passed');

CREATE OR REPLACE FUNCTION public.guard_closed_attendance_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected_organization uuid;
  affected_date date;
BEGIN
  affected_organization := COALESCE(NEW.organization_id, OLD.organization_id);

  IF TG_TABLE_NAME = 'punches' THEN
    affected_date := (COALESCE(NEW.timestamp, OLD.timestamp))::timestamptz::date;
  ELSIF TG_TABLE_NAME = 'attendance_occurrences' THEN
    affected_date := COALESCE(NEW.starts_on, OLD.starts_on);
  ELSE
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.period_closures pc
    WHERE pc.organization_id = affected_organization
      AND pc.status = 'closed'
      AND affected_date BETWEEN pc.starts_on AND pc.ends_on
  ) THEN
    RAISE EXCEPTION 'Período fechado: reabra-o formalmente antes de alterar a jornada'
      USING ERRCODE = '55000';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_closed_punches ON public.punches;
CREATE TRIGGER trg_guard_closed_punches
  BEFORE INSERT OR UPDATE OR DELETE ON public.punches
  FOR EACH ROW EXECUTE FUNCTION public.guard_closed_attendance_period();

DROP TRIGGER IF EXISTS trg_guard_closed_occurrences ON public.attendance_occurrences;
CREATE TRIGGER trg_guard_closed_occurrences
  BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.guard_closed_attendance_period();

CREATE OR REPLACE FUNCTION public.prevent_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Evidência imutável: operação não permitida'
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_punch_receipts ON public.punch_receipts;
CREATE TRIGGER trg_immutable_punch_receipts
  BEFORE UPDATE OR DELETE ON public.punch_receipts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_evidence_mutation();

DROP TRIGGER IF EXISTS trg_immutable_biometric_sessions ON public.biometric_sessions;
CREATE TRIGGER trg_immutable_biometric_sessions
  BEFORE DELETE ON public.biometric_sessions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_evidence_mutation();

DROP TRIGGER IF EXISTS trg_immutable_timecard_signatures ON public.assinaturas;
CREATE TRIGGER trg_immutable_timecard_signatures
  BEFORE UPDATE OR DELETE ON public.assinaturas
  FOR EACH ROW EXECUTE FUNCTION public.prevent_evidence_mutation();

CREATE OR REPLACE FUNCTION public.record_audit_event(
  p_organization_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  audit_id uuid;
BEGIN
  IF NOT public.is_organization_member(p_organization_id) THEN
    RAISE EXCEPTION 'Acesso negado à organização' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_logs (
    organization_id, action, entity_type, entity_id, details, user_id
  )
  VALUES (
    p_organization_id, p_action, p_entity_type, p_entity_id, p_details, auth.uid()
  )
  RETURNING id INTO audit_id;

  RETURN audit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.is_platform_administrator() FROM public;
REVOKE ALL ON FUNCTION public.is_organization_member(uuid) FROM public;
REVOKE ALL ON FUNCTION public.can_manage_organization(uuid) FROM public;
REVOKE ALL ON FUNCTION public.record_audit_event(uuid, text, text, text, jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.is_platform_administrator() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_organization_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_organization(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_audit_event(uuid, text, text, text, jsonb)
  TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_punch_secure(
  uuid, uuid, timestamptz, text, text, text, double precision,
  double precision, text, jsonb
) FROM public;
REVOKE ALL ON FUNCTION public.cancel_punch_secure(uuid, uuid, text, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.record_punch_secure(
  uuid, uuid, timestamptz, text, text, text, double precision,
  double precision, text, jsonb
) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_punch_secure(uuid, uuid, text, uuid)
  TO service_role;
REVOKE ALL ON FUNCTION public.close_period_secure(
  uuid, uuid, date, date, jsonb, text, jsonb, uuid
) FROM public;
REVOKE ALL ON FUNCTION public.reopen_period_secure(uuid, uuid, text, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.close_period_secure(
  uuid, uuid, date, date, jsonb, text, jsonb, uuid
) TO service_role;
GRANT EXECUTE ON FUNCTION public.reopen_period_secure(uuid, uuid, text, uuid)
  TO service_role;

-- Private employee documents are partitioned by organization in the first
-- storage path segment: <organization_id>/<employee_id>/<random-file>.
UPDATE storage.buckets
SET public = false
WHERE id = 'employee-documents';

CREATE OR REPLACE FUNCTION public.safe_uuid(value text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN value::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN RETURN NULL;
END;
$$;

DROP POLICY IF EXISTS "Auth users can upload employee documents" ON storage.objects;
DROP POLICY IF EXISTS "Auth users can read employee documents" ON storage.objects;
DROP POLICY IF EXISTS "Auth users can delete employee documents" ON storage.objects;
DROP POLICY IF EXISTS employee_documents_tenant_select ON storage.objects;
DROP POLICY IF EXISTS employee_documents_tenant_insert ON storage.objects;
DROP POLICY IF EXISTS employee_documents_tenant_update ON storage.objects;
DROP POLICY IF EXISTS employee_documents_tenant_delete ON storage.objects;

CREATE POLICY employee_documents_tenant_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.is_organization_member(public.safe_uuid((storage.foldername(name))[1]))
  );
CREATE POLICY employee_documents_tenant_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  );
CREATE POLICY employee_documents_tenant_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  )
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  );
CREATE POLICY employee_documents_tenant_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  );
