-- No scheduling or event producer is installed here.
ALTER TABLE master_private.contract_notification_queue DROP CONSTRAINT contract_notification_queue_state_check;
ALTER TABLE master_private.contract_notification_queue ADD CONSTRAINT contract_notification_queue_state_check
  CHECK (state IN ('pending','retry','simulated','cancelled','failed','reserved','sending','smtp_accepted','uncertain'));
ALTER TABLE master_private.contract_notification_queue DROP CONSTRAINT contract_notification_queue_last_error_check;
ALTER TABLE master_private.contract_notification_queue ADD CONSTRAINT contract_notification_queue_last_error_check
  CHECK (last_error IN ('simulated_failure','access_revoked','recipient_unavailable','reservation_expired','smtp_unknown'));
ALTER TABLE master_private.contract_notification_queue ADD COLUMN lease_id uuid;
ALTER TABLE master_private.contract_notification_queue ADD COLUMN lease_until timestamptz;

-- In-flight SMTP cannot safely be retried after a crash or timeout. A reservation
-- that never reached begin can be reclaimed. One row is acquired per invocation.
CREATE FUNCTION public.contract_notification_claim() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item master_private.contract_notification_queue%ROWTYPE;
BEGIN
  UPDATE master_private.contract_notification_queue SET state='uncertain',last_error='smtp_unknown',lease_id=NULL,lease_until=NULL,updated_at=now()
    WHERE id IN (SELECT id FROM master_private.contract_notification_queue WHERE state='sending' AND lease_until<=now() FOR UPDATE SKIP LOCKED LIMIT 1);
  UPDATE master_private.contract_notification_queue SET state='retry',last_error='reservation_expired',lease_id=NULL,lease_until=NULL,updated_at=now()
    WHERE id IN (SELECT id FROM master_private.contract_notification_queue WHERE state='reserved' AND lease_until<=now() FOR UPDATE SKIP LOCKED LIMIT 1);
  SELECT * INTO item FROM master_private.contract_notification_queue
    WHERE state IN ('pending','retry') AND attempts<5 AND next_attempt_at<=now()
    ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('empty',true); END IF;
  UPDATE master_private.contract_notification_queue SET state='reserved',lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now()
    WHERE id=item.id RETURNING * INTO item;
  RETURN jsonb_build_object('id',item.id,'lease_id',item.lease_id);
END $$;

-- This is the irreversible boundary. Validate current access and email before
-- committing 'sending'; return no contract content or client-provided address.
CREATE FUNCTION public.contract_notification_begin(p_id uuid,p_lease uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item master_private.contract_notification_queue%ROWTYPE; recipient text;
BEGIN
  SELECT * INTO item FROM master_private.contract_notification_queue WHERE id=p_id AND state='reserved' AND lease_id=p_lease AND lease_until>now() FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','stale'); END IF;
  SELECT u.email INTO recipient FROM auth.users u
    JOIN public.organization_memberships m ON m.user_id=u.id
    JOIN master_private.contracts c ON c.organization_id=m.organization_id
    JOIN master_private.contract_versions v ON v.contract_id=c.id
    WHERE u.id=item.recipient_id AND u.email_confirmed_at IS NOT NULL AND m.organization_id=item.organization_id AND m.ativo AND m.role IN ('owner','admin')
      AND v.id=item.version_id AND v.status IN ('offered','accepted') LIMIT 1;
  IF NOT FOUND THEN
    UPDATE master_private.contract_notification_queue SET state='cancelled',last_error='access_revoked',lease_id=NULL,lease_until=NULL,updated_at=now() WHERE id=item.id;
    RETURN jsonb_build_object('status','cancelled');
  END IF;
  IF recipient IS NULL OR length(recipient)>254 OR recipient !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' THEN
    UPDATE master_private.contract_notification_queue SET state='cancelled',last_error='recipient_unavailable',lease_id=NULL,lease_until=NULL,updated_at=now() WHERE id=item.id;
    RETURN jsonb_build_object('status','cancelled');
  END IF;
  UPDATE master_private.contract_notification_queue SET state='sending',attempts=attempts+1,last_error=NULL,lease_until=now()+interval '2 minutes',updated_at=now() WHERE id=item.id;
  RETURN jsonb_build_object('status','sending','email',recipient,'id',item.id);
END $$;

CREATE FUNCTION public.contract_notification_finish(p_id uuid,p_lease uuid,p_accepted boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_accepted IS NULL THEN RAISE EXCEPTION 'Resultado inválido.' USING ERRCODE='22023'; END IF;
  UPDATE master_private.contract_notification_queue SET state=CASE WHEN p_accepted THEN 'smtp_accepted' ELSE 'uncertain' END,
    last_error=CASE WHEN p_accepted THEN NULL ELSE 'smtp_unknown' END,lease_id=NULL,lease_until=NULL,updated_at=now()
    WHERE id=p_id AND state='sending' AND lease_id=p_lease;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.contract_notification_claim() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.contract_notification_begin(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.contract_notification_finish(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.contract_notification_claim() TO service_role;
GRANT EXECUTE ON FUNCTION public.contract_notification_begin(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.contract_notification_finish(uuid,uuid,boolean) TO service_role;
