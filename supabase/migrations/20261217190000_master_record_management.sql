-- Keep cost creation idempotent even after a mistaken entry is removed.
ALTER TABLE master_private.cost_entries ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE master_private.cost_request_tombstones (
  request_id uuid PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.cost_request_tombstones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.cost_request_tombstones FROM PUBLIC, anon, authenticated;

CREATE FUNCTION master_private.reject_deleted_cost_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('master-cost:'||NEW.request_id::text,0));
  IF EXISTS (SELECT 1 FROM master_private.cost_request_tombstones WHERE request_id=NEW.request_id) THEN
    RAISE EXCEPTION 'Esta operação pertence a um custo excluído; registre um novo lançamento.' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_cost_deleted_request BEFORE INSERT ON master_private.cost_entries
FOR EACH ROW EXECUTE FUNCTION master_private.reject_deleted_cost_request();

CREATE FUNCTION master_private.record_management_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid; record_id uuid; org_id uuid; request_id_value uuid; current_name text; name_value text;
  cost master_private.cost_entries%ROWTYPE; lead master_private.leads%ROWTYPE; ticket master_private.support_tickets%ROWTYPE;
  coupon master_private.coupons%ROWTYPE; partner master_private.partners%ROWTYPE;
  amount bigint; month_value date; category_value text; confidence_value text; expected timestamptz; result jsonb;
  coupon_snapshot jsonb; code_value text; end_date date; total_uses integer; per_org integer; minimum_amount bigint; plan_id uuid;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='costs.list' THEN
    actor:=master_private.require_permission('costs.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.period_month DESC,r.created_at DESC),'[]'::jsonb) INTO result FROM (
      SELECT c.id,c.organization_id,c.category,c.description,c.amount_cents,c.period_month,c.confidence,c.updated_at,c.created_at,o.nome AS organization_name
      FROM master_private.cost_entries c LEFT JOIN public.organizations o ON o.id=c.organization_id
      ORDER BY c.period_month DESC,c.created_at DESC LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',result);
  ELSIF p_action='customers.update' THEN
    actor:=master_private.require_permission('customers.write');
    org_id:=(p_payload->>'organization_id')::uuid;
    name_value:=btrim(coalesce(p_payload->>'name',''));
    IF length(name_value) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Informe um nome válido.' USING ERRCODE='22023'; END IF;
    SELECT nome INTO current_name FROM public.organizations WHERE id=org_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado.' USING ERRCODE='22023'; END IF;
    IF current_name IS DISTINCT FROM p_payload->>'expected_name' THEN RAISE EXCEPTION 'O cadastro foi alterado. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    PERFORM master_private.api('customers.update_profile',p_payload);
    IF current_name IS DISTINCT FROM name_value THEN
      UPDATE public.organizations SET nome=name_value WHERE id=org_id;
      PERFORM master_private.log_event(actor,'customer.renamed','organization',org_id,org_id,jsonb_build_object('name',current_name),jsonb_build_object('name',name_value));
    END IF;
    RETURN jsonb_build_object('id',org_id);
  ELSIF p_action IN ('costs.edit','costs.delete') THEN
    actor:=master_private.require_permission('costs.write');
    record_id:=(p_payload->>'id')::uuid;
    expected:=(p_payload->>'expected_updated_at')::timestamptz;
    IF p_action='costs.delete' THEN
      SELECT request_id INTO request_id_value FROM master_private.cost_entries WHERE id=record_id;
      IF request_id_value IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('master-cost:'||request_id_value::text,0)); END IF;
    END IF;
    SELECT * INTO cost FROM master_private.cost_entries WHERE id=record_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Custo não encontrado.' USING ERRCODE='22023'; END IF;
    IF expected IS NULL OR cost.updated_at IS DISTINCT FROM expected THEN RAISE EXCEPTION 'O custo foi alterado. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    IF p_action='costs.delete' THEN
      INSERT INTO master_private.cost_request_tombstones(request_id) VALUES(cost.request_id);
      DELETE FROM master_private.cost_entries WHERE id=record_id;
      PERFORM master_private.log_event(actor,'cost.deleted','cost',record_id,cost.organization_id,to_jsonb(cost)-'request_id'-'created_by',NULL);
      RETURN jsonb_build_object('id',record_id);
    END IF;
    org_id:=nullif(p_payload->>'organization_id','')::uuid;
    amount:=(p_payload->>'amount_cents')::bigint; month_value:=(p_payload->>'period_month')::date;
    name_value:=btrim(coalesce(p_payload->>'description',''));
    category_value:=coalesce(p_payload->>'category',''); confidence_value:=coalesce(p_payload->>'confidence','');
    IF amount IS NULL OR amount NOT BETWEEN 0 AND 99999999999999 OR month_value IS NULL OR extract(day FROM month_value)<>1
      OR length(name_value) NOT BETWEEN 2 AND 250 OR category_value NOT IN ('infrastructure','biometrics','storage','support','payments','communications','other')
      OR confidence_value NOT IN ('estimated','confirmed') THEN RAISE EXCEPTION 'Dados do custo inválidos.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.cost_entries SET organization_id=org_id,category=category_value,description=name_value,
      amount_cents=amount,period_month=month_value,confidence=confidence_value,updated_at=clock_timestamp() WHERE id=record_id;
    PERFORM master_private.log_event(actor,'cost.edited','cost',record_id,org_id,to_jsonb(cost)-'request_id'-'created_by',
      jsonb_build_object('organization_id',org_id,'category',category_value,'description',name_value,'amount_cents',amount,'period_month',month_value,'confidence',confidence_value));
    RETURN jsonb_build_object('id',record_id);
  ELSIF p_action='leads.delete' THEN
    actor:=master_private.require_permission('leads.write'); record_id:=(p_payload->>'id')::uuid;
    expected:=(p_payload->>'expected_updated_at')::timestamptz;
    SELECT * INTO lead FROM master_private.leads WHERE id=record_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Oportunidade não encontrada.' USING ERRCODE='22023'; END IF;
    IF expected IS NULL OR lead.updated_at IS DISTINCT FROM expected THEN RAISE EXCEPTION 'A oportunidade foi alterada. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    DELETE FROM master_private.leads WHERE id=record_id;
    PERFORM master_private.log_event(actor,'lead.deleted','lead',record_id,NULL,jsonb_build_object('name',lead.name,'stage',lead.stage),NULL);
    RETURN jsonb_build_object('id',record_id);
  ELSIF p_action='support.edit' THEN
    actor:=master_private.require_permission('support.write'); record_id:=(p_payload->>'id')::uuid;
    expected:=(p_payload->>'expected_updated_at')::timestamptz;
    name_value:=btrim(coalesce(p_payload->>'subject','')); confidence_value:=coalesce(p_payload->>'priority','');
    IF length(name_value) NOT BETWEEN 2 AND 200 OR confidence_value NOT IN ('low','normal','high','urgent') THEN
      RAISE EXCEPTION 'Assunto ou prioridade inválidos.' USING ERRCODE='22023'; END IF;
    SELECT * INTO ticket FROM master_private.support_tickets WHERE id=record_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chamado não encontrado.' USING ERRCODE='22023'; END IF;
    IF expected IS NULL OR ticket.updated_at IS DISTINCT FROM expected THEN RAISE EXCEPTION 'O chamado foi alterado. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    UPDATE master_private.support_tickets SET subject=name_value,priority=confidence_value,updated_at=clock_timestamp() WHERE id=record_id;
    PERFORM master_private.log_event(actor,'support.edited','support_ticket',record_id,ticket.organization_id,
      jsonb_build_object('subject',ticket.subject,'priority',ticket.priority),jsonb_build_object('subject',name_value,'priority',confidence_value));
    RETURN jsonb_build_object('id',record_id);
  ELSIF p_action='coupons.configure' THEN
    actor:=master_private.require_permission('plans.publish'); record_id:=(p_payload->>'id')::uuid;
    SELECT * INTO coupon FROM master_private.coupons WHERE id=record_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cupom não encontrado.' USING ERRCODE='22023'; END IF;
    IF coupon.status='active' OR coupon.uses<>0 OR EXISTS(SELECT 1 FROM master_private.coupon_redemptions WHERE coupon_id=record_id) THEN
      RAISE EXCEPTION 'Somente cupons desativados e sem utilizações podem ter suas condições alteradas.' USING ERRCODE='55000'; END IF;
    coupon_snapshot:=jsonb_build_object('code',coupon.code,'name',coupon.name,'kind',coupon.kind,'value',coupon.value,'status',coupon.status,
      'starts_on',coupon.starts_on,'ends_on',coupon.ends_on,'max_uses',coupon.max_uses,'max_per_organization',coupon.max_per_organization,
      'minimum_cents',coupon.minimum_cents,'eligible_plan_id',coupon.eligible_plan_id,'uses',coupon.uses);
    IF coupon_snapshot IS DISTINCT FROM p_payload->'expected' THEN RAISE EXCEPTION 'O cupom foi alterado. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
    code_value:=upper(btrim(coalesce(p_payload->>'code',''))); name_value:=btrim(coalesce(p_payload->>'name',''));
    category_value:=coalesce(p_payload->>'kind',''); amount:=(p_payload->>'value')::bigint;
    month_value:=(p_payload->>'starts_on')::date; end_date:=nullif(p_payload->>'ends_on','')::date;
    total_uses:=nullif(p_payload->>'max_uses','')::integer; per_org:=(p_payload->>'max_per_organization')::integer;
    minimum_amount:=(p_payload->>'minimum_cents')::bigint; plan_id:=nullif(p_payload->>'eligible_plan_id','')::uuid;
    IF code_value !~ '^[A-Z0-9_-]{3,40}$' OR length(name_value) NOT BETWEEN 2 AND 150 OR category_value NOT IN ('fixed','percent')
      OR amount IS NULL OR amount NOT BETWEEN 1 AND 99999999999999 OR (category_value='percent' AND amount>10000)
      OR month_value IS NULL OR (end_date IS NOT NULL AND end_date<month_value) OR (total_uses IS NOT NULL AND total_uses<1)
      OR per_org IS NULL OR per_org<1 OR minimum_amount IS NULL OR minimum_amount<0 THEN
      RAISE EXCEPTION 'Dados do cupom inválidos.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.coupons SET code=code_value,name=name_value,kind=category_value,value=amount,starts_on=month_value,ends_on=end_date,
      max_uses=total_uses,max_per_organization=per_org,minimum_cents=minimum_amount,eligible_plan_id=plan_id WHERE id=record_id;
    PERFORM master_private.log_event(actor,'coupon.configured','coupon',record_id,NULL,coupon_snapshot,
      jsonb_build_object('code',code_value,'name',name_value,'kind',category_value,'value',amount,'starts_on',month_value,'ends_on',end_date,
        'max_uses',total_uses,'max_per_organization',per_org,'minimum_cents',minimum_amount,'eligible_plan_id',plan_id));
    RETURN jsonb_build_object('id',record_id);
  ELSIF p_action='coupons.delete' THEN
    actor:=master_private.require_permission('plans.publish'); record_id:=(p_payload->>'id')::uuid;
    SELECT * INTO coupon FROM master_private.coupons WHERE id=record_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cupom não encontrado.' USING ERRCODE='22023'; END IF;
    IF coupon.status='active' OR coupon.uses<>0 OR EXISTS(SELECT 1 FROM master_private.coupon_redemptions WHERE coupon_id=record_id) THEN
      RAISE EXCEPTION 'Somente cupons desativados e sem utilizações podem ser excluídos.' USING ERRCODE='55000'; END IF;
    DELETE FROM master_private.coupons WHERE id=record_id;
    PERFORM master_private.log_event(actor,'coupon.deleted','coupon',record_id,NULL,jsonb_build_object('code',coupon.code,'status',coupon.status),NULL);
    RETURN jsonb_build_object('id',record_id);
  ELSIF p_action='partners.delete' THEN
    actor:=master_private.require_permission('terms.write'); record_id:=(p_payload->>'id')::uuid;
    SELECT * INTO partner FROM master_private.partners WHERE id=record_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Parceiro não encontrado.' USING ERRCODE='22023'; END IF;
    IF partner.status<>'disabled' OR EXISTS(SELECT 1 FROM master_private.partner_contracts WHERE partner_id=record_id)
      OR EXISTS(SELECT 1 FROM master_private.partner_commissions WHERE partner_id=record_id) THEN
      RAISE EXCEPTION 'Somente parceiros desativados e sem histórico podem ser excluídos.' USING ERRCODE='55000'; END IF;
    DELETE FROM master_private.partners WHERE id=record_id;
    PERFORM master_private.log_event(actor,'partner.deleted','partner',record_id,NULL,jsonb_build_object('name',partner.name,'referral_code',partner.referral_code),NULL);
    RETURN jsonb_build_object('id',record_id);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_record_management(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.record_management_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.record_management_api(text,jsonb),public.master_record_management(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.record_management_api(text,jsonb),public.master_record_management(text,jsonb) TO authenticated;
