-- Coupons affect only open internal invoices without payments or gateway operations.
ALTER TABLE master_private.invoices DROP CONSTRAINT invoices_amount_cents_check;
ALTER TABLE master_private.invoices ADD CONSTRAINT invoices_amount_cents_check CHECK(amount_cents BETWEEN 0 AND 99999999999999);
ALTER TABLE master_private.invoices DROP CONSTRAINT invoices_status_check;
ALTER TABLE master_private.invoices ADD CONSTRAINT invoices_status_check CHECK(status IN ('issued','partial','paid','waived','cancelled'));
CREATE TABLE master_private.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text NOT NULL UNIQUE CHECK(code ~ '^[A-Z0-9_-]{3,40}$'),
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 2 AND 150),
  kind text NOT NULL CHECK(kind IN ('percent','fixed')),
  value bigint NOT NULL CHECK(value>0),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','disabled')),
  starts_on date NOT NULL,ends_on date, max_uses integer CHECK(max_uses IS NULL OR max_uses>0),
  max_per_organization integer NOT NULL DEFAULT 1 CHECK(max_per_organization>0),
  minimum_cents bigint NOT NULL DEFAULT 0 CHECK(minimum_cents>=0),
  eligible_plan_id uuid REFERENCES master_private.plans(id) ON DELETE RESTRICT,
  uses integer NOT NULL DEFAULT 0 CHECK(uses>=0),
  created_by uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(ends_on IS NULL OR ends_on>=starts_on),CHECK(kind<>'percent' OR value<=10000),CHECK(value<=99999999999999)
);
CREATE TABLE master_private.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),coupon_id uuid NOT NULL REFERENCES master_private.coupons(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL UNIQUE REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  original_cents bigint NOT NULL,discount_cents bigint NOT NULL,final_cents bigint NOT NULL,
  reason text NOT NULL,request_id uuid NOT NULL UNIQUE,created_by uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(original_cents>0 AND discount_cents>0 AND final_cents>=0 AND original_cents=discount_cents+final_cents)
);
CREATE INDEX master_coupon_redemptions_org_idx ON master_private.coupon_redemptions(coupon_id,organization_id);

CREATE TABLE master_private.partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 2 AND 150),
  referral_code text NOT NULL UNIQUE CHECK(referral_code ~ '^[A-Z0-9_-]{3,40}$'),
  contact_email text,status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
  created_by uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE master_private.partner_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),partner_id uuid NOT NULL REFERENCES master_private.partners(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK(kind IN ('percent','fixed')),value bigint NOT NULL CHECK(value>0),
  recurrence text NOT NULL CHECK(recurrence IN ('single','recurring')),
  starts_on date NOT NULL,ends_on date,status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','ended')),
  first_invoice_id uuid REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(ends_on IS NULL OR ends_on>=starts_on),CHECK(kind<>'percent' OR value<=10000),CHECK(value<=99999999999999)
);
CREATE UNIQUE INDEX master_partner_active_contract ON master_private.partner_contracts(organization_id) WHERE status='active';
CREATE TABLE master_private.partner_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id uuid NOT NULL REFERENCES master_private.partner_contracts(id) ON DELETE RESTRICT,
  partner_id uuid NOT NULL REFERENCES master_private.partners(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL UNIQUE REFERENCES master_private.payments(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK(amount_cents>=0),status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','paid')),
  created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE master_private.partner_commission_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),commission_id uuid NOT NULL REFERENCES master_private.partner_commissions(id) ON DELETE RESTRICT,
  refund_id uuid NOT NULL UNIQUE REFERENCES master_private.payment_adjustments(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK(amount_cents>0),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.partner_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.partner_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.partner_commission_adjustments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.coupons,master_private.coupon_redemptions,master_private.partners,master_private.partner_contracts,master_private.partner_commissions,master_private.partner_commission_adjustments FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.record_partner_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_link master_private.partner_contracts%ROWTYPE;v_invoice master_private.invoices%ROWTYPE;v_prior bigint;v_amount bigint;
BEGIN
  SELECT * INTO v_invoice FROM master_private.invoices WHERE id=NEW.invoice_id;
  SELECT pc.* INTO v_link FROM master_private.partner_contracts pc JOIN master_private.partners p ON p.id=pc.partner_id AND p.status='active'
    WHERE pc.organization_id=v_invoice.organization_id AND pc.status='active' AND NEW.paid_on>=pc.starts_on AND (pc.ends_on IS NULL OR NEW.paid_on<=pc.ends_on) FOR UPDATE OF pc;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF v_link.recurrence='single' THEN
    IF v_link.first_invoice_id IS NULL THEN
      UPDATE master_private.partner_contracts SET first_invoice_id=NEW.invoice_id WHERE id=v_link.id;
    ELSIF v_link.first_invoice_id<>NEW.invoice_id THEN RETURN NEW; END IF;
  END IF;
  IF v_link.kind='percent' THEN
    v_amount:=floor((NEW.amount_cents::numeric*v_link.value+5000)/10000)::bigint;
  ELSE
    SELECT coalesce(sum(p.amount_cents-coalesce(a.refunds,0)),0) INTO v_prior FROM master_private.payments p
      LEFT JOIN (SELECT payment_id,sum(amount_cents) AS refunds FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id
      WHERE p.invoice_id=NEW.invoice_id AND p.id<>NEW.id;
    v_amount:=floor((v_link.value::numeric*least(v_prior+NEW.amount_cents,v_invoice.amount_cents)+floor(v_invoice.amount_cents/2.0))/v_invoice.amount_cents)::bigint
      -floor((v_link.value::numeric*least(v_prior,v_invoice.amount_cents)+floor(v_invoice.amount_cents/2.0))/v_invoice.amount_cents)::bigint;
  END IF;
  INSERT INTO master_private.partner_commissions(contract_id,partner_id,organization_id,invoice_id,payment_id,amount_cents)
    VALUES(v_link.id,v_link.partner_id,v_invoice.organization_id,v_invoice.id,NEW.id,v_amount);
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_partner_payment AFTER INSERT ON master_private.payments FOR EACH ROW EXECUTE FUNCTION master_private.record_partner_commission();

CREATE FUNCTION master_private.record_partner_refund() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_commission master_private.partner_commissions%ROWTYPE;v_payment_amount bigint;v_refunded bigint;v_already bigint;v_target bigint;
BEGIN
  SELECT * INTO v_commission FROM master_private.partner_commissions WHERE payment_id=NEW.payment_id FOR UPDATE;
  IF NOT FOUND OR v_commission.amount_cents=0 THEN RETURN NEW; END IF;
  SELECT amount_cents INTO v_payment_amount FROM master_private.payments WHERE id=NEW.payment_id;
  SELECT coalesce(sum(amount_cents),0) INTO v_refunded FROM master_private.payment_adjustments WHERE payment_id=NEW.payment_id;
  SELECT coalesce(sum(amount_cents),0) INTO v_already FROM master_private.partner_commission_adjustments WHERE commission_id=v_commission.id;
  v_target:=floor((v_commission.amount_cents::numeric*least(v_refunded,v_payment_amount)+floor(v_payment_amount/2.0))/v_payment_amount)::bigint;
  IF v_target>v_already THEN INSERT INTO master_private.partner_commission_adjustments(commission_id,refund_id,amount_cents) VALUES(v_commission.id,NEW.id,v_target-v_already); END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_partner_refund AFTER INSERT ON master_private.payment_adjustments FOR EACH ROW EXECUTE FUNCTION master_private.record_partner_refund();

CREATE FUNCTION master_private.commercial_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_id uuid;v_org uuid;v_invoice uuid;v_request uuid;v_partner uuid;v_plan uuid;
  v_name text;v_code text;v_kind text;v_reason text;v_status text;v_recurrence text;v_value bigint;v_discount bigint;v_prior bigint;
  v_start date;v_end date;v_coupon master_private.coupons%ROWTYPE;v_redemption master_private.coupon_redemptions%ROWTYPE;
  v_bill master_private.invoices%ROWTYPE;v_contract master_private.partner_contracts%ROWTYPE;v_commission master_private.partner_commissions%ROWTYPE;v_result jsonb;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='coupons.list' THEN
    v_actor:=master_private.require_permission('plans.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT id,code,name,kind,value,status,starts_on,ends_on,max_uses,max_per_organization,minimum_cents,eligible_plan_id,uses,created_at FROM master_private.coupons ORDER BY created_at DESC LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='coupons.applied' THEN
    v_actor:=master_private.require_permission('billing.read');
    IF jsonb_typeof(p_payload->'invoice_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'invoice_ids')>100 THEN RAISE EXCEPTION 'Lista de faturas inválida.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_agg(invoice_id),'[]'::jsonb) INTO v_result FROM master_private.coupon_redemptions
      WHERE invoice_id IN (SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'invoice_ids'));
    RETURN jsonb_build_object('invoice_ids',v_result);
  ELSIF p_action='coupons.create' THEN
    v_actor:=master_private.require_permission('plans.publish');v_code:=upper(btrim(coalesce(p_payload->>'code','')));v_name:=btrim(coalesce(p_payload->>'name',''));
    v_kind:=coalesce(p_payload->>'kind','');v_value:=(p_payload->>'value')::bigint;v_start:=(p_payload->>'starts_on')::date;v_end:=nullif(p_payload->>'ends_on','')::date;
    v_plan:=nullif(p_payload->>'eligible_plan_id','')::uuid;
    IF v_code !~ '^[A-Z0-9_-]{3,40}$' OR length(v_name) NOT BETWEEN 2 AND 150 OR v_kind NOT IN ('fixed','percent') OR v_value IS NULL OR v_value<=0 OR (v_kind='percent' AND v_value>10000) OR v_start IS NULL THEN
      RAISE EXCEPTION 'Dados do cupom inválidos.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.coupons(code,name,kind,value,starts_on,ends_on,max_uses,max_per_organization,minimum_cents,eligible_plan_id,created_by)
      VALUES(v_code,v_name,v_kind,v_value,v_start,v_end,nullif(p_payload->>'max_uses','')::integer,coalesce(nullif(p_payload->>'max_per_organization','')::integer,1),
        coalesce(nullif(p_payload->>'minimum_cents','')::bigint,0),v_plan,v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'coupon.created','coupon',v_id,NULL,NULL,jsonb_build_object('code',v_code,'kind',v_kind,'value',v_value));
    RETURN jsonb_build_object('id',v_id,'status','draft');
  ELSIF p_action='coupons.status' THEN
    v_actor:=master_private.require_permission('plans.publish');v_id:=(p_payload->>'coupon_id')::uuid;v_status:=coalesce(p_payload->>'status','');
    IF v_status NOT IN ('active','disabled') THEN RAISE EXCEPTION 'Situação inválida.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_coupon FROM master_private.coupons WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cupom não encontrado.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.coupons SET status=v_status WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'coupon.status_changed','coupon',v_id,NULL,jsonb_build_object('status',v_coupon.status),jsonb_build_object('status',v_status));
    RETURN jsonb_build_object('id',v_id);
  ELSIF p_action='coupons.quote' THEN
    v_actor:=master_private.require_permission('billing.read');v_invoice:=(p_payload->>'invoice_id')::uuid;v_code:=upper(btrim(coalesce(p_payload->>'code','')));
    SELECT * INTO v_bill FROM master_private.invoices WHERE id=v_invoice;
    SELECT * INTO v_coupon FROM master_private.coupons WHERE code=v_code;
    IF v_bill.id IS NULL OR v_coupon.id IS NULL OR v_coupon.status<>'active' OR v_coupon.starts_on>(now() AT TIME ZONE 'America/Sao_Paulo')::date OR (v_coupon.ends_on IS NOT NULL AND v_coupon.ends_on<(now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN
      RAISE EXCEPTION 'Fatura ou cupom indisponível.' USING ERRCODE='22023'; END IF;
    IF v_bill.status<>'issued' OR v_bill.amount_cents<v_coupon.minimum_cents OR EXISTS(SELECT 1 FROM master_private.payments WHERE invoice_id=v_invoice)
      OR EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE invoice_id=v_invoice) OR EXISTS(SELECT 1 FROM master_private.coupon_redemptions WHERE invoice_id=v_invoice)
      OR (v_coupon.max_uses IS NOT NULL AND v_coupon.uses>=v_coupon.max_uses) OR
      (SELECT count(*) FROM master_private.coupon_redemptions WHERE coupon_id=v_coupon.id AND organization_id=v_bill.organization_id)>=v_coupon.max_per_organization
      OR (v_coupon.eligible_plan_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM master_private.subscription_terms t JOIN master_private.plan_versions pv ON pv.id=t.plan_version_id
        WHERE t.organization_id=v_bill.organization_id AND pv.plan_id=v_coupon.eligible_plan_id)) THEN RAISE EXCEPTION 'Fatura não elegível para este cupom.' USING ERRCODE='22023'; END IF;
    v_discount:=least(v_bill.amount_cents,CASE WHEN v_coupon.kind='fixed' THEN v_coupon.value ELSE floor((v_bill.amount_cents::numeric*v_coupon.value+5000)/10000)::bigint END);
    IF v_discount<=0 THEN RAISE EXCEPTION 'Este cupom não gera desconto nesta fatura.' USING ERRCODE='22023'; END IF;
    RETURN jsonb_build_object('original_cents',v_bill.amount_cents,'discount_cents',v_discount,'final_cents',v_bill.amount_cents-v_discount);
  ELSIF p_action='coupons.apply' THEN
    v_actor:=master_private.require_permission('billing.write');v_invoice:=(p_payload->>'invoice_id')::uuid;v_request:=(p_payload->>'request_id')::uuid;
    v_code:=upper(btrim(coalesce(p_payload->>'code','')));v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF v_invoice IS NULL OR v_request IS NULL OR length(v_reason) NOT BETWEEN 5 AND 500 OR p_payload->>'expected_original_cents' IS NULL OR p_payload->>'expected_discount_cents' IS NULL THEN RAISE EXCEPTION 'Dados do desconto inválidos.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_bill FROM master_private.invoices WHERE id=v_invoice FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_redemption FROM master_private.coupon_redemptions WHERE request_id=v_request;
    IF FOUND THEN
      IF v_redemption.invoice_id<>v_invoice OR v_redemption.created_by<>v_actor OR v_redemption.reason<>v_reason OR v_redemption.original_cents<>(p_payload->>'expected_original_cents')::bigint OR v_redemption.discount_cents<>(p_payload->>'expected_discount_cents')::bigint OR NOT EXISTS(SELECT 1 FROM master_private.coupons WHERE id=v_redemption.coupon_id AND code=v_code) THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_redemption.id,'discount_cents',v_redemption.discount_cents,'final_cents',v_redemption.final_cents,'replayed',true);
    END IF;
    SELECT * INTO v_coupon FROM master_private.coupons WHERE code=v_code FOR UPDATE;
    IF NOT FOUND OR v_coupon.status<>'active' OR v_coupon.starts_on>(now() AT TIME ZONE 'America/Sao_Paulo')::date OR (v_coupon.ends_on IS NOT NULL AND v_coupon.ends_on<(now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN
      RAISE EXCEPTION 'Cupom indisponível ou fora da vigência.' USING ERRCODE='22023'; END IF;
    IF v_bill.status<>'issued' OR v_bill.amount_cents<v_coupon.minimum_cents OR EXISTS(SELECT 1 FROM master_private.payments WHERE invoice_id=v_invoice)
      OR EXISTS(SELECT 1 FROM master_private.gateway_charges WHERE invoice_id=v_invoice) OR EXISTS(SELECT 1 FROM master_private.coupon_redemptions WHERE invoice_id=v_invoice) THEN
      RAISE EXCEPTION 'A fatura não está elegível para este desconto.' USING ERRCODE='22023'; END IF;
    IF (v_coupon.max_uses IS NOT NULL AND v_coupon.uses>=v_coupon.max_uses) OR
      (SELECT count(*) FROM master_private.coupon_redemptions WHERE coupon_id=v_coupon.id AND organization_id=v_bill.organization_id)>=v_coupon.max_per_organization THEN
      RAISE EXCEPTION 'Limite de utilizações do cupom atingido.' USING ERRCODE='22023'; END IF;
    IF v_coupon.eligible_plan_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM master_private.subscription_terms t JOIN master_private.plan_versions pv ON pv.id=t.plan_version_id
      WHERE t.organization_id=v_bill.organization_id AND pv.plan_id=v_coupon.eligible_plan_id) THEN RAISE EXCEPTION 'Plano não elegível para este cupom.' USING ERRCODE='22023'; END IF;
    v_discount:=least(v_bill.amount_cents,CASE WHEN v_coupon.kind='fixed' THEN v_coupon.value ELSE floor((v_bill.amount_cents::numeric*v_coupon.value+5000)/10000)::bigint END);
    IF v_discount<=0 THEN RAISE EXCEPTION 'Este cupom não gera desconto nesta fatura.' USING ERRCODE='22023'; END IF;
    IF v_bill.amount_cents<>(p_payload->>'expected_original_cents')::bigint OR v_discount<>(p_payload->>'expected_discount_cents')::bigint THEN
      RAISE EXCEPTION 'A fatura ou o desconto foi alterado; simule novamente.' USING ERRCODE='40001'; END IF;
    INSERT INTO master_private.coupon_redemptions(coupon_id,organization_id,invoice_id,original_cents,discount_cents,final_cents,reason,request_id,created_by)
      VALUES(v_coupon.id,v_bill.organization_id,v_invoice,v_bill.amount_cents,v_discount,v_bill.amount_cents-v_discount,v_reason,v_request,v_actor) RETURNING id INTO v_id;
    UPDATE master_private.coupons SET uses=uses+1 WHERE id=v_coupon.id;
    UPDATE master_private.invoices SET amount_cents=v_bill.amount_cents-v_discount,status=CASE WHEN v_bill.amount_cents=v_discount THEN 'waived' ELSE 'issued' END WHERE id=v_invoice;
    PERFORM master_private.log_event(v_actor,'coupon.applied','invoice',v_invoice,v_bill.organization_id,jsonb_build_object('amount_cents',v_bill.amount_cents),jsonb_build_object('coupon',v_code,'discount_cents',v_discount,'reason',v_reason));
    RETURN jsonb_build_object('id',v_id,'discount_cents',v_discount,'final_cents',v_bill.amount_cents-v_discount,'replayed',false);
  ELSIF p_action='partners.list' THEN
    v_actor:=master_private.require_permission('billing.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.name),'[]'::jsonb) INTO v_result FROM (
      SELECT p.id,p.name,p.referral_code,p.contact_email,p.status,p.created_at,(SELECT count(*) FROM master_private.partner_contracts WHERE partner_id=p.id AND status='active') AS clients
      FROM master_private.partners p ORDER BY p.name LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='partners.create' THEN
    v_actor:=master_private.require_permission('terms.write');v_name:=btrim(coalesce(p_payload->>'name',''));v_code:=upper(btrim(coalesce(p_payload->>'referral_code','')));
    IF length(v_name) NOT BETWEEN 2 AND 150 OR v_code !~ '^[A-Z0-9_-]{3,40}$' OR (nullif(p_payload->>'contact_email','') IS NOT NULL AND p_payload->>'contact_email' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN
      RAISE EXCEPTION 'Dados do parceiro inválidos.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.partners(name,referral_code,contact_email,created_by) VALUES(v_name,v_code,nullif(lower(btrim(p_payload->>'contact_email')),''),v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'partner.created','partner',v_id,NULL,NULL,jsonb_build_object('name',v_name,'referral_code',v_code));
    RETURN jsonb_build_object('id',v_id);
  ELSIF p_action='partners.status' THEN
    v_actor:=master_private.require_permission('terms.write');v_id:=(p_payload->>'partner_id')::uuid;v_status:=coalesce(p_payload->>'status','');v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF v_status NOT IN ('active','disabled') OR length(v_reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Situação ou motivo inválido.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM master_private.partners WHERE id=v_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Parceiro não encontrado.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.partners SET status=v_status WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'partner.status_changed','partner',v_id,NULL,NULL,jsonb_build_object('status',v_status,'reason',v_reason));
    RETURN jsonb_build_object('id',v_id);
  ELSIF p_action='partners.contracts' THEN
    v_actor:=master_private.require_permission('billing.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT pc.id,pc.kind,pc.value,pc.recurrence,pc.starts_on,pc.ends_on,pc.status,pc.created_at,p.name AS partner_name,o.nome AS organization_name
      FROM master_private.partner_contracts pc JOIN master_private.partners p ON p.id=pc.partner_id JOIN public.organizations o ON o.id=pc.organization_id ORDER BY pc.created_at DESC LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='partners.link' THEN
    v_actor:=master_private.require_permission('terms.write');v_partner:=(p_payload->>'partner_id')::uuid;v_org:=(p_payload->>'organization_id')::uuid;
    v_kind:=coalesce(p_payload->>'kind','');v_value:=(p_payload->>'value')::bigint;v_recurrence:=coalesce(p_payload->>'recurrence','');v_start:=(p_payload->>'starts_on')::date;v_end:=nullif(p_payload->>'ends_on','')::date;v_reason:=btrim(coalesce(p_payload->>'reason',''));
    IF v_org IS NULL OR v_partner IS NULL OR v_kind NOT IN ('percent','fixed') OR v_value IS NULL OR v_value<=0 OR (v_kind='percent' AND v_value>10000) OR v_recurrence NOT IN ('single','recurring') OR v_start IS NULL OR length(v_reason) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Condições da parceria inválidas.' USING ERRCODE='22023'; END IF;
    IF NOT EXISTS(SELECT 1 FROM master_private.partners WHERE id=v_partner AND status='active') THEN RAISE EXCEPTION 'Parceiro indisponível.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.partner_contracts(partner_id,organization_id,kind,value,recurrence,starts_on,ends_on,created_by)
      VALUES(v_partner,v_org,v_kind,v_value,v_recurrence,v_start,v_end,v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'partner.contract_created','partner_contract',v_id,v_org,NULL,jsonb_build_object('partner_id',v_partner,'kind',v_kind,'value',v_value,'recurrence',v_recurrence,'reason',v_reason));
    RETURN jsonb_build_object('id',v_id);
  ELSIF p_action='partners.end_contract' THEN
    v_actor:=master_private.require_permission('terms.write');v_id:=(p_payload->>'contract_id')::uuid;v_reason:=btrim(coalesce(p_payload->>'reason',''));
    SELECT * INTO v_contract FROM master_private.partner_contracts WHERE id=v_id FOR UPDATE;
    IF NOT FOUND OR v_contract.status<>'active' OR length(v_reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Vínculo ou motivo inválido.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.partner_contracts SET status='ended' WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'partner.contract_ended','partner_contract',v_id,v_contract.organization_id,NULL,jsonb_build_object('reason',v_reason));
    RETURN jsonb_build_object('id',v_id);
  ELSIF p_action='partners.commissions' THEN
    v_actor:=master_private.require_permission('billing.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT c.id,p.name AS partner_name,o.nome AS organization_name,c.amount_cents,coalesce(a.adjusted,0) AS adjusted_cents,c.amount_cents-coalesce(a.adjusted,0) AS net_cents,c.status,c.created_at
      FROM master_private.partner_commissions c JOIN master_private.partners p ON p.id=c.partner_id JOIN public.organizations o ON o.id=c.organization_id
      LEFT JOIN (SELECT commission_id,sum(amount_cents) AS adjusted FROM master_private.partner_commission_adjustments GROUP BY commission_id) a ON a.commission_id=c.id
      ORDER BY c.created_at DESC LIMIT 100) r;
    RETURN jsonb_build_object('items',v_result);
  ELSIF p_action='partners.commission_status' THEN
    v_actor:=master_private.require_permission('billing.write');v_id:=(p_payload->>'commission_id')::uuid;v_status:=coalesce(p_payload->>'status','');v_reason:=btrim(coalesce(p_payload->>'reason',''));
    SELECT * INTO v_commission FROM master_private.partner_commissions WHERE id=v_id FOR UPDATE;
    IF NOT FOUND OR length(v_reason) NOT BETWEEN 5 AND 500 OR NOT ((v_commission.status='pending' AND v_status='approved') OR (v_commission.status='approved' AND v_status='paid')) THEN
      RAISE EXCEPTION 'Transição de comissão inválida.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.partner_commissions SET status=v_status,updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'partner.commission_status','partner_commission',v_id,v_commission.organization_id,jsonb_build_object('status',v_commission.status),jsonb_build_object('status',v_status,'reason',v_reason));
    RETURN jsonb_build_object('id',v_id);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_commercial(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.commercial_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.record_partner_commission(),master_private.record_partner_refund(),master_private.commercial_api(text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.master_commercial(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION master_private.commercial_api(text,jsonb),public.master_commercial(text,jsonb) TO authenticated;
