-- Activating a contracted trial does not create an invoice or change limits.
CREATE FUNCTION public.master_activate_subscription(p_organization_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_old public.organization_subscriptions%ROWTYPE;v_code text;v_amount bigint;v_start date;v_plan text;
BEGIN
  v_actor:=master_private.require_permission('customers.access');
  PERFORM master_private.require_permission('terms.write');
  IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Informe o motivo da ativação.' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_old FROM public.organization_subscriptions WHERE organization_id=p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
  IF v_old.status='active' THEN RETURN jsonb_build_object('replayed',true,'status','active'); END IF;
  IF v_old.status<>'trialing' THEN RAISE EXCEPTION 'Somente assinaturas em avaliação podem ser ativadas por este procedimento.' USING ERRCODE='55000'; END IF;
  SELECT p.code,t.monthly_cents,t.starts_on INTO v_code,v_amount,v_start
    FROM master_private.subscription_terms t JOIN master_private.plan_versions pv ON pv.id=t.plan_version_id
    JOIN master_private.plans p ON p.id=pv.plan_id AND p.status='active' WHERE t.organization_id=p_organization_id;
  IF NOT FOUND OR v_amount IS NULL OR v_start>(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'Registre primeiro um plano ativo e valor contratado vigente.' USING ERRCODE='22023'; END IF;
  -- The operational model has pro and enterprise only; commercial details remain in subscription_terms.
  v_plan:=CASE WHEN v_code='empresarial' THEN 'enterprise' ELSE 'pro' END;
  UPDATE public.organization_subscriptions SET plan=v_plan,status='active',updated_at=now() WHERE organization_id=p_organization_id;
  PERFORM master_private.log_event(v_actor,'subscription.activated','subscription',p_organization_id,p_organization_id,
    jsonb_build_object('plan',v_old.plan,'status',v_old.status),jsonb_build_object('plan',v_plan,'status','active','reason',btrim(p_reason)));
  RETURN jsonb_build_object('replayed',false,'status','active','plan',v_plan);
END;
$$;
REVOKE ALL ON FUNCTION public.master_activate_subscription(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.master_activate_subscription(uuid,text) TO authenticated;
