-- Accept the payment identifiers returned by Asaas, including embedded underscores.
CREATE OR REPLACE FUNCTION master_private.gateway_service_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid;v_lease uuid;v_event master_private.gateway_events%ROWTYPE;v_charge master_private.gateway_charges%ROWTYPE;
  v_invoice master_private.invoices%ROWTYPE;v_payment uuid;v_count bigint;v_amount bigint;v_status text;v_env text;v_error text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='ingest' THEN
    v_env:=coalesce(p_payload->>'environment','');
    IF v_env NOT IN ('sandbox','production') OR length(coalesce(p_payload->>'event_id','')) NOT BETWEEN 1 AND 200
      OR coalesce(p_payload->>'event_type','') !~ '^PAYMENT_[A-Z_]{1,80}$' OR length(coalesce(p_payload->>'payment_id','')) NOT BETWEEN 1 AND 200
      OR length(coalesce(p_payload->>'external_reference',''))>200 THEN RAISE EXCEPTION 'Evento inválido.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.gateway_events(event_id,event_type,external_payment_id,external_reference,environment)
      VALUES(p_payload->>'event_id',p_payload->>'event_type',p_payload->>'payment_id',p_payload->>'external_reference',v_env) ON CONFLICT(event_id) DO NOTHING;
    GET DIAGNOSTICS v_count=ROW_COUNT;
    IF v_count=0 THEN
      SELECT * INTO v_event FROM master_private.gateway_events WHERE event_id=p_payload->>'event_id';
      IF v_event.event_type IS DISTINCT FROM p_payload->>'event_type' OR v_event.external_payment_id IS DISTINCT FROM p_payload->>'payment_id'
        OR v_event.external_reference IS DISTINCT FROM p_payload->>'external_reference' OR v_event.environment<>v_env THEN
        RAISE EXCEPTION 'Identificador de evento reutilizado com conteúdo diferente.' USING ERRCODE='23505'; END IF;
    END IF;
    RETURN jsonb_build_object('duplicate',v_count=0);
  ELSIF p_action='finish_charge' THEN
    v_id:=(p_payload->>'charge_id')::uuid;v_status:=coalesce(p_payload->>'state','');
    SELECT * INTO v_charge FROM master_private.gateway_charges WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Operação não encontrada.' USING ERRCODE='22023'; END IF;
    IF v_charge.state='issued' THEN
      IF v_status='issued' AND (p_payload->>'payment_id' IS DISTINCT FROM v_charge.external_payment_id
        OR p_payload->>'customer_id' IS DISTINCT FROM v_charge.external_customer_id
        OR p_payload->>'external_reference' IS DISTINCT FROM v_charge.external_reference
        OR (p_payload->>'amount_cents')::bigint IS DISTINCT FROM v_charge.amount_cents
        OR (p_payload->>'due_on')::date IS DISTINCT FROM v_charge.due_on) THEN
        UPDATE master_private.gateway_charges SET state='review',updated_at=now() WHERE id=v_id;
        RETURN jsonb_build_object('state','review','replayed',false);
      END IF;
      RETURN jsonb_build_object('state','issued','replayed',true);
    END IF;
    IF v_charge.state NOT IN ('issuing','ambiguous') THEN RAISE EXCEPTION 'Operação requer revisão.' USING ERRCODE='55000'; END IF;
    IF v_status='ambiguous' THEN
      UPDATE master_private.gateway_charges SET state='ambiguous',updated_at=now() WHERE id=v_id;
      RETURN jsonb_build_object('state','ambiguous','replayed',false);
    END IF;
    IF v_status<>'issued' OR coalesce(p_payload->>'payment_id','') !~ '^pay_[A-Za-z0-9_]{1,196}$'
      OR p_payload->>'customer_id' IS DISTINCT FROM v_charge.external_customer_id
      OR p_payload->>'external_reference' IS DISTINCT FROM v_charge.external_reference
      OR (p_payload->>'amount_cents')::bigint IS DISTINCT FROM v_charge.amount_cents
      OR (p_payload->>'due_on')::date IS DISTINCT FROM v_charge.due_on
      OR (p_payload->>'invoice_url' IS NOT NULL AND p_payload->>'invoice_url' !~* '^https://([a-z0-9-]+[.])*asaas[.]com(/|$)') THEN
      UPDATE master_private.gateway_charges SET state='review',updated_at=now() WHERE id=v_id;
      RETURN jsonb_build_object('state','review','replayed',false);
    END IF;
    UPDATE master_private.gateway_charges SET state='issued',external_payment_id=p_payload->>'payment_id',
      provider_status=left(coalesce(p_payload->>'provider_status',''),80),invoice_url=NULLIF(p_payload->>'invoice_url',''),updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(NULL,'gateway.charge_issued','invoice',v_charge.invoice_id,v_charge.organization_id,NULL,jsonb_build_object('environment',v_charge.environment));
    RETURN jsonb_build_object('state','issued','replayed',false);
  ELSIF p_action='mark_review' THEN
    v_id:=(p_payload->>'charge_id')::uuid;
    UPDATE master_private.gateway_charges SET state='review',updated_at=now() WHERE id=v_id RETURNING * INTO v_charge;
    IF NOT FOUND THEN RAISE EXCEPTION 'Operação não encontrada.' USING ERRCODE='22023'; END IF;
    PERFORM master_private.log_event(NULL,'gateway.charge_review','invoice',v_charge.invoice_id,v_charge.organization_id,NULL,jsonb_build_object('environment',v_charge.environment));
    RETURN jsonb_build_object('state','review');
  ELSIF p_action='claim' THEN
    v_env:=coalesce(p_payload->>'environment','');IF v_env NOT IN ('sandbox','production') THEN RAISE EXCEPTION 'Ambiente inválido.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.gateway_events SET processing_status='failed',last_error='attempts_exhausted',lease_id=NULL,lease_expires_at=NULL
      WHERE environment=v_env AND processing_status='pending' AND attempts>=8 AND (lease_expires_at IS NULL OR lease_expires_at<now());
    SELECT * INTO v_event FROM master_private.gateway_events WHERE environment=v_env AND processing_status='pending' AND retry_after<=now()
      AND (lease_expires_at IS NULL OR lease_expires_at<now()) ORDER BY received_at,event_id FOR UPDATE SKIP LOCKED LIMIT 1;
    IF NOT FOUND THEN RETURN jsonb_build_object('empty',true); END IF;
    v_lease:=gen_random_uuid();
    UPDATE master_private.gateway_events SET lease_id=v_lease,lease_expires_at=now()+interval '2 minutes',attempts=attempts+1 WHERE event_id=v_event.event_id;
    RETURN jsonb_build_object('empty',false,'event_id',v_event.event_id,'payment_id',v_event.external_payment_id,'lease_id',v_lease,'environment',v_env);
  ELSIF p_action IN ('apply','fail') THEN
    v_lease:=(p_payload->>'lease_id')::uuid;
    SELECT * INTO v_event FROM master_private.gateway_events WHERE event_id=p_payload->>'event_id' FOR UPDATE;
    IF NOT FOUND OR v_lease IS NULL OR v_event.lease_expires_at IS NULL OR v_event.processing_status<>'pending' OR v_event.lease_id IS DISTINCT FROM v_lease OR v_event.lease_expires_at<now() THEN
      RAISE EXCEPTION 'Reserva de evento expirada ou inválida.' USING ERRCODE='55000'; END IF;
    IF p_action='fail' THEN
      v_error:=left(coalesce(p_payload->>'error_code','provider_unavailable'),80);
      IF v_error !~ '^[a-z0-9_]+$' THEN v_error:='provider_error'; END IF;
      UPDATE master_private.gateway_events SET processing_status=CASE WHEN attempts>=8 THEN 'failed' ELSE 'pending' END,
        retry_after=now()+make_interval(secs=>least(3600,(power(2,least(attempts,10))*5)::integer)),last_error=v_error,lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
      RETURN jsonb_build_object('status',CASE WHEN v_event.attempts>=8 THEN 'failed' ELSE 'pending' END);
    END IF;
    SELECT * INTO v_charge FROM master_private.gateway_charges WHERE environment=v_event.environment
      AND (external_payment_id=v_event.external_payment_id OR (external_payment_id IS NULL AND external_reference=p_payload->>'external_reference')) FOR UPDATE;
    IF NOT FOUND OR v_charge.state='review' OR coalesce(p_payload->>'payment_id','') IS DISTINCT FROM v_event.external_payment_id
      OR p_payload->>'customer_id' IS DISTINCT FROM v_charge.external_customer_id
      OR p_payload->>'external_reference' IS DISTINCT FROM v_charge.external_reference
      OR (p_payload->>'amount_cents')::bigint IS DISTINCT FROM v_charge.amount_cents
      OR (p_payload->>'due_on')::date IS DISTINCT FROM v_charge.due_on THEN
      UPDATE master_private.gateway_events SET processing_status='failed',last_error='mismatched_or_unlinked_charge',lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
      RETURN jsonb_build_object('status','review');
    END IF;
    v_status:=coalesce(p_payload->>'provider_status','');
    UPDATE master_private.gateway_charges SET external_payment_id=v_event.external_payment_id,provider_status=left(v_status,80),updated_at=now(),
      state=CASE WHEN state IN ('issuing','ambiguous') THEN 'issued' ELSE state END WHERE id=v_charge.id;
    IF v_status IN ('REFUNDED','PARTIALLY_REFUNDED','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL','RECEIVED_IN_CASH_UNDONE') THEN
      UPDATE master_private.gateway_events SET processing_status='failed',last_error='financial_adjustment_requires_review',lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
      RETURN jsonb_build_object('status','review');
    END IF;
    IF v_status='RECEIVED' THEN
      IF v_event.environment='sandbox' AND NOT (SELECT allow_sandbox_posting FROM master_private.gateway_settings WHERE singleton) THEN
        UPDATE master_private.gateway_events SET processing_status='processed',processed_at=now(),last_error=NULL,lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
        RETURN jsonb_build_object('status','sandbox_observed');
      END IF;
      SELECT * INTO v_invoice FROM master_private.invoices WHERE id=v_charge.invoice_id FOR UPDATE;
      SELECT payment_id INTO v_payment FROM master_private.gateway_postings WHERE gateway_charge_id=v_charge.id;
      IF v_payment IS NULL THEN
        SELECT coalesce(sum(p.amount_cents-coalesce(a.refunds,0)),0) INTO v_amount FROM master_private.payments p
          LEFT JOIN (SELECT payment_id,sum(amount_cents) AS refunds FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id WHERE p.invoice_id=v_invoice.id;
        IF v_invoice.status<>'issued' OR v_amount<>0 THEN
          UPDATE master_private.gateway_events SET processing_status='failed',last_error='invoice_has_other_payments',lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
          RETURN jsonb_build_object('status','review');
        END IF;
        IF coalesce(p_payload->>'paid_on','') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(p_payload->>'method','') NOT IN ('pix','boleto','card','other') THEN
          UPDATE master_private.gateway_events SET processing_status='failed',last_error='payment_details_invalid',lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
          RETURN jsonb_build_object('status','review');
        END IF;
        INSERT INTO master_private.payments(invoice_id,amount_cents,paid_on,method,request_id,created_by,source)
          VALUES(v_invoice.id,v_charge.amount_cents,(p_payload->>'paid_on')::date,p_payload->>'method',gen_random_uuid(),NULL,'asaas') RETURNING id INTO v_payment;
        INSERT INTO master_private.gateway_postings(gateway_charge_id,payment_id) VALUES(v_charge.id,v_payment);
        UPDATE master_private.invoices SET status='paid' WHERE id=v_invoice.id;
        PERFORM master_private.log_event(NULL,'gateway.payment_received','payment',v_payment,v_invoice.organization_id,NULL,jsonb_build_object('invoice_id',v_invoice.id,'amount_cents',v_charge.amount_cents,'environment',v_event.environment));
      END IF;
    END IF;
    UPDATE master_private.gateway_events SET processing_status='processed',processed_at=now(),last_error=NULL,lease_id=NULL,lease_expires_at=NULL WHERE event_id=v_event.event_id;
    RETURN jsonb_build_object('status','processed');
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;

-- Authorized company administrators can open their own outstanding production charges.
CREATE FUNCTION public.client_gateway_links(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid:=auth.uid(); v_links jsonb;
BEGIN
  IF v_user IS NULL OR NOT EXISTS(SELECT 1 FROM public.organization_memberships
    WHERE organization_id=p_organization_id AND user_id=v_user AND ativo AND role IN ('owner','admin')) THEN
    RAISE EXCEPTION 'Acesso à assinatura não autorizado.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_object_agg(i.id::text,g.invoice_url),'{}'::jsonb) INTO v_links
    FROM master_private.invoices i
    JOIN master_private.gateway_charges g ON g.invoice_id=i.id AND g.organization_id=i.organization_id
    WHERE i.organization_id=p_organization_id AND i.status='issued'
      AND g.environment='production' AND g.state='issued' AND g.provider_status IN ('PENDING','OVERDUE')
      AND g.invoice_url ~* '^https://([a-z0-9-]+[.])*asaas[.]com/'
      AND g.invoice_url !~* '^https://sandbox[.]asaas[.]com/' AND length(g.invoice_url)<=1000;
  RETURN v_links;
END;
$$;
REVOKE ALL ON FUNCTION public.client_gateway_links(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.client_gateway_links(uuid) TO authenticated;
