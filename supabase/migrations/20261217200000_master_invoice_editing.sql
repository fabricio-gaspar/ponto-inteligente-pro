-- Only untouched manual invoices can be changed. Provider, coupon, payment,
-- and automated billing history must remain internally consistent.
CREATE FUNCTION master_private.invoice_management_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; v_invoice_id uuid; invoice master_private.invoices%ROWTYPE; result jsonb; expected jsonb;
  description_value text; reason_value text; amount bigint; due_value date;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='editable' THEN
    actor:=master_private.require_permission('billing.read');
    IF jsonb_typeof(p_payload->'invoice_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'invoice_ids')>25 THEN
      RAISE EXCEPTION 'Lista de faturas inválida.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_agg(i.id),'[]'::jsonb) INTO result FROM master_private.invoices i
      WHERE i.id IN (SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'invoice_ids'))
        AND i.source='manual' AND i.status='issued'
        AND NOT EXISTS(SELECT 1 FROM master_private.payments WHERE invoice_id=i.id)
        AND NOT EXISTS(SELECT 1 FROM master_private.coupon_redemptions WHERE invoice_id=i.id)
        AND NOT EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE invoice_id=i.id)
        AND NOT EXISTS(SELECT 1 FROM master_private.billing_cycles WHERE invoice_id=i.id);
    RETURN jsonb_build_object('invoice_ids',result);
  ELSIF p_action='edit' THEN
    actor:=master_private.require_permission('billing.write'); v_invoice_id:=(p_payload->>'invoice_id')::uuid;
    SELECT * INTO invoice FROM master_private.invoices WHERE id=v_invoice_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='22023'; END IF;
    IF invoice.source<>'manual' OR invoice.status<>'issued'
      OR EXISTS(SELECT 1 FROM master_private.payments WHERE master_private.payments.invoice_id=invoice.id)
      OR EXISTS(SELECT 1 FROM master_private.coupon_redemptions WHERE master_private.coupon_redemptions.invoice_id=invoice.id)
      OR EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE master_private.gateway_charges.invoice_id=invoice.id)
      OR EXISTS(SELECT 1 FROM master_private.billing_cycles WHERE master_private.billing_cycles.invoice_id=invoice.id) THEN
      RAISE EXCEPTION 'Somente faturas manuais sem pagamentos, cupons ou cobranças podem ser editadas.' USING ERRCODE='55000'; END IF;
    expected:=jsonb_build_object('organization_id',invoice.organization_id,'description',invoice.description,'amount_cents',invoice.amount_cents,'due_on',invoice.due_on);
    IF expected IS DISTINCT FROM p_payload->'expected' THEN RAISE EXCEPTION 'A fatura foi alterada. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    description_value:=btrim(coalesce(p_payload->>'description','')); reason_value:=btrim(coalesce(p_payload->>'reason',''));
    amount:=(p_payload->>'amount_cents')::bigint; due_value:=(p_payload->>'due_on')::date;
    IF length(description_value) NOT BETWEEN 2 AND 250 OR length(reason_value) NOT BETWEEN 5 AND 500
      OR amount IS NULL OR amount NOT BETWEEN 1 AND 99999999999999 OR due_value IS NULL THEN
      RAISE EXCEPTION 'Informe descrição, motivo, vencimento e valor válidos.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.invoices SET description=description_value,amount_cents=amount,due_on=due_value WHERE id=invoice.id;
    PERFORM master_private.log_event(actor,'invoice.edited','invoice',invoice.id,invoice.organization_id,expected,
      jsonb_build_object('description',description_value,'amount_cents',amount,'due_on',due_value,'reason',reason_value));
    RETURN jsonb_build_object('id',invoice.id);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_invoice_management(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.invoice_management_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.invoice_management_api(text,jsonb),public.master_invoice_management(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.invoice_management_api(text,jsonb),public.master_invoice_management(text,jsonb) TO authenticated;
