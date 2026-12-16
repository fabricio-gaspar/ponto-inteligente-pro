-- Provider state is kept private; one internal invoice has at most one Asaas
-- charge per environment. An uncertain POST is never automatically repeated.
CREATE TABLE master_private.gateway_customers (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  environment text NOT NULL CHECK(environment IN ('sandbox','production')),
  external_customer_id text NOT NULL CHECK(external_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  linked_by uuid NOT NULL REFERENCES auth.users(id),
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,environment),
  UNIQUE(environment,external_customer_id)
);
CREATE TABLE master_private.gateway_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  environment text NOT NULL CHECK(environment IN ('sandbox','production')),
  external_reference text NOT NULL,
  external_customer_id text NOT NULL,
  external_payment_id text,
  billing_type text NOT NULL CHECK(billing_type IN ('PIX','BOLETO','UNDEFINED')),
  amount_cents bigint NOT NULL CHECK(amount_cents>0),
  due_on date NOT NULL,
  state text NOT NULL CHECK(state IN ('issuing','issued','ambiguous','review')),
  provider_status text,
  invoice_url text CHECK(invoice_url IS NULL OR length(invoice_url)<=1000),
  request_id uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(invoice_id,environment),UNIQUE(environment,external_reference),UNIQUE(environment,external_payment_id)
);
CREATE TABLE master_private.gateway_postings (
  gateway_charge_id uuid PRIMARY KEY REFERENCES master_private.gateway_charges(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL UNIQUE REFERENCES master_private.payments(id) ON DELETE RESTRICT,
  posted_at timestamptz NOT NULL DEFAULT now()
);
-- An operator can enable this only in an explicitly isolated test database.
-- The default prevents sandbox events from settling real invoices.
CREATE TABLE master_private.gateway_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  allow_sandbox_posting boolean NOT NULL DEFAULT false
);
INSERT INTO master_private.gateway_settings DEFAULT VALUES;
ALTER TABLE master_private.gateway_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.gateway_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.gateway_postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.gateway_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.gateway_customers,master_private.gateway_charges,master_private.gateway_postings,master_private.gateway_settings FROM PUBLIC,anon,authenticated;
ALTER TABLE master_private.payments ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE master_private.payments ADD COLUMN source text NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','asaas'));
ALTER TABLE master_private.audit_events ALTER COLUMN actor_id DROP NOT NULL;
CREATE FUNCTION master_private.protect_gateway_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_TABLE_NAME='invoices' THEN
    IF NEW.status='cancelled' AND OLD.status<>'cancelled' AND EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE invoice_id=NEW.id) THEN
      RAISE EXCEPTION 'Esta fatura possui operação no Asaas; verifique e cancele a cobrança externa antes de cancelar a fatura interna.' USING ERRCODE='55000'; END IF;
  ELSIF NEW.source='manual' AND EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE invoice_id=NEW.invoice_id) THEN
    RAISE EXCEPTION 'Esta fatura possui operação no Asaas; utilize a conciliação para evitar duplicidade.' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_guard_gateway_invoice BEFORE UPDATE OF status ON master_private.invoices FOR EACH ROW EXECUTE FUNCTION master_private.protect_gateway_invoice();
CREATE TRIGGER master_guard_gateway_manual_payment BEFORE INSERT ON master_private.payments FOR EACH ROW EXECUTE FUNCTION master_private.protect_gateway_invoice();
ALTER TABLE master_private.gateway_events ADD COLUMN environment text NOT NULL DEFAULT 'sandbox' CHECK(environment IN ('sandbox','production'));
ALTER TABLE master_private.gateway_events ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0);
ALTER TABLE master_private.gateway_events ADD COLUMN retry_after timestamptz NOT NULL DEFAULT now();
ALTER TABLE master_private.gateway_events ADD COLUMN lease_id uuid;
ALTER TABLE master_private.gateway_events ADD COLUMN lease_expires_at timestamptz;
ALTER TABLE master_private.gateway_events ADD COLUMN last_error text;
ALTER TABLE master_private.gateway_events ADD COLUMN processed_at timestamptz;

CREATE FUNCTION master_private.gateway_user_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid; v_org uuid; v_invoice uuid; v_request uuid; v_reason text; v_env text; v_customer text;
  v_type text; v_id uuid; v_existing master_private.gateway_charges%ROWTYPE; v_row master_private.invoices%ROWTYPE;
  v_paid bigint; v_result jsonb; v_event master_private.gateway_events%ROWTYPE;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='link_customer' THEN
    v_actor:=master_private.require_permission('integrations.manage');v_org:=(p_payload->>'organization_id')::uuid;
    v_env:=coalesce(p_payload->>'environment','');v_customer:=btrim(coalesce(p_payload->>'external_customer_id',''));v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF v_org IS NULL OR v_env NOT IN ('sandbox','production') OR v_customer !~ '^cus_[A-Za-z0-9]+$' OR length(v_reason) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Vínculo de cobrança inválido.' USING ERRCODE='22023'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('gateway-customer:'||v_org::text||':'||v_env,0));
    IF EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE organization_id=v_org AND environment=v_env) THEN
      RAISE EXCEPTION 'Há cobranças vinculadas; a troca exige revisão manual.' USING ERRCODE='55000'; END IF;
    INSERT INTO master_private.gateway_customers(organization_id,environment,external_customer_id,linked_by)
      VALUES(v_org,v_env,v_customer,v_actor) ON CONFLICT(organization_id,environment) DO UPDATE
      SET external_customer_id=excluded.external_customer_id,linked_by=v_actor,linked_at=now();
    PERFORM master_private.log_event(v_actor,'gateway.customer_linked','organization',v_org,v_org,NULL,jsonb_build_object('environment',v_env,'reason',v_reason));
    RETURN jsonb_build_object('organization_id',v_org);
  ELSIF p_action='customers' THEN
    v_actor:=master_private.require_permission('integrations.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.organization_name),'[]'::jsonb) INTO v_result FROM (
      SELECT g.organization_id,o.nome AS organization_name,g.environment,g.external_customer_id,g.linked_at
      FROM master_private.gateway_customers g JOIN public.organizations o ON o.id=g.organization_id ORDER BY o.nome LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='events' THEN
    v_actor:=master_private.require_permission('integrations.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.received_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT event_id,event_type,environment,processing_status,attempts,retry_after,last_error,received_at
      FROM master_private.gateway_events ORDER BY received_at DESC LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result,'pending',(SELECT count(*) FROM master_private.gateway_events WHERE processing_status='pending'));
  ELSIF p_action='charge' THEN
    v_actor:=master_private.require_permission('billing.read');v_invoice:=(p_payload->>'invoice_id')::uuid;
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT id,environment,external_payment_id,state,provider_status,invoice_url,created_at FROM master_private.gateway_charges WHERE invoice_id=v_invoice ORDER BY created_at DESC) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='reconcile_prepare' THEN
    v_actor:=master_private.require_permission('billing.write');v_id:=(p_payload->>'charge_id')::uuid;
    SELECT * INTO v_existing FROM master_private.gateway_charges WHERE id=v_id;
    IF NOT FOUND OR v_existing.state='review' THEN RAISE EXCEPTION 'Cobrança indisponível para consulta automática.' USING ERRCODE='22023'; END IF;
    RETURN jsonb_build_object('id',v_existing.id,'environment',v_existing.environment,'external_reference',v_existing.external_reference,'state',v_existing.state);
  ELSIF p_action='prepare' THEN
    v_actor:=master_private.require_permission('billing.write');v_invoice:=(p_payload->>'invoice_id')::uuid;v_env:=coalesce(p_payload->>'environment','');
    IF v_env NOT IN ('sandbox','production') THEN RAISE EXCEPTION 'Ambiente inválido.' USING ERRCODE='22023'; END IF;
    SELECT jsonb_build_object('invoice_id',i.id,'organization_id',i.organization_id,'customer_id',g.external_customer_id)
      INTO v_result FROM master_private.invoices i JOIN master_private.gateway_customers g ON g.organization_id=i.organization_id AND g.environment=v_env WHERE i.id=v_invoice;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Fatura ou vínculo do cliente não encontrado.' USING ERRCODE='22023'; END IF;
    RETURN v_result;
  ELSIF p_action='reserve' THEN
    v_actor:=master_private.require_permission('billing.write');v_invoice:=(p_payload->>'invoice_id')::uuid;
    v_request:=(p_payload->>'request_id')::uuid;v_env:=coalesce(p_payload->>'environment','');v_type:=coalesce(p_payload->>'billing_type','');
    IF v_invoice IS NULL OR v_request IS NULL OR v_env NOT IN ('sandbox','production') OR v_type NOT IN ('PIX','BOLETO','UNDEFINED') THEN RAISE EXCEPTION 'Dados da cobrança inválidos.' USING ERRCODE='22023'; END IF;
    IF v_env='sandbox' AND NOT (SELECT allow_sandbox_posting FROM master_private.gateway_settings WHERE singleton) THEN
      RAISE EXCEPTION 'Cobranças Sandbox exigem banco isolado de testes explicitamente habilitado.' USING ERRCODE='55000'; END IF;
    SELECT * INTO v_row FROM master_private.invoices WHERE id=v_invoice FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_existing FROM master_private.gateway_charges WHERE invoice_id=v_invoice AND environment=v_env;
    IF FOUND THEN
      IF v_existing.request_id<>v_request OR v_existing.billing_type<>v_type THEN RAISE EXCEPTION 'Esta fatura já possui uma operação no ambiente informado.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_existing.id,'state',v_existing.state,'replayed',true);
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('gateway-customer:'||v_row.organization_id::text||':'||v_env,0));
    SELECT external_customer_id INTO v_customer FROM master_private.gateway_customers WHERE organization_id=v_row.organization_id AND environment=v_env;
    IF v_customer IS NULL THEN RAISE EXCEPTION 'Vincule primeiro o cliente no ambiente selecionado.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(sum(p.amount_cents-coalesce(a.refunds,0)),0) INTO v_paid FROM master_private.payments p
      LEFT JOIN (SELECT payment_id,sum(amount_cents) AS refunds FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id WHERE p.invoice_id=v_invoice;
    IF v_row.status<>'issued' OR v_paid<>0 THEN RAISE EXCEPTION 'Somente faturas abertas sem pagamentos podem gerar uma cobrança.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.gateway_charges(invoice_id,organization_id,environment,external_reference,external_customer_id,billing_type,amount_cents,due_on,state,request_id,created_by)
      VALUES(v_invoice,v_row.organization_id,v_env,'wf-ponto-invoice:'||v_invoice::text,v_customer,v_type,v_row.amount_cents,v_row.due_on,'issuing',v_request,v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'gateway.charge_reserved','invoice',v_invoice,v_row.organization_id,NULL,jsonb_build_object('environment',v_env,'billing_type',v_type));
    RETURN jsonb_build_object('id',v_id,'state','issuing','replayed',false,'customer_id',v_customer,'external_reference','wf-ponto-invoice:'||v_invoice::text,
      'amount_cents',v_row.amount_cents,'due_on',v_row.due_on,'billing_type',v_type);
  ELSIF p_action='requeue' THEN
    v_actor:=master_private.require_permission('integrations.manage');v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF length(v_reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe o motivo do reprocessamento.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_event FROM master_private.gateway_events WHERE event_id=p_payload->>'event_id' FOR UPDATE;
    IF NOT FOUND OR v_event.processing_status<>'failed' THEN RAISE EXCEPTION 'Evento não disponível para reprocessamento.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.gateway_events SET processing_status='pending',attempts=0,retry_after=now(),lease_id=NULL,lease_expires_at=NULL,last_error=NULL WHERE event_id=v_event.event_id;
    PERFORM master_private.log_event(v_actor,'gateway.event_requeued','gateway_event',NULL,NULL,NULL,jsonb_build_object('event_id',v_event.event_id,'reason',v_reason));
    RETURN jsonb_build_object('id',v_event.event_id);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_gateway(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.gateway_user_api(p_action,p_payload); $$;

CREATE FUNCTION master_private.gateway_service_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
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
    IF v_status<>'issued' OR coalesce(p_payload->>'payment_id','') !~ '^pay_[A-Za-z0-9]+$'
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
CREATE FUNCTION public.master_gateway_service(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.gateway_service_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.gateway_user_api(text,jsonb),master_private.gateway_service_api(text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION master_private.protect_gateway_invoice() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.master_gateway(text,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.master_gateway_service(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.gateway_user_api(text,jsonb),public.master_gateway(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION master_private.gateway_service_api(text,jsonb),public.master_gateway_service(text,jsonb) TO service_role;
