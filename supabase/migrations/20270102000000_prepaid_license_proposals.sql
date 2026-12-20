-- Isolated proposals only. No invoice, subscription, payment or entitlement is changed.
CREATE SCHEMA IF NOT EXISTS license_private;
REVOKE ALL ON SCHEMA license_private FROM PUBLIC, anon, authenticated;

CREATE TABLE license_private.proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents > 0),
  monthly_total_cents bigint NOT NULL CHECK (monthly_total_cents = quantity::bigint * unit_price_cents),
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'accepted', 'cancelled')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  accepted_at timestamptz,
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  UNIQUE (organization_id, request_id),
  CHECK ((status = 'accepted' AND accepted_by IS NOT NULL AND accepted_at IS NOT NULL)
      OR (status <> 'accepted' AND accepted_by IS NULL AND accepted_at IS NULL)),
  CHECK ((status = 'cancelled' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL)
      OR (status <> 'cancelled' AND cancelled_by IS NULL AND cancelled_at IS NULL))
);
ALTER TABLE license_private.proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON license_private.proposals FROM PUBLIC, anon, authenticated;

-- Caller supplies neither price nor actor. The key is scoped to the tenant;
-- retries with different quantities fail instead of returning another order.
CREATE FUNCTION public.license_proposals(p_action text, p_organization_id uuid, p_request_id uuid DEFAULT NULL, p_quantity integer DEFAULT NULL, p_proposal_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, license_private AS $$
DECLARE
  actor uuid := auth.uid();
  proposal license_private.proposals%ROWTYPE;
  result jsonb;
BEGIN
  IF actor IS NULL OR p_organization_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.organization_memberships m
    JOIN public.organizations o ON o.id = m.organization_id
    WHERE m.organization_id = p_organization_id AND m.user_id = actor
      AND m.ativo AND m.role IN ('owner', 'admin') AND lower(o.status) IN ('active', 'ativa')
  ) THEN
    RAISE EXCEPTION 'Organização indisponível ou acesso negado.' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'create' THEN
    IF p_request_id IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000000 OR p_proposal_id IS NOT NULL THEN
      RAISE EXCEPTION 'Dados da proposta inválidos.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO license_private.proposals (organization_id, request_id, quantity, unit_price_cents, monthly_total_cents, created_by)
    VALUES (p_organization_id, p_request_id, p_quantity, 699, p_quantity::bigint * 699, actor)
    ON CONFLICT (organization_id, request_id) DO NOTHING;
    SELECT * INTO STRICT proposal FROM license_private.proposals WHERE organization_id = p_organization_id AND request_id = p_request_id;
    IF proposal.quantity <> p_quantity THEN
      RAISE EXCEPTION 'Chave de solicitação já usada com outra quantidade.' USING ERRCODE = '22023';
    END IF;
    RETURN to_jsonb(proposal);
  ELSIF p_action = 'list' THEN
    IF p_request_id IS NOT NULL OR p_quantity IS NOT NULL OR p_proposal_id IS NOT NULL THEN
      RAISE EXCEPTION 'Dados da consulta inválidos.' USING ERRCODE = '22023';
    END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC, p.id), '[]'::jsonb) INTO result
      FROM (SELECT * FROM license_private.proposals WHERE organization_id = p_organization_id ORDER BY created_at DESC, id LIMIT 100) p;
    RETURN result;
  ELSIF p_action IN ('accept', 'cancel') THEN
    IF p_proposal_id IS NULL OR p_request_id IS NOT NULL OR p_quantity IS NOT NULL THEN
      RAISE EXCEPTION 'Dados da operação inválidos.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO proposal FROM license_private.proposals WHERE id = p_proposal_id AND organization_id = p_organization_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Proposta não encontrada.' USING ERRCODE = '22023'; END IF;
    IF proposal.status = (CASE p_action WHEN 'accept' THEN 'accepted' ELSE 'cancelled' END) THEN RETURN to_jsonb(proposal); END IF;
    IF proposal.status <> 'proposed' THEN RAISE EXCEPTION 'Transição de proposta inválida.' USING ERRCODE = '55000'; END IF;
    UPDATE license_private.proposals SET
      status = CASE p_action WHEN 'accept' THEN 'accepted' ELSE 'cancelled' END,
      accepted_by = CASE WHEN p_action = 'accept' THEN actor END,
      accepted_at = CASE WHEN p_action = 'accept' THEN now() END,
      cancelled_by = CASE WHEN p_action = 'cancel' THEN actor END,
      cancelled_at = CASE WHEN p_action = 'cancel' THEN now() END
    WHERE id = proposal.id RETURNING * INTO proposal;
    RETURN to_jsonb(proposal);
  END IF;
  RAISE EXCEPTION 'Operação desconhecida.' USING ERRCODE = '22023';
END $$;
REVOKE ALL ON FUNCTION public.license_proposals(text, uuid, uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.license_proposals(text, uuid, uuid, integer, uuid) TO authenticated;
