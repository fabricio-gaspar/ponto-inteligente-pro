-- Administrative authorization is independent of the employee's personal choice.
CREATE TABLE public.biometric_administrative_authorizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 legal_basis text NOT NULL CHECK (length(btrim(legal_basis)) BETWEEN 1 AND 2000),
 authorized_by uuid NOT NULL REFERENCES auth.users(id),
 authorized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_by uuid REFERENCES auth.users(id),
 revoked_at timestamptz,
 revocation_reason text,
 CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR
        (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(btrim(revocation_reason)) BETWEEN 1 AND 2000))
);
CREATE UNIQUE INDEX biometric_administrative_authorizations_active_idx
 ON public.biometric_administrative_authorizations(organization_id, employee_id) WHERE revoked_at IS NULL;
ALTER TABLE public.biometric_administrative_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.biometric_administrative_authorizations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.biometric_administrative_authorizations TO authenticated, service_role;
CREATE POLICY biometric_administrative_authorizations_read ON public.biometric_administrative_authorizations
 FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.organization_memberships m WHERE m.organization_id = biometric_administrative_authorizations.organization_id
   AND m.user_id = auth.uid() AND m.ativo AND m.role IN ('owner','admin')
 ));

-- This reports authorization only, not whether a person is active, enabled or has a photo.
CREATE FUNCTION public.biometric_employee_eligible(p_organization_id uuid, p_employee_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
 SELECT EXISTS (SELECT 1 FROM public.employees e WHERE e.id=p_employee_id AND e.organization_id=p_organization_id AND (
   EXISTS (SELECT 1 FROM public.biometric_administrative_authorizations a
    WHERE a.organization_id=e.organization_id AND a.employee_id=e.id AND a.revoked_at IS NULL)
   OR EXISTS (SELECT 1 FROM public.biometric_consents c
    WHERE c.organization_id=e.organization_id AND c.employee_id=e.id AND c.versao_termo='2.0'
      AND NOT EXISTS (SELECT 1 FROM public.audit_logs l WHERE l.organization_id=e.organization_id
       AND l.entity_id=e.id::text AND l.action='EMPLOYEE_BIOMETRIC_CONSENT_REVOKED' AND l.timestamp>=c.data_aceite))
 ))
$$;
REVOKE ALL ON FUNCTION public.biometric_employee_eligible(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.biometric_employee_eligible(uuid,uuid) TO service_role;

-- Actor identity comes exclusively from auth.uid(); the employee row serializes all choices.
CREATE FUNCTION public.set_biometric_administrative_authorization(
 p_organization_id uuid, p_employee_id uuid, p_authorize boolean,
 p_legal_basis text DEFAULT NULL, p_revocation_reason text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE actor uuid := auth.uid(); authorization_id uuid; employee_active boolean;
BEGIN
 IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.organization_memberships m
  WHERE m.organization_id=p_organization_id AND m.user_id=actor AND m.ativo AND m.role IN ('owner','admin')) THEN
  RAISE EXCEPTION 'Administrador não autorizado' USING ERRCODE='42501';
 END IF;
 IF p_authorize IS NULL OR (p_authorize AND (length(btrim(coalesce(p_legal_basis,''))) NOT BETWEEN 1 AND 2000 OR p_revocation_reason IS NOT NULL))
  OR (NOT p_authorize AND (length(btrim(coalesce(p_revocation_reason,''))) NOT BETWEEN 1 AND 2000 OR p_legal_basis IS NOT NULL)) THEN
  RAISE EXCEPTION 'Dados da autorização inválidos' USING ERRCODE='22023';
 END IF;
 SELECT ativo INTO employee_active FROM public.employees WHERE id=p_employee_id AND organization_id=p_organization_id FOR NO KEY UPDATE;
 IF NOT FOUND OR (p_authorize AND NOT employee_active) THEN RAISE EXCEPTION 'Funcionário não encontrado ou inativo' USING ERRCODE='22023'; END IF;
 IF p_authorize THEN
  INSERT INTO public.biometric_administrative_authorizations(organization_id,employee_id,legal_basis,authorized_by)
   VALUES(p_organization_id,p_employee_id,btrim(p_legal_basis),actor) RETURNING id INTO authorization_id;
  UPDATE public.employees SET biometric_requested=true, facial_enabled=true WHERE id=p_employee_id AND organization_id=p_organization_id;
 ELSE
  UPDATE public.biometric_administrative_authorizations SET revoked_at=clock_timestamp(),revoked_by=actor,revocation_reason=btrim(p_revocation_reason)
   WHERE organization_id=p_organization_id AND employee_id=p_employee_id AND revoked_at IS NULL RETURNING id INTO authorization_id;
  IF authorization_id IS NULL THEN RAISE EXCEPTION 'Autorização ativa não encontrada' USING ERRCODE='22023'; END IF;
  UPDATE public.employees SET facial_enabled=false WHERE id=p_employee_id AND organization_id=p_organization_id;
  UPDATE public.biometric_sessions SET status='failed' WHERE organization_id=p_organization_id AND employee_id=p_employee_id AND status IN ('created','passed');
 END IF;
 INSERT INTO public.audit_logs(organization_id,action,entity_type,entity_id,user_id,details,"timestamp")
 VALUES(p_organization_id,CASE WHEN p_authorize THEN 'BIOMETRIC_ADMIN_AUTHORIZED' ELSE 'BIOMETRIC_ADMIN_REVOKED' END,
  'employee',p_employee_id::text,actor,jsonb_build_object('authorizationId',authorization_id,
   'legalBasis',CASE WHEN p_authorize THEN btrim(p_legal_basis) ELSE NULL END,
   'reason',CASE WHEN NOT p_authorize THEN btrim(p_revocation_reason) ELSE NULL END),clock_timestamp());
 RETURN authorization_id;
END $$;
REVOKE ALL ON FUNCTION public.set_biometric_administrative_authorization(uuid,uuid,boolean,text,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_biometric_administrative_authorization(uuid,uuid,boolean,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_employee_biometric_enable() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 IF NEW.facial_enabled AND (TG_OP='INSERT' OR NOT OLD.facial_enabled) AND
  NOT public.biometric_employee_eligible(NEW.organization_id,NEW.id) THEN
  RAISE EXCEPTION 'Funcionário sem autorização biométrica vigente' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.guard_biometric_session_creation() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 PERFORM 1 FROM public.employees WHERE id=NEW.employee_id AND organization_id=NEW.organization_id
  AND ativo AND facial_enabled FOR SHARE;
 IF NOT FOUND OR NOT public.biometric_employee_eligible(NEW.organization_id,NEW.employee_id) THEN
  RAISE EXCEPTION 'Funcionário sem habilitação biométrica' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;

-- AWS enrollments may refer to either genuine personal consent or an administrative
-- authorization. Existing consent-based rows are retained unchanged.
CREATE FUNCTION public.guard_aws_face_enrollment_authority() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 PERFORM 1 FROM public.employees e WHERE e.id=NEW.employee_id AND e.organization_id=NEW.organization_id
  AND e.empresa_id=NEW.company_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Funcionário incompatível com a inscrição' USING ERRCODE='42501'; END IF;
 IF NEW.administrative_authorization_id IS NOT NULL THEN
  IF NOT EXISTS (SELECT 1 FROM public.biometric_administrative_authorizations a
   WHERE a.id=NEW.administrative_authorization_id AND a.organization_id=NEW.organization_id
    AND a.employee_id=NEW.employee_id AND a.revoked_at IS NULL) THEN
   RAISE EXCEPTION 'Autorização administrativa inválida' USING ERRCODE='42501';
  END IF;
 ELSE
  IF NOT EXISTS (SELECT 1 FROM public.biometric_consents c
   WHERE c.id=NEW.consent_id AND c.organization_id=NEW.organization_id AND c.employee_id=NEW.employee_id
    AND c.versao_termo='2.0' AND NOT EXISTS (SELECT 1 FROM public.audit_logs l
     WHERE l.organization_id=c.organization_id AND l.entity_id=c.employee_id::text
      AND l.action='EMPLOYEE_BIOMETRIC_CONSENT_REVOKED' AND l.timestamp>=c.data_aceite)) THEN
   RAISE EXCEPTION 'Consentimento inválido' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_aws_face_enrollment_authority() FROM PUBLIC, anon, authenticated, service_role;
DO $$ BEGIN
 IF to_regclass('public.aws_face_enrollments') IS NOT NULL THEN
  ALTER TABLE public.aws_face_enrollments ALTER COLUMN consent_id DROP NOT NULL;
  ALTER TABLE public.aws_face_enrollments ADD COLUMN administrative_authorization_id uuid REFERENCES public.biometric_administrative_authorizations(id);
  ALTER TABLE public.aws_face_enrollments ADD CONSTRAINT aws_face_enrollments_one_authority_check
   CHECK ((consent_id IS NOT NULL) <> (administrative_authorization_id IS NOT NULL));
  CREATE TRIGGER guard_aws_face_enrollment_authority BEFORE INSERT OR UPDATE ON public.aws_face_enrollments
   FOR EACH ROW EXECUTE FUNCTION public.guard_aws_face_enrollment_authority();
 END IF;
END $$;

-- Amend the existing proof routines without changing their remaining checks.
DO $$
DECLARE def text; old_condition text; new_condition text;
BEGIN
 IF to_regprocedure('public.store_uniface_face_reference(uuid,uuid,text,text,text,uuid,text,uuid)') IS NOT NULL THEN
  SELECT pg_get_functiondef('public.store_uniface_face_reference(uuid,uuid,text,text,text,uuid,text,uuid)'::regprocedure) INTO def;
  old_condition := 'EXISTS (
      SELECT 1 FROM public.biometric_consents c
      WHERE c.employee_id = e.id AND c.organization_id = e.organization_id
    )';
  new_condition := 'public.biometric_employee_eligible(e.organization_id, e.id)';
  IF strpos(def,old_condition)=0 THEN RAISE EXCEPTION 'Definição UniFace inesperada'; END IF;
  def := replace(def,old_condition,new_condition);
  IF strpos(def, '  SELECT e.foto_base64 INTO current_photo')=0 THEN RAISE EXCEPTION 'Seleção UniFace inesperada'; END IF;
  def := replace(def, '  SELECT e.foto_base64 INTO current_photo', E'  PERFORM 1 FROM public.employees WHERE id=p_employee_id AND organization_id=p_organization_id FOR SHARE;\n  SELECT e.foto_base64 INTO current_photo');
  EXECUTE def;
 END IF;
 IF to_regprocedure('public.finish_aws_liveness_attempt(uuid,uuid,numeric,numeric,text)') IS NOT NULL THEN
  SELECT pg_get_functiondef('public.finish_aws_liveness_attempt(uuid,uuid,numeric,numeric,text)'::regprocedure) INTO def;
  old_condition := 'EXISTS (
        SELECT 1 FROM public.biometric_consents consent
        WHERE consent.employee_id = employee.id
          AND consent.organization_id = attempt.organization_id
      )';
  new_condition := 'public.biometric_employee_eligible(employee.organization_id, employee.id)';
  IF strpos(def,old_condition)=0 THEN RAISE EXCEPTION 'Definição AWS inesperada'; END IF;
  EXECUTE replace(def,old_condition,new_condition);
 END IF;
END $$;
