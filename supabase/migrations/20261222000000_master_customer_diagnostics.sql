-- Master-only operational summary; financial and device information require their own permissions.
CREATE FUNCTION public.master_customer_diagnostics(p_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; role_value text; permissions text[]; result jsonb; today_value date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 actor:=master_private.require_permission('customers.read');
 SELECT role INTO role_value FROM master_private.staff WHERE user_id=actor AND active;
 permissions:=master_private.permissions_for(role_value);
 IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id=p_organization_id AND NOT EXISTS
   (SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)) THEN
   RAISE EXCEPTION 'Cliente indisponível.' USING ERRCODE='22023';
 END IF;
 result:=jsonb_build_object('checked_at',now());
 IF '*'=ANY(permissions) OR 'billing.read'=ANY(permissions) THEN
   result:=result||jsonb_build_object('billing',(SELECT jsonb_build_object(
     'total',count(*),'open',count(*) FILTER(WHERE i.status IN ('issued','partial')),
     'overdue',count(*) FILTER(WHERE i.status IN ('issued','partial') AND i.due_on<today_value),
     'paid',count(*) FILTER(WHERE i.status='paid'),
     'last', (SELECT jsonb_build_object('status',j.status,'due_on',j.due_on,'amount_cents',j.amount_cents)
       FROM master_private.invoices j WHERE j.organization_id=p_organization_id AND j.status<>'cancelled'
       ORDER BY j.due_on DESC,j.created_at DESC,j.id DESC LIMIT 1))
     FROM master_private.invoices i WHERE i.organization_id=p_organization_id AND i.status<>'cancelled'));
 END IF;
 IF '*'=ANY(permissions) OR 'kiosks.read'=ANY(permissions) THEN
   result:=result||jsonb_build_object('kiosks',(SELECT jsonb_build_object(
     'active',count(*) FILTER(WHERE status='active'),
     'without_recent_contact',count(*) FILTER(WHERE status='active' AND (last_seen_at IS NULL OR last_seen_at<now()-interval '15 minutes')),
     'last_seen_at',max(last_seen_at) FILTER(WHERE status='active'))
     FROM public.kiosk_devices WHERE organization_id=p_organization_id));
 END IF;
 IF '*'=ANY(permissions) OR 'support.read'=ANY(permissions) THEN
   result:=result||jsonb_build_object('tickets',(SELECT jsonb_build_object('open',count(*) FILTER(WHERE status IN ('open','in_progress','waiting_customer')))
     FROM master_private.support_tickets WHERE organization_id=p_organization_id));
 END IF;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.master_customer_diagnostics(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.master_customer_diagnostics(uuid) TO authenticated;

-- Change the end of an existing trial, never converting an active paid subscription.
CREATE FUNCTION public.master_adjust_trial(p_organization_id uuid,p_ends_on date,p_expected_ends_at timestamptz,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; existing public.organization_subscriptions%ROWTYPE; new_end timestamptz; today_value date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 actor:=master_private.require_permission('customers.access');
 PERFORM master_private.require_permission('terms.write');
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 OR p_ends_on IS NULL OR p_ends_on<today_value OR p_ends_on>today_value+365 THEN
   RAISE EXCEPTION 'Informe motivo e data de término entre hoje e os próximos 365 dias.' USING ERRCODE='22023'; END IF;
 SELECT * INTO existing FROM public.organization_subscriptions WHERE organization_id=p_organization_id FOR UPDATE;
 IF NOT FOUND OR existing.status<>'trialing' OR EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=p_organization_id) THEN
   RAISE EXCEPTION 'Somente avaliações existentes e ativas podem ser ajustadas.' USING ERRCODE='55000'; END IF;
 IF existing.trial_ends_at IS DISTINCT FROM p_expected_ends_at THEN
   RAISE EXCEPTION 'A avaliação foi alterada. Atualize a tela e tente novamente.' USING ERRCODE='40001'; END IF;
 new_end:=((p_ends_on+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')-interval '1 microsecond';
 UPDATE public.organization_subscriptions SET trial_ends_at=new_end,updated_at=now() WHERE organization_id=p_organization_id;
 PERFORM master_private.log_event(actor,'subscription.trial_adjusted','subscription',p_organization_id,p_organization_id,
   jsonb_build_object('trial_ends_at',existing.trial_ends_at),jsonb_build_object('trial_ends_at',new_end,'reason',btrim(p_reason)));
 RETURN jsonb_build_object('trial_ends_at',new_end);
END; $$;
REVOKE ALL ON FUNCTION public.master_adjust_trial(uuid,date,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.master_adjust_trial(uuid,date,timestamptz,text) TO authenticated;
