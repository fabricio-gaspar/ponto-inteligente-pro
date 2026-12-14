-- Schema-only source; no customer rows, credentials or secrets.
-- Target: clean PostgreSQL 17 database. See README.md.

-- Functions reference one another; resolve those references on first execution.
SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION public.assign_employee_schedule(p_organization_id uuid, p_employee_id uuid, p_schedule_id uuid, p_valid_from date, p_valid_to date, p_reason text)
 RETURNS employee_schedule_assignments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_assignment public.employee_schedule_assignments%ROWTYPE;
  original_valid_to date;
  inserted_assignment public.employee_schedule_assignments%ROWTYPE;
BEGIN
  IF NOT public.can_manage_organization(p_organization_id) THEN
    RAISE EXCEPTION 'Acesso negado à organização' USING ERRCODE = '42501';
  END IF;
  IF p_valid_to IS NOT NULL AND p_valid_to < p_valid_from THEN
    RAISE EXCEPTION 'A data final não pode ser anterior à data inicial' USING ERRCODE = '22007';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo da alteração de horário' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.employees WHERE id = p_employee_id AND organization_id = p_organization_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.schedules WHERE id = p_schedule_id AND organization_id = p_organization_id
  ) THEN
    RAISE EXCEPTION 'Funcionário ou horário não pertence à organização' USING ERRCODE = '23503';
  END IF;

  PERFORM 1 FROM public.employee_schedule_assignments
  WHERE organization_id = p_organization_id AND employee_id = p_employee_id AND status = 'active'
  FOR UPDATE;

  FOR current_assignment IN
    SELECT * FROM public.employee_schedule_assignments
    WHERE organization_id = p_organization_id
      AND employee_id = p_employee_id
      AND status = 'active'
      AND daterange(valid_from, COALESCE(valid_to + 1, 'infinity'::date), '[)')
        && daterange(p_valid_from, COALESCE(p_valid_to + 1, 'infinity'::date), '[)')
    ORDER BY valid_from
  LOOP
    original_valid_to := current_assignment.valid_to;
    IF current_assignment.valid_from < p_valid_from
      AND p_valid_to IS NOT NULL
      AND (current_assignment.valid_to IS NULL OR current_assignment.valid_to > p_valid_to)
    THEN
      UPDATE public.employee_schedule_assignments
      SET valid_to = p_valid_from - 1, updated_at = now()
      WHERE id = current_assignment.id;
      INSERT INTO public.employee_schedule_assignments (
        organization_id, employee_id, schedule_id, valid_from, valid_to, reason, created_by
      ) VALUES (
        p_organization_id, p_employee_id, current_assignment.schedule_id,
        p_valid_to + 1, original_valid_to,
        'Continuidade após alteração: ' || current_assignment.reason, auth.uid()
      );
    ELSIF current_assignment.valid_from < p_valid_from THEN
      UPDATE public.employee_schedule_assignments
      SET valid_to = p_valid_from - 1, updated_at = now()
      WHERE id = current_assignment.id;
    ELSIF p_valid_to IS NOT NULL
      AND (current_assignment.valid_to IS NULL OR current_assignment.valid_to > p_valid_to)
    THEN
      UPDATE public.employee_schedule_assignments
      SET valid_from = p_valid_to + 1, updated_at = now()
      WHERE id = current_assignment.id;
    ELSE
      UPDATE public.employee_schedule_assignments
      SET status = 'cancelled', cancelled_at = now(),
          cancellation_reason = 'Substituído por uma nova vigência planejada', updated_at = now()
      WHERE id = current_assignment.id;
    END IF;
  END LOOP;

  INSERT INTO public.employee_schedule_assignments (
    organization_id, employee_id, schedule_id, valid_from, valid_to, reason, created_by
  ) VALUES (
    p_organization_id, p_employee_id, p_schedule_id, p_valid_from, p_valid_to, trim(p_reason), auth.uid()
  ) RETURNING * INTO inserted_assignment;

  RETURN inserted_assignment;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.assign_punch_integrity_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  next_nsr integer;
BEGIN
  SELECT organization_id, empresa_id INTO NEW.organization_id, NEW.empresa_id
  FROM public.employees WHERE id = NEW.employee_id;

  IF NEW.organization_id IS NULL OR NEW.empresa_id IS NULL THEN
    RAISE EXCEPTION 'Funcionário inválido para a batida';
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.company_punch_sequences (company_id, last_nsr)
    VALUES (NEW.empresa_id, 0)
    ON CONFLICT (company_id) DO NOTHING;

    UPDATE public.company_punch_sequences
      SET last_nsr = last_nsr + 1, updated_at = now()
      WHERE company_id = NEW.empresa_id
      RETURNING last_nsr INTO next_nsr;

    NEW.nsr := next_nsr;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_audit_log_modification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Registros de auditoria são imutáveis (Portaria 671/2021)';
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_consent_modification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Consentimentos biométricos são imutáveis (LGPD Art. 11)';
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_export_log_modification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Logs de exportação fiscal são imutáveis (Portaria 671/2021)';
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_punch_cancellation_modification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Eventos de cancelamento são imutáveis';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_punch_immutable_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.timestamp IS DISTINCT FROM NEW.timestamp
    OR OLD.employee_id IS DISTINCT FROM NEW.employee_id
    OR OLD.empresa_id IS DISTINCT FROM NEW.empresa_id
    OR OLD.organization_id IS DISTINCT FROM NEW.organization_id
    OR OLD.type IS DISTINCT FROM NEW.type
    OR OLD.nsr IS DISTINCT FROM NEW.nsr
    OR OLD.hash IS DISTINCT FROM NEW.hash
    OR OLD.hash_anterior IS DISTINCT FROM NEW.hash_anterior
    OR OLD.lat IS DISTINCT FROM NEW.lat
    OR OLD.lng IS DISTINCT FROM NEW.lng
    OR OLD.foto_base64 IS DISTINCT FROM NEW.foto_base64
    OR OLD.device_id IS DISTINCT FROM NEW.device_id
    OR OLD.source IS DISTINCT FROM NEW.source
    OR OLD.idempotency_key IS DISTINCT FROM NEW.idempotency_key
    OR OLD.received_at IS DISTINCT FROM NEW.received_at
  THEN
    RAISE EXCEPTION 'Campos de evidência da batida não podem ser alterados';
  END IF;

  IF OLD.status = 'CANCELADO' THEN
    RAISE EXCEPTION 'Batida cancelada não pode ser alterada';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      OLD.status = 'ATIVO'
      AND NEW.status = 'CANCELADO'
      AND NEW.cancelado_por IS NOT NULL
      AND NEW.cancelado_em IS NOT NULL
      AND length(trim(coalesce(NEW.motivo_cancelamento, ''))) >= 10
    ) THEN
      RAISE EXCEPTION 'Cancelamento de batida inválido';
    END IF;
  ELSIF NEW.cancelado_por IS DISTINCT FROM OLD.cancelado_por
     OR NEW.cancelado_em IS DISTINCT FROM OLD.cancelado_em
     OR NEW.motivo_cancelamento IS DISTINCT FROM OLD.motivo_cancelamento THEN
    RAISE EXCEPTION 'Dados de cancelamento só podem ser preenchidos no cancelamento';
  END IF;

  IF OLD.locked = true AND NEW.locked IS DISTINCT FROM OLD.locked THEN
    RAISE EXCEPTION 'Batida fechada não pode ser reaberta';
  END IF;
  IF NEW.locked = true AND NEW.locked_at IS NULL THEN
    RAISE EXCEPTION 'Fechamento exige data e hora';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_signature_modification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Assinaturas de espelho são imutáveis';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_organization(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.is_platform_administrator()
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.organization_id = p_organization_id
          AND om.user_id = auth.uid()
          AND om.ativo = true
          AND om.role IN ('owner', 'admin', 'manager')
      )
    )
$function$
;

CREATE OR REPLACE FUNCTION public.can_view_user_role(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND (auth.uid()=p_user_id OR public.is_platform_administrator() OR EXISTS (
 SELECT 1 FROM public.organization_memberships mine JOIN public.organization_memberships theirs ON theirs.organization_id=mine.organization_id
 WHERE mine.user_id=auth.uid() AND mine.ativo AND mine.role IN ('owner','admin','manager') AND theirs.user_id=p_user_id AND theirs.ativo));
$function$
;

CREATE OR REPLACE FUNCTION public.close_period_secure(p_organization_id uuid, p_company_id uuid, p_starts_on date, p_ends_on date, p_snapshot jsonb, p_snapshot_hash text, p_rules_snapshot jsonb, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
 RETURNS app_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT role FROM public.user_roles WHERE user_id=_user_id AND public.can_view_user_role(_user_id) LIMIT 1 $function$
;

CREATE OR REPLACE FUNCTION public.guard_closed_attendance_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.guard_employee_biometric_enable()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE accepted_at timestamptz;
BEGIN
 IF NEW.facial_enabled AND (TG_OP='INSERT' OR NOT OLD.facial_enabled) THEN
  SELECT max(data_aceite) INTO accepted_at FROM public.biometric_consents WHERE organization_id=NEW.organization_id AND employee_id=NEW.id AND versao_termo='2.0';
  IF accepted_at IS NULL OR EXISTS(SELECT 1 FROM public.audit_logs WHERE organization_id=NEW.organization_id AND entity_id=NEW.id::text AND action='EMPLOYEE_BIOMETRIC_CONSENT_REVOKED' AND timestamp>=accepted_at) THEN
   RAISE EXCEPTION 'O funcionário deve autorizar pessoalmente a biometria no portal' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organization_subscriptions WHERE organization_id=NEW.organization_id AND plan='enterprise' AND status='active' AND (current_period_ends_at IS NULL OR current_period_ends_at>now())) THEN
   RAISE EXCEPTION 'Biometria exige assinatura Enterprise ativa' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_employee_plan_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE max_employees integer; active_employees integer;
BEGIN
 IF NOT NEW.ativo THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.ativo AND OLD.organization_id=NEW.organization_id THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.organization_id::text,5701));
 SELECT employee_limit INTO max_employees FROM public.organization_subscriptions WHERE organization_id=NEW.organization_id FOR UPDATE;
 IF max_employees IS NULL THEN RAISE EXCEPTION 'Assinatura da organização indisponível' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO active_employees FROM public.employees WHERE organization_id=NEW.organization_id AND ativo AND id IS DISTINCT FROM NEW.id;
 IF active_employees>=max_employees THEN RAISE EXCEPTION 'Limite de funcionários ativos da assinatura atingido' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.guard_independent_time_adjustment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$ DECLARE target_employee uuid; target_org uuid; record_data jsonb; BEGIN
 record_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 target_employee:=coalesce(record_data->>'employee_id',record_data->>'funcionario_id')::uuid;
 target_org:=(record_data->>'organization_id')::uuid;
 IF public.is_own_employee_record(target_employee,target_org) OR (TG_OP='UPDATE' AND public.is_own_employee_record(coalesce(to_jsonb(OLD)->>'employee_id',to_jsonb(OLD)->>'funcionario_id')::uuid,(to_jsonb(OLD)->>'organization_id')::uuid)) THEN RAISE EXCEPTION 'Outro gestor deve revisar alterações do seu próprio ponto ou afastamento' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.guard_occurrence_request_author()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN RAISE EXCEPTION 'O autor original da ocorrência não pode ser alterado' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (user_id, nome, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'nome', ''), NEW.email)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.can_view_user_role(_user_id) AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $function$
;

CREATE OR REPLACE FUNCTION public.initialize_organization(p_organization_name text, p_document_type text, p_document text, p_responsible_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_organization_id uuid;
  v_slug text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;
  IF trim(coalesce(p_organization_name, '')) = '' OR trim(coalesce(p_document, '')) = '' THEN
    RAISE EXCEPTION 'Nome da empresa e documento são obrigatórios';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.organization_memberships
    WHERE user_id = auth.uid() AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Usuário já pertence a uma organização';
  END IF;

  v_slug := lower(regexp_replace(trim(p_organization_name), '[^a-zA-Z0-9]+', '-', 'g'))
    || '-' || substr(gen_random_uuid()::text, 1, 8);

  INSERT INTO public.organizations (nome, slug)
  VALUES (trim(p_organization_name), v_slug)
  RETURNING id INTO v_organization_id;

  INSERT INTO public.organization_memberships (organization_id, user_id, role)
  VALUES (v_organization_id, auth.uid(), 'owner');

  INSERT INTO public.companies (
    organization_id, nome, tipo_documento, cnpj,
    responsavel_nome, responsavel_cargo
  ) VALUES (
    v_organization_id,
    trim(p_organization_name),
    CASE WHEN p_document_type = 'CPF' THEN 'CPF' ELSE 'CNPJ' END,
    trim(p_document),
    COALESCE(NULLIF(trim(p_responsible_name), ''), 'Administrador'),
    'Administrador'
  );

  RETURN v_organization_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.is_active_auth_session(p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT EXISTS(SELECT 1 FROM auth.sessions WHERE id=p_session_id AND (not_after IS NULL OR not_after>now())) $function$
;

CREATE OR REPLACE FUNCTION public.is_organization_member(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.is_platform_administrator()
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.organization_id = p_organization_id
          AND om.user_id = auth.uid()
          AND om.ativo = true
      )
    )
$function$
;

CREATE OR REPLACE FUNCTION public.is_own_employee_record(p_employee_id uuid, p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$ SELECT EXISTS(SELECT 1 FROM public.employees e JOIN auth.users u ON lower(trim(u.email))=lower(trim(e.email)) WHERE e.id=p_employee_id AND e.organization_id=p_organization_id AND u.id=auth.uid() AND nullif(trim(e.email),'') IS NOT NULL); $function$
;

CREATE OR REPLACE FUNCTION public.is_platform_administrator()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.platform_administrators pa
       WHERE pa.user_id = auth.uid()
     )
$function$
;

CREATE OR REPLACE FUNCTION public.log_punch_cancellation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.status = 'ATIVO' AND NEW.status = 'CANCELADO' THEN
    INSERT INTO public.punch_cancellations (punch_id, organization_id, cancelled_by, reason)
    VALUES (NEW.id, NEW.organization_id, NEW.cancelado_por, NEW.motivo_cancelamento);
    INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
    VALUES (
      NEW.organization_id,
      'CANCEL_PUNCH',
      'punch',
      NEW.id::text,
      NEW.cancelado_por,
      jsonb_build_object('reason', NEW.motivo_cancelamento, 'nsr', NEW.nsr)
    );
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.mirror_employee_leave_occurrence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_assignment_overlap()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.employee_assignments assignment
    WHERE assignment.organization_id = NEW.organization_id
      AND assignment.employee_id = NEW.employee_id
      AND assignment.id <> NEW.id
      AND daterange(assignment.valid_from, COALESCE(assignment.valid_to, 'infinity'::date), '[]')
        && daterange(NEW.valid_from, COALESCE(NEW.valid_to, 'infinity'::date), '[]')
  ) THEN
    RAISE EXCEPTION 'Já existe uma alocação vigente neste período' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_employee_schedule_overlap()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status <> 'active' THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM public.employee_schedule_assignments assignment
    WHERE assignment.organization_id = NEW.organization_id
      AND assignment.employee_id = NEW.employee_id
      AND assignment.status = 'active'
      AND assignment.id <> NEW.id
      AND daterange(assignment.valid_from, COALESCE(assignment.valid_to + 1, 'infinity'::date), '[)')
        && daterange(NEW.valid_from, COALESCE(NEW.valid_to + 1, 'infinity'::date), '[)')
  ) THEN
    RAISE EXCEPTION 'Já existe um horário vigente para o funcionário neste período' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_evidence_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Evidência imutável: operação não permitida'
    USING ERRCODE = '55000';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_historical_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'Exclusão bloqueada para preservar histórico e trilha de auditoria';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_self_occurrence_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.status='approved' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) AND auth.uid() IS NOT NULL THEN
  IF NEW.requested_by=auth.uid() OR EXISTS(SELECT 1 FROM public.employees e JOIN public.profiles p ON lower(trim(p.email))=lower(trim(e.email)) WHERE e.id=NEW.employee_id AND e.organization_id=NEW.organization_id AND p.user_id=auth.uid() AND nullif(trim(e.email),'') IS NOT NULL) THEN
   RAISE EXCEPTION 'Outro gestor deve aprovar esta ocorrência' USING ERRCODE='42501';
  END IF;
  NEW.decided_by:=auth.uid(); NEW.decided_at:=now();
 END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.protect_employee_schedule_closed_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  employee_company_id uuid;
  affected_start date;
  affected_end date;
BEGIN
  SELECT empresa_id INTO employee_company_id
  FROM public.employees
  WHERE id = NEW.employee_id AND organization_id = NEW.organization_id;

  IF TG_TABLE_NAME = 'employee_schedule_day_overrides' THEN
    affected_start := NEW.work_date;
    affected_end := NEW.work_date;
  ELSE
    affected_start := NEW.valid_from;
    affected_end := COALESCE(NEW.valid_to, 'infinity'::date);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.period_closures closure
    WHERE closure.organization_id = NEW.organization_id
      AND closure.company_id = employee_company_id
      AND closure.status = 'closed'
      AND daterange(closure.starts_on, closure.ends_on + 1, '[)')
        && daterange(affected_start, affected_end, '[]')
  ) THEN
    RAISE EXCEPTION 'O horário não pode ser alterado em período fechado' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_audit_event(p_organization_id uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT public.can_manage_organization(p_organization_id) THEN
    RAISE EXCEPTION 'Acesso negado: apenas gestao pode registrar auditoria' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
  VALUES (p_organization_id, p_action, p_entity_type, p_entity_id, auth.uid(), COALESCE(p_details, '{}'::jsonb))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_punch_secure(p_organization_id uuid, p_employee_id uuid, p_timestamp timestamp with time zone, p_type text, p_source text, p_device_id text, p_lat double precision, p_lng double precision, p_idempotency_key text, p_biometric_proof jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog', 'public'
AS $function$ SELECT public.record_verified_punch(p_organization_id,p_employee_id,p_timestamp,p_type,p_source,p_device_id,p_lat,p_lng,p_idempotency_key,(p_biometric_proof->>'sessionId')::uuid); $function$
;

CREATE OR REPLACE FUNCTION public.record_verified_punch(p_organization_id uuid, p_employee_id uuid, p_timestamp timestamp with time zone, p_type text, p_source text, p_device_id text, p_lat double precision, p_lng double precision, p_idempotency_key text, p_biometric_session_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE employee_record record; existing_record public.punches%ROWTYPE; session_row public.biometric_sessions%ROWTYPE; proof jsonb; local_minute time; start_at time; end_at time; outside_window boolean:=false; previous_hash text; next_nsr bigint; new_hash text; new_record public.punches%ROWTYPE;
BEGIN
 IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key))<16 OR p_timestamp IS NULL THEN RAISE EXCEPTION 'Chave ou horário inválido' USING ERRCODE='22023'; END IF;
 IF p_type IS NULL OR p_type NOT IN ('ENTRADA','SAIDA','INICIO_INTERVALO','FIM_INTERVALO') OR p_source IS NULL OR p_source NOT IN ('web','kiosk','offline') THEN RAISE EXCEPTION 'Tipo ou origem inválido' USING ERRCODE='22023'; END IF;
 SELECT e.id,e.empresa_id,e.ativo,c.rep_config AS config,o.timezone INTO employee_record FROM public.employees e JOIN public.companies c ON c.id=e.empresa_id AND c.organization_id=e.organization_id JOIN public.organizations o ON o.id=e.organization_id WHERE e.id=p_employee_id AND e.organization_id=p_organization_id;
 IF employee_record.id IS NULL OR NOT employee_record.ativo THEN RAISE EXCEPTION 'Funcionário não encontrado ou inativo' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(employee_record.empresa_id::text,671));
 SELECT * INTO existing_record FROM public.punches WHERE organization_id=p_organization_id AND idempotency_key=p_idempotency_key;
 IF existing_record.id IS NOT NULL THEN
  IF existing_record.employee_id IS DISTINCT FROM p_employee_id OR existing_record.type IS DISTINCT FROM p_type OR existing_record.timestamp IS DISTINCT FROM p_timestamp OR existing_record.device_id IS DISTINCT FROM p_device_id OR (existing_record.biometric_proof->>'sessionId') IS DISTINCT FROM p_biometric_session_id::text THEN RAISE EXCEPTION 'Chave de idempotência já utilizada em outra marcação'; END IF;
  RETURN to_jsonb(existing_record);
 END IF;
 IF p_biometric_session_id IS NOT NULL THEN
  UPDATE public.biometric_sessions SET status='consumed',consumed_at=clock_timestamp() WHERE id=p_biometric_session_id AND organization_id=p_organization_id AND employee_id=p_employee_id AND device_id::text IS NOT DISTINCT FROM p_device_id AND purpose='punch' AND status='passed' AND expires_at>clock_timestamp() RETURNING * INTO session_row;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comprovação biométrica inválida ou expirada.' USING ERRCODE='PB403'; END IF;
  proof:=jsonb_build_object('sessionId',session_row.id,'provider',session_row.provider,'providerSessionId',session_row.provider_session_id,'confidence',session_row.confidence,'livenessScore',session_row.liveness_score,'proofHash',session_row.proof_hash);
 ELSIF employee_record.config @> '{"biometriaObrigatoria":true}' OR employee_record.config @> '{"validacaoBiometrica":true}' OR employee_record.config @> '{"biometriaAtiva":true}' THEN RAISE EXCEPTION 'A empresa exige validação biométrica.' USING ERRCODE='PB401'; END IF;
 IF employee_record.config ?| ARRAY['horarioInicio','horarioFim'] THEN
  start_at:=CASE WHEN employee_record.config->>'horarioInicio' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN (employee_record.config->>'horarioInicio')::time ELSE time '00:00' END;
  end_at:=CASE WHEN employee_record.config->>'horarioFim' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN (employee_record.config->>'horarioFim')::time ELSE time '23:59' END;
  BEGIN local_minute:=date_trunc('minute',p_timestamp AT TIME ZONE coalesce(employee_record.timezone,'America/Sao_Paulo'))::time; EXCEPTION WHEN invalid_parameter_value THEN local_minute:=date_trunc('minute',p_timestamp AT TIME ZONE 'America/Sao_Paulo')::time; END;
  outside_window:=CASE WHEN start_at<=end_at THEN local_minute NOT BETWEEN start_at AND end_at ELSE local_minute>end_at AND local_minute<start_at END;
 END IF;
 INSERT INTO public.company_punch_sequences(company_id,last_nsr) VALUES(employee_record.empresa_id,1) ON CONFLICT(company_id) DO UPDATE SET last_nsr=public.company_punch_sequences.last_nsr+1,updated_at=now() RETURNING last_nsr INTO next_nsr;
 SELECT hash INTO previous_hash FROM public.punches WHERE organization_id=p_organization_id AND empresa_id=employee_record.empresa_id ORDER BY nsr DESC LIMIT 1;
 new_hash:=encode(digest(concat_ws('|',p_organization_id::text,employee_record.empresa_id::text,p_employee_id::text,p_timestamp::text,p_type,next_nsr::text,COALESCE(previous_hash,''),p_idempotency_key),'sha256'),'hex');
 INSERT INTO public.punches(organization_id,empresa_id,employee_id,"timestamp",type,source,device_id,lat,lng,idempotency_key,biometric_proof,nsr,hash,hash_anterior,received_at,synced,status,outside_operation_window) VALUES(p_organization_id,employee_record.empresa_id,p_employee_id,p_timestamp,p_type,p_source,p_device_id,p_lat,p_lng,p_idempotency_key,proof,next_nsr,new_hash,previous_hash,now(),true,'ATIVO',outside_window) RETURNING * INTO new_record;
 RETURN to_jsonb(new_record);
END; $function$
;

CREATE OR REPLACE FUNCTION public.reopen_period_secure(p_organization_id uuid, p_closure_id uuid, p_reason text, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.safe_uuid(value text)
 RETURNS uuid
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN value::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_organization_from_company()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  SELECT organization_id INTO NEW.organization_id
  FROM public.companies WHERE id = NEW.empresa_id;
  IF NEW.organization_id IS NULL THEN
    RAISE EXCEPTION 'Empresa inválida para o registro';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_organization_from_company_config()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  SELECT organization_id INTO NEW.organization_id
  FROM public.companies WHERE id = NEW.empresa_id;
  IF NEW.organization_id IS NULL THEN
    RAISE EXCEPTION 'Empresa inválida para a configuração';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_organization_from_employee()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  SELECT organization_id INTO NEW.organization_id
  FROM public.employees WHERE id = NEW.employee_id;
  IF NEW.organization_id IS NULL THEN
    RAISE EXCEPTION 'Funcionário inválido para o registro';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_organization_from_employee_funcionario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  SELECT organization_id INTO NEW.organization_id
  FROM public.employees WHERE id = NEW.funcionario_id;
  IF NEW.organization_id IS NULL THEN
    RAISE EXCEPTION 'Funcionário inválido para o registro';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.shares_organization_with(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() = p_user_id
    OR public.is_platform_administrator()
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships mine
      JOIN public.organization_memberships theirs
        ON theirs.organization_id = mine.organization_id
      WHERE mine.user_id = auth.uid()
        AND mine.ativo = true
        AND theirs.user_id = p_user_id
        AND theirs.ativo = true
    )
$function$
;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.version_schedule_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

RESET check_function_bodies;
