-- Private groundwork only: no trigger, scheduler, public RPC or real transport.
CREATE TABLE master_private.contract_notification_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  version_id uuid NOT NULL REFERENCES master_private.contract_versions(id) ON DELETE RESTRICT,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','retry','simulated','cancelled','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text CHECK (last_error IN ('simulated_failure','access_revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contract_notification_due ON master_private.contract_notification_queue(next_attempt_at,id)
  WHERE state IN ('pending','retry');
ALTER TABLE master_private.contract_notification_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.contract_notification_queue FROM PUBLIC, anon, authenticated, service_role;

-- Called only by a future trusted event producer inside its transaction.
CREATE FUNCTION master_private.enqueue_contract_notification(p_event uuid,p_org uuid,p_version uuid,p_recipient uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item master_private.contract_notification_queue%ROWTYPE; result uuid;
BEGIN
  IF p_event IS NULL OR p_org IS NULL OR p_version IS NULL OR p_recipient IS NULL THEN
    RAISE EXCEPTION 'Dados incompletos.' USING ERRCODE='22023';
  END IF;
  INSERT INTO master_private.contract_notification_queue(event_id,organization_id,version_id,recipient_id)
  SELECT p_event,p_org,p_version,p_recipient
  WHERE EXISTS (SELECT 1 FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id
                WHERE v.id=p_version AND c.organization_id=p_org AND v.status IN ('offered','accepted'))
    AND EXISTS (SELECT 1 FROM public.organization_memberships m WHERE m.organization_id=p_org AND m.user_id=p_recipient
                AND m.ativo AND m.role IN ('owner','admin'))
  ON CONFLICT (event_id) DO NOTHING RETURNING id INTO result;
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO item FROM master_private.contract_notification_queue WHERE event_id=p_event;
  IF FOUND THEN
    IF item.organization_id IS DISTINCT FROM p_org OR item.version_id IS DISTINCT FROM p_version OR item.recipient_id IS DISTINCT FROM p_recipient THEN
      RAISE EXCEPTION 'Evento reutilizado com dados diferentes.' USING ERRCODE='23505';
    END IF;
    RETURN item.id;
  END IF;
  RAISE EXCEPTION 'Contrato ou destinatário não autorizado.' USING ERRCODE='42501';
END $$;

-- One atomic simulated attempt. Row lock avoids double consumption by concurrent workers.
-- A simulated success is never recorded as sent or delivered.
CREATE FUNCTION master_private.simulate_contract_notification(p_fail boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item master_private.contract_notification_queue%ROWTYPE; next_state text;
BEGIN
  IF p_fail IS NULL THEN RAISE EXCEPTION 'Resultado inválido.' USING ERRCODE='22023'; END IF;
  SELECT * INTO item FROM master_private.contract_notification_queue
    WHERE state IN ('pending','retry') AND next_attempt_at<=now()
    ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN 'empty'; END IF;
  IF NOT EXISTS (SELECT 1 FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id
                 JOIN public.organization_memberships m ON m.organization_id=c.organization_id
                 WHERE v.id=item.version_id AND c.organization_id=item.organization_id AND v.status IN ('offered','accepted')
                   AND m.user_id=item.recipient_id AND m.ativo AND m.role IN ('owner','admin')) THEN
    UPDATE master_private.contract_notification_queue SET state='cancelled',last_error='access_revoked',updated_at=now() WHERE id=item.id;
    RETURN 'cancelled';
  END IF;
  next_state:=CASE WHEN NOT p_fail THEN 'simulated' WHEN item.attempts+1>=5 THEN 'failed' ELSE 'retry' END;
  UPDATE master_private.contract_notification_queue SET state=next_state, attempts=attempts+1,
    next_attempt_at=CASE WHEN next_state='retry' THEN now() + (interval '1 minute' * power(2,item.attempts)::double precision) ELSE next_attempt_at END,
    last_error=CASE WHEN p_fail THEN 'simulated_failure' ELSE NULL END,updated_at=now() WHERE id=item.id;
  RETURN next_state;
END $$;
REVOKE ALL ON FUNCTION master_private.enqueue_contract_notification(uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION master_private.simulate_contract_notification(boolean) FROM PUBLIC, anon, authenticated, service_role;
