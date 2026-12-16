-- Autoriza exclusivamente a operação interna de reabertura executada pela
-- função proprietária, mantendo os campos de evidência imutáveis.
CREATE OR REPLACE FUNCTION fiscal_private.set_closure_punch_lock(p_org uuid, p_company uuid, p_start date, p_end date, p_zone text, p_lock boolean)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT p_lock THEN PERFORM pg_catalog.set_config('wf.reopen_punches', 'authorized', true); END IF;
  UPDATE public.punches p SET locked = p_lock, locked_at = CASE WHEN p_lock THEN now() END
  FROM public.organizations o
  WHERE o.id=p_org AND p.organization_id=o.id AND p.empresa_id=p_company
    AND p.timestamp >= (p_start + time '06:00') AT TIME ZONE coalesce(p_zone,o.timezone,'America/Sao_Paulo')
    AND p.timestamp < ((p_end+1) + time '06:00') AT TIME ZONE coalesce(p_zone,o.timezone,'America/Sao_Paulo')
    AND p.status='ATIVO' AND p.locked IS DISTINCT FROM p_lock;
  IF NOT p_lock THEN PERFORM pg_catalog.set_config('wf.reopen_punches', '', true); END IF;
END;
$$;
REVOKE ALL ON FUNCTION fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean) FROM PUBLIC, anon, authenticated;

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

  IF OLD.locked = true AND NEW.locked IS DISTINCT FROM OLD.locked
     AND NOT (coalesce(current_setting('wf.reopen_punches', true), '') = 'authorized'
       AND current_user = pg_get_userbyid((SELECT proowner FROM pg_proc
         WHERE oid = 'public.reopen_period_secure(uuid,uuid,text,uuid)'::regprocedure))) THEN
    RAISE EXCEPTION 'Batida fechada não pode ser reaberta';
  END IF;
  IF NEW.locked = true AND NEW.locked_at IS NULL THEN
    RAISE EXCEPTION 'Fechamento exige data e hora';
  END IF;

  RETURN NEW;
END;
$function$;
