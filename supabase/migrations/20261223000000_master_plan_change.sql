-- Commit commercial terms and operational limits together. Existing invoices remain unchanged.
CREATE FUNCTION public.master_change_customer_plan(p_org uuid,p_version uuid,p_amount bigint,p_starts date,p_expected uuid,p_reason text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; current_version uuid; subscription public.organization_subscriptions%ROWTYPE; code text; result jsonb;
BEGIN
 actor:=master_private.require_permission('terms.write');
 PERFORM master_private.require_permission('customers.access');
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 OR p_request IS NULL OR p_amount IS NULL OR p_amount<0 THEN
   RAISE EXCEPTION 'Informe valor, motivo e identificador válidos.' USING ERRCODE='22023'; END IF;
 SELECT * INTO subscription FROM public.organization_subscriptions WHERE organization_id=p_org FOR UPDATE;
 IF NOT FOUND OR subscription.status NOT IN ('active','trialing') OR EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=p_org) THEN
   RAISE EXCEPTION 'Assinatura indisponível para alteração.' USING ERRCODE='55000'; END IF;
 IF EXISTS(SELECT 1 FROM master_private.resource_limit_changes WHERE request_id=p_request AND organization_id=p_org AND plan_version_id=p_version AND actor_id=actor) THEN
   RAISE EXCEPTION 'Operação já registrada. Atualize a ficha.' USING ERRCODE='40001'; END IF;
 SELECT plan_version_id INTO current_version FROM master_private.subscription_terms WHERE organization_id=p_org;
 IF current_version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'O plano foi alterado. Atualize a ficha.' USING ERRCODE='40001'; END IF;
 SELECT p.code INTO code FROM master_private.plan_versions v JOIN master_private.plans p ON p.id=v.plan_id WHERE v.id=p_version AND p.status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Selecione uma versão ativa.' USING ERRCODE='22023'; END IF;
 PERFORM master_private.api('plans.assign_terms',jsonb_build_object('organization_id',p_org,'version_id',p_version,'monthly_cents',p_amount,'starts_on',p_starts));
 result:=master_private.resource_api('customer.apply_plan',jsonb_build_object('organization_id',p_org,'version_id',p_version,'reason',p_reason,'request_id',p_request));
 IF subscription.status='active' AND code IN ('essencial','profissional','empresarial') THEN
   UPDATE public.organization_subscriptions SET plan=CASE WHEN code='empresarial' THEN 'enterprise' ELSE 'pro' END,updated_at=now() WHERE organization_id=p_org;
 END IF;
 PERFORM master_private.log_event(actor,'subscription.plan_changed','subscription',p_org,p_org,jsonb_build_object('version_id',current_version),jsonb_build_object('version_id',p_version,'monthly_cents',p_amount,'reason',btrim(p_reason)));
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.master_change_customer_plan(uuid,uuid,bigint,date,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.master_change_customer_plan(uuid,uuid,bigint,date,uuid,text,uuid) TO authenticated;
