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

ALTER TABLE public.assinaturas
  ADD COLUMN IF NOT EXISTS period_closure_id uuid REFERENCES public.period_closures(id),
  ADD COLUMN IF NOT EXISTS signed_payload jsonb,
  ADD COLUMN IF NOT EXISTS auth_method text;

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
  tname text;
BEGIN
  FOREACH tname IN ARRAY ARRAY[
    'schedule_versions', 'attendance_occurrences', 'period_closures',
    'kiosk_devices', 'biometric_templates', 'biometric_sessions',
    'punch_receipts', 'notification_outbox', 'privacy_requests'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tname);
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tname
    );
    EXECUTE format('GRANT ALL ON public.%I TO service_role', tname);
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON public.%I (organization_id)',
      'idx_' || tname || '_organization_id',
      tname
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tname || '_tenant_select', tname);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tname || '_tenant_manage', tname);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_organization_member(organization_id))',
      tname || '_tenant_select',
      tname
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING (public.can_manage_organization(organization_id)) WITH CHECK (public.can_manage_organization(organization_id))',
      tname || '_tenant_manage',
      tname
    );
  END LOOP;
END $$;

ALTER TABLE public.organization_subscriptions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_subscriptions TO authenticated;
GRANT ALL ON public.organization_subscriptions TO service_role;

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
        'legacyId', NEW.id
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

DROP TRIGGER IF EXISTS trg_guard_closed_occurrences ON public.attendance_occurrences;
CREATE TRIGGER trg_guard_closed_occurrences
  BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.guard_closed_attendance_period();

CREATE OR REPLACE FUNCTION public.prevent_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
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

CREATE OR REPLACE FUNCTION public.safe_uuid(value text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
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