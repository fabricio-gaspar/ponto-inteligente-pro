ALTER TABLE public.punches
  ADD COLUMN IF NOT EXISTS biometric_proof jsonb;

COMMENT ON COLUMN public.punches.biometric_proof IS
  'Comprovação biométrica vinculada à sessão validada e consumida na marcação.';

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
 END IF;
 RETURN NEW;
END $function$;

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
    OR OLD.biometric_proof IS DISTINCT FROM NEW.biometric_proof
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
$function$;