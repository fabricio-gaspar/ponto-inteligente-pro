CREATE OR REPLACE FUNCTION public.guard_employee_biometric_enable() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END $$;
CREATE TRIGGER zz_guard_employee_biometric_enable BEFORE INSERT OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.guard_employee_biometric_enable();
CREATE OR REPLACE FUNCTION public.guard_occurrence_request_author() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN RAISE EXCEPTION 'O autor original da ocorrência não pode ser alterado' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_occurrence_request_author BEFORE UPDATE ON public.attendance_occurrences FOR EACH ROW EXECUTE FUNCTION public.guard_occurrence_request_author();