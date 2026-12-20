-- This association is evidence for review, not a contract or entitlement.
-- It neither issues invoices/charges nor activates a subscription.
CREATE TABLE license_private.invoice_links (
  proposal_id uuid PRIMARY KEY REFERENCES license_private.proposals(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL UNIQUE REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  linked_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  linked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE license_private.invoice_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON license_private.invoice_links FROM PUBLIC, anon, authenticated;

CREATE FUNCTION license_private.protect_linked_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM license_private.invoice_links WHERE invoice_id = OLD.id) THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Fatura vinculada a proposta não pode ser excluída.' USING ERRCODE = '55000';
    END IF;
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
      OR NEW.due_on IS DISTINCT FROM OLD.due_on OR NEW.description IS DISTINCT FROM OLD.description THEN
      RAISE EXCEPTION 'Dados de fatura vinculada a proposta não podem ser alterados.' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER prepaid_invoice_immutable BEFORE UPDATE OR DELETE ON master_private.invoices
FOR EACH ROW EXECUTE FUNCTION license_private.protect_linked_invoice();

CREATE FUNCTION public.prepaid_invoice_link(p_action text, p_proposal_id uuid, p_invoice_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid;
  proposal license_private.proposals%ROWTYPE;
  invoice master_private.invoices%ROWTYPE;
  link license_private.invoice_links%ROWTYPE;
  evidence jsonb;
BEGIN
  actor := master_private.require_permission(CASE WHEN p_action = 'link' THEN 'billing.write' ELSE 'billing.read' END);
  IF p_proposal_id IS NULL OR p_action IS NULL OR p_action NOT IN ('link', 'get') OR (p_action = 'get' AND p_invoice_id IS NOT NULL)
     OR (p_action = 'link' AND p_invoice_id IS NULL) THEN
    RAISE EXCEPTION 'Dados da operação inválidos.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO proposal FROM license_private.proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposta não encontrada.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO link FROM license_private.invoice_links WHERE proposal_id = proposal.id;
  IF p_action = 'link' THEN
    IF link.proposal_id IS NOT NULL THEN
      IF link.invoice_id <> p_invoice_id THEN RAISE EXCEPTION 'Proposta já vinculada a outra fatura.' USING ERRCODE = '23505'; END IF;
    ELSE
      SELECT * INTO invoice FROM master_private.invoices WHERE id = p_invoice_id FOR UPDATE;
      IF NOT FOUND OR proposal.status <> 'accepted' OR invoice.organization_id <> proposal.organization_id
        OR invoice.amount_cents <> proposal.monthly_total_cents OR invoice.status <> 'issued' OR invoice.source <> 'manual'
        OR EXISTS (SELECT 1 FROM master_private.payments WHERE invoice_id = p_invoice_id)
        OR EXISTS (SELECT 1 FROM master_private.gateway_charges WHERE invoice_id = p_invoice_id)
        OR EXISTS (SELECT 1 FROM master_private.coupon_redemptions WHERE invoice_id = p_invoice_id)
        OR EXISTS (SELECT 1 FROM master_private.billing_cycles WHERE invoice_id = p_invoice_id) THEN
        RAISE EXCEPTION 'Proposta ou fatura indisponível para vínculo.' USING ERRCODE = '22023';
      END IF;
      INSERT INTO license_private.invoice_links(proposal_id, invoice_id, linked_by)
      VALUES (proposal.id, invoice.id, actor) RETURNING * INTO link;
      PERFORM master_private.log_event(actor, 'prepaid.invoice_linked', 'invoice', invoice.id,
        proposal.organization_id, NULL, jsonb_build_object('proposal_id', proposal.id));
    END IF;
  END IF;
  IF link.proposal_id IS NULL THEN RETURN jsonb_build_object('linked', false); END IF;
  SELECT * INTO STRICT invoice FROM master_private.invoices WHERE id = link.invoice_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'environment', c.environment, 'charge_state', c.state, 'provider_status', c.provider_status,
    'payment_id', p.id, 'amount_cents', p.amount_cents, 'paid_on', p.paid_on,
    'adjusted_cents', coalesce((SELECT sum(a.amount_cents) FROM master_private.payment_adjustments a WHERE a.payment_id = p.id), 0)
  ) ORDER BY c.created_at), '[]'::jsonb) INTO evidence
  FROM master_private.gateway_charges c
  JOIN master_private.gateway_postings gp ON gp.gateway_charge_id = c.id
  JOIN master_private.payments p ON p.id = gp.payment_id AND p.invoice_id = invoice.id AND p.source = 'asaas'
  WHERE c.invoice_id = invoice.id AND c.organization_id = proposal.organization_id AND c.amount_cents = proposal.monthly_total_cents;
  RETURN jsonb_build_object('linked', true, 'proposal_id', proposal.id, 'invoice_id', invoice.id,
    'invoice_status', invoice.status, 'linked_at', link.linked_at, 'asaas_postings', evidence);
END $$;
REVOKE ALL ON FUNCTION public.prepaid_invoice_link(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepaid_invoice_link(text, uuid, uuid) TO authenticated;
