-- Estimates only: these dates are supplied for scenario analysis, not proven
-- contract terms or paid coverage. No invoice, payment or capacity is changed.
CREATE FUNCTION public.prepaid_cycle_estimate(
  p_organization_id uuid,
  p_proposal_id uuid,
  p_cycle_start date,
  p_kind text,
  p_extra_quantity integer DEFAULT NULL,
  p_effective_on date DEFAULT NULL,
  p_assumed_contract_start date DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  proposal license_private.proposals%ROWTYPE;
  months_from_anchor integer;
  expected_start date;
  cycle_end date;
  effective_on date;
  total_days integer;
  remaining_days integer;
  quantity integer;
  numerator bigint;
  amount_cents bigint;
  renewal_on date;
  renewal jsonb := NULL;
BEGIN
  IF actor IS NULL OR p_organization_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.organization_memberships m JOIN public.organizations o ON o.id = m.organization_id
    WHERE m.organization_id = p_organization_id AND m.user_id = actor AND m.ativo
      AND m.role IN ('owner','admin') AND lower(o.status) IN ('active','ativa')
  ) THEN RAISE EXCEPTION 'Organização indisponível ou acesso negado.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO proposal FROM license_private.proposals WHERE id = p_proposal_id AND organization_id = p_organization_id;
  IF NOT FOUND OR proposal.status NOT IN ('proposed','accepted') OR proposal.unit_price_cents <> 699 THEN
    RAISE EXCEPTION 'Proposta indisponível.' USING ERRCODE = '22023';
  END IF;
  IF p_assumed_contract_start IS NULL OR NOT isfinite(p_assumed_contract_start)
    OR p_assumed_contract_start < DATE '0001-01-01' OR p_assumed_contract_start > DATE '9998-12-31' THEN
    RAISE EXCEPTION 'Data hipotética do contrato inválida.' USING ERRCODE = '22023';
  END IF;
  IF p_cycle_start IS NULL OR NOT isfinite(p_cycle_start) OR p_cycle_start < p_assumed_contract_start
    OR p_cycle_start > DATE '9998-12-31'
    OR p_kind IS NULL OR p_kind NOT IN ('monthly','additional') THEN
    RAISE EXCEPTION 'Ciclo ou tipo de estimativa inválido.' USING ERRCODE = '22023';
  END IF;
  -- Compute both boundaries independently from the original anchor. Adding a
  -- month to a clamped February boundary would silently change a 29/30/31 anchor.
  months_from_anchor := (extract(year FROM p_cycle_start)::integer - extract(year FROM p_assumed_contract_start)::integer) * 12
    + extract(month FROM p_cycle_start)::integer - extract(month FROM p_assumed_contract_start)::integer;
  expected_start := (p_assumed_contract_start + make_interval(months => months_from_anchor))::date;
  IF p_cycle_start <> expected_start THEN
    RAISE EXCEPTION 'Início do ciclo incompatível com a data de contratação.' USING ERRCODE = '22023';
  END IF;
  cycle_end := (p_assumed_contract_start + make_interval(months => months_from_anchor + 1))::date;
  IF p_kind = 'monthly' THEN
    IF p_extra_quantity IS NOT NULL OR p_effective_on IS NOT NULL THEN
      RAISE EXCEPTION 'Dados da estimativa mensal inválidos.' USING ERRCODE = '22023';
    END IF;
    quantity := proposal.quantity;
    effective_on := p_cycle_start;
  ELSE
    IF p_extra_quantity IS NULL OR p_extra_quantity NOT BETWEEN 1 AND 1000000
      OR p_effective_on IS NULL OR NOT isfinite(p_effective_on)
      OR p_effective_on < p_cycle_start OR p_effective_on >= cycle_end THEN
      RAISE EXCEPTION 'Dados do acréscimo inválidos.' USING ERRCODE = '22023';
    END IF;
    quantity := p_extra_quantity;
    effective_on := p_effective_on;
  END IF;
  total_days := cycle_end - p_cycle_start;
  remaining_days := cycle_end - effective_on;
  numerator := quantity::bigint * proposal.unit_price_cents * remaining_days;
  -- Half a cent rounds up, once for the total, using integer arithmetic.
  amount_cents := (2 * numerator + total_days) / (2 * total_days);
  renewal_on := (p_assumed_contract_start + interval '12 months')::date;
  renewal := jsonb_build_object('assumed_contract_start',p_assumed_contract_start,'renewal_on',renewal_on,
    'notice_on',renewal_on - 30,'notice_days',30,'notice_channel','email');
  RETURN jsonb_build_object('estimate_only',true,'proposal_id',proposal.id,'kind',p_kind,
    'cycle_start',p_cycle_start,'cycle_end_exclusive',cycle_end,'effective_on',effective_on,
    'cycle_days',total_days,'remaining_days',remaining_days,'quantity',quantity,
    'unit_price_cents',proposal.unit_price_cents,'amount_cents',amount_cents,
    'rounding','half_up_total_cents','renewal_scenario',renewal);
END $$;
REVOKE ALL ON FUNCTION public.prepaid_cycle_estimate(uuid,uuid,date,text,integer,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepaid_cycle_estimate(uuid,uuid,date,text,integer,date,date) TO authenticated;
