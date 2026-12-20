-- Link a proposal before the version is offered. This is an evidence association,
-- not an assertion of legal validity or permission to activate capacity.
CREATE TABLE license_private.contract_links (
  proposal_id uuid PRIMARY KEY REFERENCES license_private.proposals(id) ON DELETE RESTRICT,
  version_id uuid NOT NULL UNIQUE REFERENCES master_private.contract_versions(id) ON DELETE RESTRICT,
  linked_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  linked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE license_private.contract_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON license_private.contract_links FROM PUBLIC, anon, authenticated;

-- A matching block establishes that these commercial facts were included in the
-- offered text. It cannot detect conflicting clauses elsewhere in that text.
CREATE FUNCTION license_private.proposal_contract_block(p license_private.proposals)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT format(E'Proposta de licenças: %s\nQuantidade: %s\nPreço por licença/mês: R$ 6,99\nTotal mensal: %s centavos\nPagamento antecipado.\nPrazo: 12 meses, cancelável sem multa.\nCiclo mensal a partir do dia da contratação; na ausência do dia, usar o último dia do mês e preservar a âncora.\nAcréscimos no ciclo: cobrança proporcional aos dias restantes.\nRenovação automática após 12 meses, com aviso prévio por e-mail 30 dias antes.',
    p.id, p.quantity, p.monthly_total_cents);
$$;
REVOKE ALL ON FUNCTION license_private.proposal_contract_block(license_private.proposals) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.prepaid_contract_link(p_action text, p_proposal_id uuid, p_version_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid;
  proposal license_private.proposals%ROWTYPE;
  version master_private.contract_versions%ROWTYPE;
  contract_org uuid;
  link license_private.contract_links%ROWTYPE;
  acceptance master_private.contract_acceptances%ROWTYPE;
  result jsonb;
BEGIN
  actor := master_private.require_permission(CASE WHEN p_action = 'link' THEN 'contracts.write' ELSE 'contracts.read' END);
  IF p_action IS NULL OR p_action NOT IN ('link','get') OR p_proposal_id IS NULL
    OR (p_action = 'link' AND p_version_id IS NULL) OR (p_action = 'get' AND p_version_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Dados da operação inválidos.' USING ERRCODE = '22023';
  END IF;
  IF p_action = 'get' THEN PERFORM master_private.require_permission('billing.read'); END IF;
  SELECT * INTO proposal FROM license_private.proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposta não encontrada.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO link FROM license_private.contract_links WHERE proposal_id = proposal.id;
  IF p_action = 'link' THEN
    IF link.proposal_id IS NOT NULL THEN
      IF link.version_id <> p_version_id THEN RAISE EXCEPTION 'Proposta já vinculada a outra versão.' USING ERRCODE = '23505'; END IF;
    ELSE
      SELECT v.* INTO version FROM master_private.contract_versions v WHERE v.id = p_version_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Versão contratual indisponível.' USING ERRCODE = '22023'; END IF;
      SELECT c.organization_id INTO contract_org FROM master_private.contracts c WHERE c.id = version.contract_id;
      IF proposal.status <> 'accepted' OR proposal.unit_price_cents <> 699
        OR contract_org IS DISTINCT FROM proposal.organization_id OR version.status <> 'draft'
        OR version.content_hash IS DISTINCT FROM encode(sha256(convert_to(version.content,'UTF8')),'hex')
        OR position(license_private.proposal_contract_block(proposal) IN version.content) = 0
        OR EXISTS (SELECT 1 FROM master_private.contract_acceptances a WHERE a.version_id = version.id) THEN
        RAISE EXCEPTION 'Proposta ou versão contratual indisponível para vínculo.' USING ERRCODE = '22023';
      END IF;
      INSERT INTO license_private.contract_links(proposal_id,version_id,linked_by)
      VALUES(proposal.id,version.id,actor) RETURNING * INTO link;
      PERFORM master_private.log_event(actor,'prepaid.contract_linked','contract_version',version.id,
        proposal.organization_id,NULL,jsonb_build_object('proposal_id',proposal.id,'content_hash',version.content_hash));
    END IF;
  END IF;
  result := jsonb_build_object('proposal_id',proposal.id,'commercial_block',license_private.proposal_contract_block(proposal),
    'linked',link.proposal_id IS NOT NULL);
  IF link.proposal_id IS NULL THEN RETURN result; END IF;
  SELECT v.* INTO STRICT version FROM master_private.contract_versions v WHERE v.id = link.version_id;
  SELECT a.* INTO acceptance FROM master_private.contract_acceptances a
    JOIN master_private.contracts c ON c.id = version.contract_id
    WHERE a.version_id = version.id AND a.organization_id = proposal.organization_id
      AND c.organization_id = proposal.organization_id AND a.content_hash = version.content_hash
      AND version.status = 'accepted' AND version.offered_at >= link.linked_at
      AND a.accepted_at >= link.linked_at;
  result := result || jsonb_build_object('version_id',version.id,'version_status',version.status,
    'content_hash',version.content_hash,'linked_at',link.linked_at,
    'acceptance',CASE WHEN acceptance.id IS NULL THEN NULL ELSE jsonb_build_object('id',acceptance.id,
      'accepted_by',acceptance.accepted_by,'accepted_at',acceptance.accepted_at) END);
  IF p_action = 'get' THEN
    result := result || jsonb_build_object('invoice',public.prepaid_invoice_link('get',proposal.id));
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.prepaid_contract_link(text,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepaid_contract_link(text,uuid,uuid) TO authenticated;
