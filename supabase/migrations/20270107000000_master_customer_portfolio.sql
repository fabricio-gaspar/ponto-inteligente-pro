-- Reversible access suspension and read-only portfolio monitoring.
CREATE TABLE master_private.customer_access_holds (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
 previous_status text NOT NULL, previous_subscription text, membership_ids uuid[] NOT NULL,
 reason text NOT NULL, held_by uuid NOT NULL REFERENCES auth.users(id), held_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE master_private.customer_access_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.customer_access_holds FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.master_customer_portfolio(p_action text,p_organization_id uuid DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; org public.organizations%ROWTYPE; hold master_private.customer_access_holds%ROWTYPE;
 reason text:=btrim(coalesce(p_reason,'')); sub text; ids uuid[]; result jsonb;
BEGIN
 actor:=master_private.require_permission('customers.read');
 IF p_action='summary' THEN
  SELECT jsonb_build_object(
   'total',count(*),'trial',count(*) FILTER(WHERE s.status='trialing'),
   'active',count(*) FILTER(WHERE s.status='active'),'past_due',count(*) FILTER(WHERE s.status='past_due'),
   'blocked',count(*) FILTER(WHERE h.organization_id IS NOT NULL),
   'archived',(SELECT count(*) FROM master_private.archived_organizations),
   'pending',count(*) FILTER(WHERE coalesce(cp.onboarding_status,'pending')<>'ready'))
   INTO result FROM public.organizations o LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
   LEFT JOIN master_private.customer_profiles cp ON cp.organization_id=o.id
   LEFT JOIN master_private.customer_access_holds h ON h.organization_id=o.id
   WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id);
  RETURN result;
 ELSIF p_action='archived' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.archived_at DESC),'[]'::jsonb) INTO result FROM
   (SELECT o.id,o.nome,o.slug,a.archived_at,a.reason FROM master_private.archived_organizations a
    JOIN public.organizations o ON o.id=a.organization_id ORDER BY a.archived_at DESC LIMIT 100) r;
  RETURN result;
 ELSIF p_action NOT IN ('block','release','hold') THEN RAISE EXCEPTION 'Ação inválida.' USING ERRCODE='22023';
 END IF;
 IF p_action='hold' THEN
  SELECT jsonb_build_object('blocked',true,'reason',h.reason,'held_at',h.held_at) INTO result FROM master_private.customer_access_holds h WHERE organization_id=p_organization_id;
  RETURN coalesce(result,jsonb_build_object('blocked',false));
 END IF;
 PERFORM master_private.require_permission('customers.access');
 PERFORM master_private.require_permission('billing.write');
 IF length(reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe um motivo de 5 a 500 caracteres.' USING ERRCODE='22023'; END IF;
 SELECT * INTO org FROM public.organizations WHERE id=p_organization_id FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=p_organization_id) THEN
  RAISE EXCEPTION 'Cliente indisponível ou arquivado.' USING ERRCODE='22023'; END IF;
 SELECT * INTO hold FROM master_private.customer_access_holds WHERE organization_id=p_organization_id;
 IF p_action='block' THEN
  IF FOUND THEN RAISE EXCEPTION 'Cliente já bloqueado.' USING ERRCODE='55000'; END IF;
  SELECT status INTO sub FROM public.organization_subscriptions WHERE organization_id=p_organization_id FOR UPDATE;
  SELECT coalesce(array_agg(id),'{}'::uuid[]) INTO ids FROM public.organization_memberships WHERE organization_id=p_organization_id AND ativo;
  INSERT INTO master_private.customer_access_holds(organization_id,previous_status,previous_subscription,membership_ids,reason,held_by)
   VALUES(p_organization_id,org.status,sub,ids,reason,actor);
  UPDATE public.organizations SET status=CASE WHEN org.status IN ('ATIVA','SUSPENSA','CANCELADA') THEN 'SUSPENSA' ELSE 'suspended' END,updated_at=now() WHERE id=p_organization_id;
  UPDATE public.organization_subscriptions SET status='suspended',updated_at=now() WHERE organization_id=p_organization_id;
  UPDATE public.organization_memberships SET ativo=false,updated_at=now() WHERE organization_id=p_organization_id AND ativo;
  UPDATE public.employee_portal_sessions SET revoked_at=clock_timestamp() WHERE organization_id=p_organization_id AND revoked_at IS NULL;
  PERFORM master_private.log_event(actor,'customer.blocked','organization',p_organization_id,p_organization_id,to_jsonb(org.status),jsonb_build_object('reason',reason));
 ELSE
  IF NOT FOUND THEN RAISE EXCEPTION 'Bloqueio não encontrado.' USING ERRCODE='55000'; END IF;
  UPDATE public.organizations SET status=hold.previous_status,updated_at=now() WHERE id=p_organization_id;
  UPDATE public.organization_subscriptions SET status=hold.previous_subscription,updated_at=now()
   WHERE organization_id=p_organization_id AND status='suspended' AND hold.previous_subscription IS NOT NULL;
  UPDATE public.organization_memberships SET ativo=true,updated_at=now() WHERE organization_id=p_organization_id AND id=ANY(hold.membership_ids);
  DELETE FROM master_private.customer_access_holds WHERE organization_id=p_organization_id;
  PERFORM master_private.log_event(actor,'customer.released','organization',p_organization_id,p_organization_id,NULL,jsonb_build_object('reason',reason));
 END IF;
 RETURN jsonb_build_object('ok',true);
END; $$;
REVOKE ALL ON FUNCTION public.master_customer_portfolio(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.master_customer_portfolio(text,uuid,text) TO authenticated;
