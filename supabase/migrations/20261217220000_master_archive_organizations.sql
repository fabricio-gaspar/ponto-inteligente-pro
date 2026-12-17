-- Archival preserves evidence while removing customer access and active listings.
CREATE TABLE master_private.archived_organizations (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
  archived_by uuid NOT NULL REFERENCES auth.users(id),
  archived_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 5 AND 500),
  previous_state jsonb NOT NULL
);
ALTER TABLE master_private.archived_organizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON master_private.archived_organizations FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.archive_organization(p_org uuid,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; org public.organizations%ROWTYPE; state_before jsonb; reason text:=btrim(coalesce(p_reason,''));
BEGIN
  actor:=master_private.require_permission('customers.access');
  PERFORM master_private.require_permission('billing.write');
  IF p_org IS NULL OR length(reason) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe a organização e o motivo do arquivamento.' USING ERRCODE='22023'; END IF;
  SELECT * INTO org FROM public.organizations WHERE id=p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organização não encontrada.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=p_org) THEN RETURN jsonb_build_object('id',p_org,'replayed',true); END IF;
  state_before:=jsonb_build_object('organization_status',org.status,
    'subscription_status',(SELECT status FROM public.organization_subscriptions WHERE organization_id=p_org),
    'companies',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'ativo',ativo)) FROM public.companies WHERE organization_id=p_org),'[]'::jsonb),
    'memberships',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'ativo',ativo)) FROM public.organization_memberships WHERE organization_id=p_org),'[]'::jsonb),
    'devices',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'status',status)) FROM public.kiosk_devices WHERE organization_id=p_org),'[]'::jsonb),
    'billing',(SELECT jsonb_build_object('enabled',enabled,'gateway_auto_issue',gateway_auto_issue,'gateway_auto_enabled_at',gateway_auto_enabled_at) FROM master_private.billing_schedules WHERE organization_id=p_org));
  INSERT INTO master_private.archived_organizations(organization_id,archived_by,reason,previous_state) VALUES(p_org,actor,reason,state_before);
  UPDATE public.organizations SET status=CASE WHEN org.status IN ('ATIVA','SUSPENSA','CANCELADA') THEN 'SUSPENSA' ELSE 'suspended' END,updated_at=now() WHERE id=p_org;
  UPDATE public.organization_subscriptions SET status='suspended',updated_at=now() WHERE organization_id=p_org AND status<>'suspended';
  UPDATE master_private.billing_schedules SET enabled=false,gateway_auto_issue=false,gateway_auto_enabled_at=NULL,updated_by=actor,updated_at=now() WHERE organization_id=p_org;
  UPDATE public.organization_memberships SET ativo=false,updated_at=now() WHERE organization_id=p_org AND ativo;
  UPDATE public.companies SET ativo=false WHERE organization_id=p_org AND ativo;
  UPDATE public.kiosk_devices SET status='revoked',updated_at=now() WHERE organization_id=p_org AND status<>'revoked';
  UPDATE public.employee_portal_sessions SET revoked_at=clock_timestamp() WHERE organization_id=p_org AND revoked_at IS NULL;
  UPDATE kiosk_private.pairings SET expires_at=greatest(created_at+interval '1 microsecond',clock_timestamp())
    WHERE organization_id=p_org AND consumed_at IS NULL AND expires_at>clock_timestamp();
  UPDATE master_private.operational_alerts SET status='resolved',resolved_at=now() WHERE organization_id=p_org AND status='open';
  PERFORM master_private.log_event(actor,'customer.archived','organization',p_org,p_org,state_before,jsonb_build_object('reason',reason));
  RETURN jsonb_build_object('id',p_org,'replayed',false);
END;
$$;

-- Filter list responses by organization ID or by the ID of their underlying record.
CREATE FUNCTION master_private.filter_archived_items(p_data jsonb,p_kind text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE filtered jsonb;
BEGIN
 IF jsonb_typeof(p_data->'items') IS DISTINCT FROM 'array' THEN RETURN p_data; END IF;
 SELECT coalesce(jsonb_agg(item ORDER BY ord),'[]'::jsonb) INTO filtered
 FROM jsonb_array_elements(p_data->'items') WITH ORDINALITY AS x(item,ord)
 WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=coalesce(
   nullif(item->>'organization_id','')::uuid,
   CASE p_kind
    WHEN 'kiosk' THEN (SELECT organization_id FROM public.kiosk_devices WHERE id=(item->>'id')::uuid)
    WHEN 'support' THEN (SELECT organization_id FROM master_private.support_tickets WHERE id=(item->>'id')::uuid)
    WHEN 'request' THEN (SELECT organization_id FROM master_private.client_requests WHERE id=(item->>'id')::uuid)
    WHEN 'alert' THEN (SELECT organization_id FROM master_private.operational_alerts WHERE id=(item->>'id')::uuid)
    WHEN 'partner_contract' THEN (SELECT organization_id FROM master_private.partner_contracts WHERE id=(item->>'id')::uuid)
    WHEN 'commission' THEN (SELECT organization_id FROM master_private.partner_commissions WHERE id=(item->>'id')::uuid)
    ELSE NULL END));
 RETURN jsonb_set(p_data,'{items}',filtered);
END;
$$;

CREATE FUNCTION master_private.archive_saas_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; role_value text; search_value text; page_limit integer; page_offset integer; total_value bigint; result jsonb; items jsonb; month_value date;
BEGIN
 IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
 IF p_action='customers.archive' THEN RETURN master_private.archive_organization((p_payload->>'organization_id')::uuid,p_payload->>'reason');
 ELSIF p_action='customers.list' THEN
  actor:=master_private.require_permission('customers.read'); search_value:=left(btrim(coalesce(p_payload->>'search','')),120);
  page_limit:=least(greatest(coalesce((p_payload->>'limit')::integer,25),1),100);page_offset:=greatest(coalesce((p_payload->>'offset')::integer,0),0);
  SELECT count(*) INTO total_value FROM public.organizations o WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id) AND (search_value='' OR o.nome ILIKE '%'||search_value||'%');
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.nome),'[]'::jsonb) INTO items FROM (
    SELECT o.id,o.nome,o.slug,o.status,o.created_at,s.plan,s.status AS subscription_status,s.employee_limit,
      coalesce(e.employees,0) AS employees,coalesce(c.companies,0) AS companies,coalesce(cp.onboarding_status,'pending') AS onboarding_status,
      CASE WHEN staff.role IN ('owner','admin','finance','auditor') THEN st.monthly_cents ELSE NULL END AS monthly_cents
    FROM public.organizations o LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
      LEFT JOIN master_private.customer_profiles cp ON cp.organization_id=o.id LEFT JOIN master_private.subscription_terms st ON st.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS employees FROM public.employees WHERE ativo GROUP BY organization_id) e ON e.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS companies FROM public.companies GROUP BY organization_id) c ON c.organization_id=o.id
      CROSS JOIN (SELECT role FROM master_private.staff WHERE user_id=actor AND active) staff
    WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id) AND (search_value='' OR o.nome ILIKE '%'||search_value||'%')
    ORDER BY o.nome,o.id LIMIT page_limit OFFSET page_offset) r;
  RETURN jsonb_build_object('items',items,'total',total_value,'limit',page_limit,'offset',page_offset);
 ELSIF p_action='dashboard' THEN
  actor:=master_private.require_permission('dashboard.read'); SELECT role INTO role_value FROM master_private.staff WHERE user_id=actor;
  SELECT jsonb_build_object(
    'organizations',(SELECT count(*) FROM public.organizations o WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)),
    'active_organizations',(SELECT count(*) FROM public.organizations o WHERE lower(o.status) IN ('active','ativa') AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id)),
    'active_subscriptions',(SELECT count(*) FROM public.organization_subscriptions s WHERE s.status='active' AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)),
    'trial_organizations',(SELECT count(*) FROM public.organization_subscriptions s WHERE s.status='trialing' AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)),
    'past_due_organizations',(SELECT count(*) FROM public.organization_subscriptions s WHERE s.status='past_due' AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)),
    'cancelled_subscriptions',(SELECT count(*) FROM public.organization_subscriptions s WHERE s.status='cancelled' AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)),
    'companies',(SELECT count(*) FROM public.companies c WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=c.organization_id)),
    'active_employees',(SELECT count(*) FROM public.employees e WHERE e.ativo AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=e.organization_id)),
    'kiosks',(SELECT count(*) FROM public.kiosk_devices k WHERE k.status<>'revoked' AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=k.organization_id)),
    'mrr_cents',CASE WHEN role_value IN ('owner','admin','finance','auditor') THEN (SELECT CASE WHEN count(*) FILTER(WHERE t.monthly_cents IS NULL)>0 THEN NULL ELSE coalesce(sum(t.monthly_cents),0) END FROM public.organization_subscriptions s LEFT JOIN master_private.subscription_terms t ON t.organization_id=s.organization_id WHERE s.status='active' AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)) ELSE NULL END,
    'receivable_cents',CASE WHEN role_value IN ('owner','admin','finance','auditor') THEN (SELECT coalesce(sum(i.amount_cents-coalesce(p.paid,0)),0) FROM master_private.invoices i LEFT JOIN (SELECT pay.invoice_id,sum(pay.amount_cents-coalesce(adj.adjusted,0)) AS paid FROM master_private.payments pay LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) adj ON adj.payment_id=pay.id GROUP BY pay.invoice_id) p ON p.invoice_id=i.id WHERE i.status IN ('issued','partial') AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=i.organization_id)) ELSE NULL END,
    'unpriced_organizations',(SELECT count(*) FROM public.organization_subscriptions s LEFT JOIN master_private.subscription_terms t ON t.organization_id=s.organization_id WHERE t.monthly_cents IS NULL AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=s.organization_id)),
    'costs_available',EXISTS(SELECT 1 FROM master_private.cost_entries c WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=c.organization_id)),
    'costs_month_cents',CASE WHEN role_value IN ('owner','admin','finance','auditor') THEN (SELECT CASE WHEN count(*)=0 THEN NULL ELSE sum(c.amount_cents) END FROM master_private.cost_entries c WHERE c.period_month=date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo')::date AND NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=c.organization_id)) ELSE NULL END
  ) INTO result; RETURN result;
 ELSIF p_action='billing.list' THEN
  actor:=master_private.require_permission('billing.read');page_limit:=least(greatest(coalesce((p_payload->>'limit')::integer,25),1),100);page_offset:=greatest(coalesce((p_payload->>'offset')::integer,0),0);
  SELECT count(*) INTO total_value FROM master_private.invoices i WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=i.organization_id);
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO items FROM (
    SELECT i.id,i.organization_id,o.nome AS organization_name,i.description,i.amount_cents,i.due_on,
      CASE WHEN i.status IN ('issued','partial') AND i.due_on<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'overdue' ELSE i.status END AS status,i.created_at,
      coalesce(p.paid_cents,0) AS paid_cents,i.amount_cents-coalesce(p.paid_cents,0) AS balance_cents
    FROM master_private.invoices i JOIN public.organizations o ON o.id=i.organization_id
      LEFT JOIN (SELECT pay.invoice_id,sum(pay.amount_cents-coalesce(adj.adjusted,0)) AS paid_cents FROM master_private.payments pay LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) adj ON adj.payment_id=pay.id GROUP BY pay.invoice_id) p ON p.invoice_id=i.id
    WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=i.organization_id)
    ORDER BY i.created_at DESC,i.id LIMIT page_limit OFFSET page_offset) r;
  RETURN jsonb_build_object('items',items,'total',total_value,'limit',page_limit,'offset',page_offset);
 ELSIF p_action='reports.invoices' THEN
  actor:=master_private.require_permission('reports.export');PERFORM master_private.require_permission('billing.read');
  SELECT count(*) INTO total_value FROM master_private.invoices i WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=i.organization_id);
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO items FROM (
    SELECT o.nome AS organization_name,i.description,i.amount_cents,i.due_on,
      CASE WHEN i.status IN ('issued','partial') AND i.due_on<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'overdue' ELSE i.status END AS status,
      i.created_at,coalesce(p.paid_cents,0) AS paid_cents,i.amount_cents-coalesce(p.paid_cents,0) AS balance_cents
    FROM master_private.invoices i JOIN public.organizations o ON o.id=i.organization_id
      LEFT JOIN (SELECT pay.invoice_id,sum(pay.amount_cents-coalesce(adj.adjusted,0)) AS paid_cents FROM master_private.payments pay LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) adj ON adj.payment_id=pay.id GROUP BY pay.invoice_id) p ON p.invoice_id=i.id
    WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=i.organization_id)
    ORDER BY i.created_at DESC,i.id LIMIT 1000) r;
  PERFORM master_private.log_event(actor,'report.invoices_exported','report',NULL,NULL,NULL,jsonb_build_object('count',least(total_value,1000),'partial',total_value>1000));
  RETURN jsonb_build_object('items',items,'total',total_value,'partial',total_value>1000);
 ELSIF p_action='reports.customers' THEN
  actor:=master_private.require_permission('reports.export');PERFORM master_private.require_permission('customers.read');search_value:=left(btrim(coalesce(p_payload->>'search','')),120);
  SELECT count(*) INTO total_value FROM public.organizations o WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id) AND (search_value='' OR o.nome ILIKE '%'||search_value||'%');
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.nome),'[]'::jsonb) INTO items FROM (
    SELECT o.nome,o.slug,o.status,s.plan,s.status AS subscription_status,s.employee_limit,coalesce(e.employees,0) AS employees
    FROM public.organizations o LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS employees FROM public.employees WHERE ativo GROUP BY organization_id) e ON e.organization_id=o.id
    WHERE NOT EXISTS(SELECT 1 FROM master_private.archived_organizations a WHERE a.organization_id=o.id) AND (search_value='' OR o.nome ILIKE '%'||search_value||'%') ORDER BY o.nome,o.id LIMIT 1000) r;
  PERFORM master_private.log_event(actor,'report.customers_exported','report',NULL,NULL,NULL,jsonb_build_object('count',least(total_value,1000),'partial',total_value>1000));
  RETURN jsonb_build_object('items',items,'total',total_value,'partial',total_value>1000);
 ELSIF p_action='customers.get' AND EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=(p_payload->>'organization_id')::uuid) THEN
  PERFORM master_private.require_permission('customers.read');RAISE EXCEPTION 'Cliente arquivado.' USING ERRCODE='22023';
 END IF;
 result:=master_private.api(p_action,p_payload);
 IF p_action='kiosks.list' THEN RETURN master_private.filter_archived_items(result,'kiosk'); END IF;
 IF p_action='support.list' THEN RETURN master_private.filter_archived_items(result,'support'); END IF;
 IF p_action='requests.list' THEN RETURN master_private.filter_archived_items(result,'request'); END IF;
 IF p_action IN ('contracts.list','profitability.list','audit.list') THEN RETURN master_private.filter_archived_items(result,''); END IF;
 RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.master_saas(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.archive_saas_api(p_action,p_payload); $$;
CREATE FUNCTION master_private.archive_other_api(p_family text,p_action text,p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 CASE p_family
 WHEN 'alerts' THEN result:=master_private.alert_user_api(p_action,p_payload); IF p_action='list' THEN RETURN master_private.filter_archived_items(result,'alert'); END IF;
 WHEN 'gateway' THEN result:=master_private.gateway_user_api(p_action,p_payload); IF p_action='customers' THEN RETURN master_private.filter_archived_items(result,''); END IF;
 WHEN 'automation' THEN result:=master_private.automation_user_api(p_action,p_payload); IF p_action='schedules.list' THEN RETURN master_private.filter_archived_items(result,''); END IF;
 WHEN 'records' THEN result:=master_private.record_management_api(p_action,p_payload); IF p_action='costs.list' THEN RETURN master_private.filter_archived_items(result,''); END IF;
 WHEN 'commercial' THEN result:=master_private.commercial_api(p_action,p_payload);
   IF p_action='partners.contracts' THEN RETURN master_private.filter_archived_items(result,'partner_contract'); END IF;
   IF p_action='partners.commissions' THEN RETURN master_private.filter_archived_items(result,'commission'); END IF;
 ELSE RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023'; END CASE;
 RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.master_alerts(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.archive_other_api('alerts',p_action,p_payload); $$;
CREATE OR REPLACE FUNCTION public.master_gateway(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.archive_other_api('gateway',p_action,p_payload); $$;
CREATE OR REPLACE FUNCTION public.master_automation(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.archive_other_api('automation',p_action,p_payload); $$;
CREATE OR REPLACE FUNCTION public.master_record_management(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.archive_other_api('records',p_action,p_payload); $$;
CREATE OR REPLACE FUNCTION public.master_commercial(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.archive_other_api('commercial',p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.archive_organization(uuid,text),master_private.filter_archived_items(jsonb,text),master_private.archive_saas_api(text,jsonb),master_private.archive_other_api(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.archive_saas_api(text,jsonb),master_private.archive_other_api(text,text,jsonb) TO authenticated;
