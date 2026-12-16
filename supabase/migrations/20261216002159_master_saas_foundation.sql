-- WF Digital Master: an independent platform authorization boundary.
-- Existing tenant policies, subscriptions and attendance records are unchanged.
CREATE SCHEMA IF NOT EXISTS master_private;

-- Organization administrators can consult their own subscription, but may
-- not change commercial entitlements directly. Keep the legacy platform
-- administrator path and the existing member read policy intact.
DROP POLICY IF EXISTS "Admins manage subscription" ON public.organization_subscriptions;
CREATE POLICY "Admins manage subscription" ON public.organization_subscriptions FOR ALL
  USING (public.is_platform_administrator()) WITH CHECK (public.is_platform_administrator());
REVOKE ALL ON SCHEMA master_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA master_private TO authenticated;

CREATE TABLE master_private.staff (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 2 AND 120),
  role text NOT NULL CHECK (role IN ('owner','admin','finance','sales','support','operations','auditor','viewer')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE master_private.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  organization_id uuid REFERENCES public.organizations(id),
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_audit_created_idx ON master_private.audit_events (created_at DESC, id);
CREATE INDEX master_audit_org_idx ON master_private.audit_events (organization_id, created_at DESC);

CREATE TABLE master_private.customer_profiles (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
  billing_email text,
  onboarding_status text NOT NULL DEFAULT 'pending' CHECK (onboarding_status IN ('pending','ready')),
  internal_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE master_private.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 100),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE master_private.plan_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES master_private.plans(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  monthly_cents bigint CHECK (monthly_cents IS NULL OR monthly_cents BETWEEN 0 AND 99999999999999),
  employee_limit integer CHECK (employee_limit IS NULL OR employee_limit > 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(features) = 'object'),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, version)
);

-- Additional contracted terms extend the existing subscription, not replace it.
CREATE TABLE master_private.subscription_terms (
  organization_id uuid PRIMARY KEY REFERENCES public.organization_subscriptions(organization_id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL REFERENCES master_private.plan_versions(id) ON DELETE RESTRICT,
  monthly_cents bigint CHECK (monthly_cents IS NULL OR monthly_cents BETWEEN 0 AND 99999999999999),
  starts_on date NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE master_private.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 2 AND 250),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999999),
  due_on date NOT NULL,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','partial','paid','cancelled')),
  request_id uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_invoices_due_idx ON master_private.invoices (status, due_on, organization_id);
CREATE TABLE master_private.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES master_private.invoices(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999999),
  paid_on date NOT NULL,
  method text NOT NULL CHECK (method IN ('pix','boleto','card','transfer','cash','other')),
  request_id uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_payments_invoice_idx ON master_private.payments (invoice_id);

CREATE TABLE master_private.payment_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES master_private.payments(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999999),
  adjusted_on date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  request_id uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_adjustments_payment_idx ON master_private.payment_adjustments (payment_id);

CREATE TABLE master_private.cost_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK (category IN ('infrastructure','biometrics','storage','support','payments','communications','other')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 2 AND 250),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 0 AND 99999999999999),
  period_month date NOT NULL CHECK (extract(day FROM period_month)=1),
  confidence text NOT NULL CHECK (confidence IN ('estimated','confirmed')),
  request_id uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_costs_period_idx ON master_private.cost_entries (period_month, organization_id);

CREATE TABLE master_private.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 150),
  contact_email text,
  stage text NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','demo','trial','proposal','negotiation','won','lost')),
  expected_employees integer CHECK (expected_employees IS NULL OR expected_employees > 0),
  estimated_cents bigint CHECK (estimated_cents IS NULL OR estimated_cents BETWEEN 0 AND 99999999999999),
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_leads_stage_idx ON master_private.leads (stage, updated_at DESC);

CREATE TABLE master_private.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 2 AND 200),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 2 AND 5000),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_customer','resolved','closed')),
  visible_to_customer boolean NOT NULL DEFAULT false,
  request_id uuid UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_tickets_status_idx ON master_private.support_tickets (status, updated_at DESC);
CREATE TABLE master_private.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES master_private.support_tickets(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES auth.users(id),
  visibility text NOT NULL CHECK (visibility IN ('public','internal')),
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 5000),
  request_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_support_messages_ticket_idx ON master_private.support_messages(ticket_id,created_at,id);

CREATE TABLE master_private.client_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES auth.users(id),
  kind text NOT NULL CHECK (kind IN ('plan_change','limit_increase','support')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  request_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_client_requests_idx ON master_private.client_requests (status,created_at DESC);

CREATE TABLE master_private.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 150),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE master_private.contract_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES master_private.contracts(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version>0),
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 20 AND 20000),
  content_hash text NOT NULL CHECK (length(content_hash)=64),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','offered','accepted','superseded')),
  offered_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id,version)
);
CREATE TABLE master_private.contract_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL UNIQUE REFERENCES master_private.contract_versions(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  accepted_by uuid NOT NULL REFERENCES auth.users(id),
  content_hash text NOT NULL CHECK (length(content_hash)=64),
  request_id uuid NOT NULL UNIQUE,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_contract_org_idx ON master_private.contracts(organization_id,created_at DESC);

-- Events are queued only. A separate reconciler must verify the provider's
-- authoritative state before applying any financial mutation.
CREATE TABLE master_private.gateway_events (
  event_id text PRIMARY KEY CHECK (length(event_id) BETWEEN 1 AND 200),
  event_type text NOT NULL CHECK (length(event_type) BETWEEN 1 AND 100),
  external_payment_id text,
  external_reference text,
  processing_status text NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending','processed','failed')),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX master_gateway_events_pending_idx ON master_private.gateway_events (received_at) WHERE processing_status='pending';

ALTER TABLE master_private.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.subscription_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.payment_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.cost_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.client_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.contract_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.contract_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_private.gateway_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA master_private FROM PUBLIC, anon, authenticated;

CREATE FUNCTION master_private.permissions_for(p_role text) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_role
    WHEN 'owner' THEN ARRAY['*']::text[]
    WHEN 'admin' THEN ARRAY['dashboard.read','customers.read','customers.write','customers.access','plans.read','plans.write','plans.publish','terms.write','billing.read','billing.write','costs.read','costs.write','contracts.read','contracts.write','leads.read','leads.write','support.read','support.write','requests.read','requests.write','reports.read','reports.export','integrations.read','integrations.manage','kiosks.read','audit.read']::text[]
    WHEN 'finance' THEN ARRAY['dashboard.read','customers.read','plans.read','terms.write','billing.read','billing.write','costs.read','costs.write','contracts.read','requests.read','reports.read','reports.export','integrations.read']::text[]
    WHEN 'sales' THEN ARRAY['dashboard.read','customers.read','customers.write','plans.read','plans.write','leads.read','leads.write','contracts.read','contracts.write','requests.read','reports.read','reports.export']::text[]
    WHEN 'support' THEN ARRAY['dashboard.read','customers.read','kiosks.read','support.read','support.write','requests.read','requests.write']::text[]
    WHEN 'operations' THEN ARRAY['dashboard.read','customers.read','kiosks.read','support.read','support.write','requests.read','requests.write']::text[]
    WHEN 'auditor' THEN ARRAY['dashboard.read','customers.read','plans.read','billing.read','costs.read','contracts.read','leads.read','support.read','kiosks.read','audit.read','reports.read']::text[]
    WHEN 'viewer' THEN ARRAY['dashboard.read','customers.read','plans.read','reports.read']::text[]
    ELSE ARRAY[]::text[] END;
$$;

CREATE FUNCTION master_private.require_permission(p_permission text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_role text; v_permissions text[];
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Autenticação necessária.' USING ERRCODE = '42501'; END IF;
  SELECT role INTO v_role FROM master_private.staff WHERE user_id = v_user AND active;
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso ao Painel Master não autorizado.' USING ERRCODE = '42501'; END IF;
  v_permissions := master_private.permissions_for(v_role);
  IF NOT ('*' = ANY(v_permissions) OR p_permission = ANY(v_permissions)) THEN
    RAISE EXCEPTION 'Permissão insuficiente para esta ação.' USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END;
$$;

CREATE FUNCTION master_private.log_event(
  p_actor uuid, p_action text, p_entity text, p_id uuid,
  p_organization uuid, p_before jsonb, p_after jsonb
) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO master_private.audit_events (actor_id, action, entity_type, entity_id, organization_id, before_data, after_data)
  VALUES (p_actor, p_action, p_entity, p_id, p_organization, p_before, p_after);
$$;

CREATE FUNCTION master_private.protect_contract_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Uma versão contratual não pode ser excluída.' USING ERRCODE='55000';
  END IF;
  IF NEW.content IS DISTINCT FROM OLD.content OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW.contract_id IS DISTINCT FROM OLD.contract_id THEN
    RAISE EXCEPTION 'O conteúdo de uma versão contratual não pode ser alterado ou excluído.' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER master_contract_version_immutable BEFORE UPDATE OR DELETE ON master_private.contract_versions
FOR EACH ROW EXECUTE FUNCTION master_private.protect_contract_version();

CREATE FUNCTION master_private.valid_tax_id(p_kind text,p_value text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE digits text := regexp_replace(coalesce(p_value,''),'[^0-9]','','g');
  weights integer[]; total integer; remainder integer; expected integer; i integer; step integer;
BEGIN
  IF p_kind='CPF' AND length(digits)=11 THEN
    IF digits ~ '^(.)\1+$' THEN RETURN false; END IF;
    FOR step IN 1..2 LOOP
      total:=0;
      FOR i IN 1..(8+step) LOOP total:=total+(substr(digits,i,1)::integer*(10+step-i)); END LOOP;
      remainder:=total%11; expected:=CASE WHEN remainder<2 THEN 0 ELSE 11-remainder END;
      IF expected<>substr(digits,9+step,1)::integer THEN RETURN false; END IF;
    END LOOP;
    RETURN true;
  ELSIF p_kind='CNPJ' AND length(digits)=14 THEN
    IF digits ~ '^(.)\1+$' THEN RETURN false; END IF;
    FOR step IN 1..2 LOOP
      weights:=CASE WHEN step=1 THEN ARRAY[5,4,3,2,9,8,7,6,5,4,3,2] ELSE ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2] END;
      total:=0;
      FOR i IN 1..(11+step) LOOP total:=total+(substr(digits,i,1)::integer*weights[i]); END LOOP;
      remainder:=total%11; expected:=CASE WHEN remainder<2 THEN 0 ELSE 11-remainder END;
      IF expected<>substr(digits,12+step,1)::integer THEN RETURN false; END IF;
    END LOOP;
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

CREATE FUNCTION master_private.refresh_onboarding(p_org uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO master_private.customer_profiles(organization_id) VALUES(p_org) ON CONFLICT(organization_id) DO NOTHING;
  UPDATE master_private.customer_profiles SET onboarding_status=CASE WHEN
    EXISTS(SELECT 1 FROM public.companies WHERE organization_id=p_org) AND
    EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=p_org AND ativo AND role IN ('owner','admin'))
    THEN 'ready' ELSE 'pending' END,updated_at=now() WHERE organization_id=p_org;
END;
$$;

CREATE FUNCTION master_private.api(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid; v_role text; v_name text; v_email text; v_code text; v_search text;
  v_id uuid; v_org uuid; v_plan uuid; v_version uuid; v_request uuid;
  v_count integer; v_limit integer; v_offset integer; v_amount bigint; v_paid bigint;
  v_date date; v_status text; v_result jsonb; v_before jsonb; v_row record;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'session' THEN
    v_actor := master_private.require_permission('dashboard.read');
    SELECT role, display_name INTO v_role, v_name FROM master_private.staff WHERE user_id = v_actor AND active;
    RETURN jsonb_build_object('user_id', v_actor, 'role', v_role, 'name', v_name,
      'permissions', to_jsonb(master_private.permissions_for(v_role)));

  ELSIF p_action = 'dashboard' THEN
    v_actor := master_private.require_permission('dashboard.read');
    SELECT role INTO v_role FROM master_private.staff WHERE user_id = v_actor;
    SELECT jsonb_build_object(
      'organizations', (SELECT count(*) FROM public.organizations),
      'active_organizations', (SELECT count(*) FROM public.organizations WHERE lower(status) IN ('active','ativa')),
      'active_subscriptions', (SELECT count(*) FROM public.organization_subscriptions WHERE status = 'active'),
      'trial_organizations', (SELECT count(*) FROM public.organization_subscriptions WHERE status = 'trialing'),
      'past_due_organizations', (SELECT count(*) FROM public.organization_subscriptions WHERE status = 'past_due'),
      'cancelled_subscriptions', (SELECT count(*) FROM public.organization_subscriptions WHERE status = 'cancelled'),
      'companies', (SELECT count(*) FROM public.companies),
      'active_employees', (SELECT count(*) FROM public.employees WHERE ativo),
      'kiosks', (SELECT count(*) FROM public.kiosk_devices WHERE status <> 'revoked'),
      'mrr_cents', CASE WHEN v_role IN ('owner','admin','finance','auditor') THEN
        (SELECT CASE WHEN count(*) FILTER (WHERE t.monthly_cents IS NULL) > 0 THEN NULL ELSE coalesce(sum(t.monthly_cents),0) END
          FROM public.organization_subscriptions s LEFT JOIN master_private.subscription_terms t ON t.organization_id=s.organization_id
          WHERE s.status='active') ELSE NULL END,
      'receivable_cents', CASE WHEN v_role IN ('owner','admin','finance','auditor') THEN
        (SELECT coalesce(sum(i.amount_cents - coalesce(p.paid,0)),0) FROM master_private.invoices i
          LEFT JOIN (SELECT p.invoice_id, sum(p.amount_cents-coalesce(a.adjusted,0)) AS paid FROM master_private.payments p
            LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id GROUP BY p.invoice_id) p ON p.invoice_id=i.id
          WHERE i.status IN ('issued','partial')) ELSE NULL END,
      'unpriced_organizations', (SELECT count(*) FROM public.organization_subscriptions s LEFT JOIN master_private.subscription_terms t ON t.organization_id=s.organization_id WHERE t.monthly_cents IS NULL),
      'costs_available', EXISTS(SELECT 1 FROM master_private.cost_entries),
      'costs_month_cents', CASE WHEN v_role IN ('owner','admin','finance','auditor') THEN
        (SELECT CASE WHEN count(*)=0 THEN NULL ELSE sum(amount_cents) END FROM master_private.cost_entries WHERE period_month=date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo')::date) ELSE NULL END
    ) INTO v_result;
    RETURN v_result;

  ELSIF p_action = 'customers.list' THEN
    v_actor := master_private.require_permission('customers.read');
    v_search := left(btrim(coalesce(p_payload->>'search','')),120);
    v_limit := least(greatest(coalesce((p_payload->>'limit')::integer,25),1),100);
    v_offset := greatest(coalesce((p_payload->>'offset')::integer,0),0);
    SELECT count(*) INTO v_count FROM public.organizations o WHERE v_search = '' OR o.nome ILIKE '%'||v_search||'%';
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.nome), '[]'::jsonb) INTO v_result FROM (
      SELECT o.id, o.nome, o.slug, o.status, o.created_at,
        s.plan, s.status AS subscription_status, s.employee_limit,
        coalesce(e.employees,0) AS employees, coalesce(c.companies,0) AS companies,
        coalesce(cp.onboarding_status,'pending') AS onboarding_status,
        CASE WHEN staff.role IN ('owner','admin','finance','auditor') THEN st.monthly_cents ELSE NULL END AS monthly_cents
      FROM public.organizations o
      LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
      LEFT JOIN master_private.customer_profiles cp ON cp.organization_id=o.id
      LEFT JOIN master_private.subscription_terms st ON st.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS employees FROM public.employees WHERE ativo GROUP BY organization_id) e ON e.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS companies FROM public.companies GROUP BY organization_id) c ON c.organization_id=o.id
      CROSS JOIN (SELECT role FROM master_private.staff WHERE user_id=v_actor AND active) staff
      WHERE v_search = '' OR o.nome ILIKE '%'||v_search||'%'
      ORDER BY o.nome, o.id LIMIT v_limit OFFSET v_offset
    ) r;
    RETURN jsonb_build_object('items',v_result,'total',v_count,'limit',v_limit,'offset',v_offset);

  ELSIF p_action = 'customers.create' THEN
    v_actor := master_private.require_permission('customers.write');
    v_name := btrim(coalesce(p_payload->>'name',''));
    v_code := lower(btrim(coalesce(p_payload->>'slug','')));
    v_email := nullif(lower(btrim(coalesce(p_payload->>'billing_email',''))),'');
    IF length(v_name) NOT BETWEEN 2 AND 120 OR v_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(v_code) > 80 THEN
      RAISE EXCEPTION 'Informe nome e identificador válidos.' USING ERRCODE = '22023';
    END IF;
    IF v_email IS NOT NULL AND (length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN
      RAISE EXCEPTION 'E-mail financeiro inválido.' USING ERRCODE = '22023';
    END IF;
    -- Older live installations use Portuguese uppercase organization statuses.
    INSERT INTO public.organizations (nome,slug,status,timezone)
      VALUES (v_name,v_code,CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
        WHERE conrelid='public.organizations'::regclass AND contype='c'
        AND pg_catalog.pg_get_constraintdef(oid) LIKE '%''ATIVA''%') THEN 'ATIVA' ELSE 'active' END,
        'America/Sao_Paulo') RETURNING id INTO v_org;
    INSERT INTO public.organization_subscriptions (organization_id,plan,status,employee_limit,trial_ends_at)
      VALUES (v_org,'trial','trialing',50,now()+interval '14 days') ON CONFLICT (organization_id) DO NOTHING;
    INSERT INTO master_private.customer_profiles (organization_id,billing_email) VALUES (v_org,v_email);
    PERFORM master_private.log_event(v_actor,'customer.created','organization',v_org,v_org,NULL,jsonb_build_object('name',v_name,'slug',v_code,'onboarding_status','pending'));
    RETURN jsonb_build_object('id',v_org,'onboarding_status','pending');

  ELSIF p_action = 'customers.get' THEN
    v_actor := master_private.require_permission('customers.read');
    v_org := (p_payload->>'organization_id')::uuid;
    SELECT role INTO v_role FROM master_private.staff WHERE user_id=v_actor;
    SELECT jsonb_build_object('id',o.id,'name',o.nome,'slug',o.slug,'status',o.status,'created_at',o.created_at,
      'billing_email',cp.billing_email,'onboarding_status',coalesce(cp.onboarding_status,'pending'),
      'internal_notes',coalesce(cp.internal_notes,''),'plan',s.plan,'subscription_status',s.status,
      'employee_limit',s.employee_limit,'trial_ends_at',s.trial_ends_at,
      'employees',(SELECT count(*) FROM public.employees e WHERE e.organization_id=o.id AND e.ativo),
      'administrators',(SELECT count(*) FROM public.organization_memberships m WHERE m.organization_id=o.id AND m.ativo AND m.role IN ('owner','admin')),
      'companies',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.nome) ORDER BY c.nome) FROM public.companies c WHERE c.organization_id=o.id),'[]'::jsonb),
      'commercial_plan',p.name,'commercial_version',pv.version,
      'monthly_cents',CASE WHEN v_role IN ('owner','admin','finance','auditor') THEN t.monthly_cents ELSE NULL END,
      'commercial_starts_on',t.starts_on)
    INTO v_result FROM public.organizations o
      LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
      LEFT JOIN master_private.customer_profiles cp ON cp.organization_id=o.id
      LEFT JOIN master_private.subscription_terms t ON t.organization_id=o.id
      LEFT JOIN master_private.plan_versions pv ON pv.id=t.plan_version_id
      LEFT JOIN master_private.plans p ON p.id=pv.plan_id WHERE o.id=v_org;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Cliente não encontrado.' USING ERRCODE='22023'; END IF;
    RETURN v_result;

  ELSIF p_action = 'customers.update_profile' THEN
    v_actor := master_private.require_permission('customers.write');
    v_org := (p_payload->>'organization_id')::uuid;
    v_email := nullif(lower(btrim(coalesce(p_payload->>'billing_email',''))),'');
    v_name := btrim(coalesce(p_payload->>'internal_notes',''));
    IF v_email IS NOT NULL AND (length(v_email)>254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN
      RAISE EXCEPTION 'E-mail financeiro inválido.' USING ERRCODE='22023';
    END IF;
    IF length(v_name)>3000 THEN RAISE EXCEPTION 'Observação muito longa.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.organizations WHERE id=v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(cp) INTO v_before FROM master_private.customer_profiles cp WHERE organization_id=v_org;
    INSERT INTO master_private.customer_profiles(organization_id,billing_email,internal_notes) VALUES(v_org,v_email,v_name)
      ON CONFLICT (organization_id) DO UPDATE SET billing_email=excluded.billing_email,internal_notes=excluded.internal_notes,updated_at=now();
    PERFORM master_private.log_event(v_actor,'customer.profile_updated','organization',v_org,v_org,v_before,jsonb_build_object('billing_email',v_email,'internal_notes',v_name));
    RETURN jsonb_build_object('id',v_org);

  ELSIF p_action = 'customers.add_company' THEN
    v_actor := master_private.require_permission('customers.write');
    v_org := (p_payload->>'organization_id')::uuid;
    v_name := btrim(coalesce(p_payload->>'name',''));
    v_code := upper(coalesce(p_payload->>'document_type',''));
    v_email := regexp_replace(coalesce(p_payload->>'document',''),'[^0-9]','','g');
    IF v_org IS NULL OR length(v_name) NOT BETWEEN 2 AND 150 OR NOT master_private.valid_tax_id(v_code,v_email)
      OR length(btrim(coalesce(p_payload->>'responsible_name',''))) NOT BETWEEN 2 AND 150
      OR length(btrim(coalesce(p_payload->>'responsible_role',''))) NOT BETWEEN 2 AND 100 THEN
      RAISE EXCEPTION 'Informe empresa, documento e responsável válidos.' USING ERRCODE='22023';
    END IF;
    PERFORM 1 FROM public.organizations WHERE id=v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Organização não encontrada.' USING ERRCODE='22023'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_org::text||':'||v_email,0));
    IF EXISTS(SELECT 1 FROM public.companies WHERE organization_id=v_org AND regexp_replace(cnpj,'[^0-9]','','g')=v_email) THEN
      RAISE EXCEPTION 'Documento já cadastrado nesta organização.' USING ERRCODE='23505';
    END IF;
    INSERT INTO public.companies(organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo)
      VALUES(v_org,v_name,v_code,v_email,btrim(p_payload->>'responsible_name'),btrim(p_payload->>'responsible_role')) RETURNING id INTO v_id;
    PERFORM master_private.refresh_onboarding(v_org);
    PERFORM master_private.log_event(v_actor,'customer.company_added','company',v_id,v_org,NULL,jsonb_build_object('name',v_name,'document_type',v_code));
    RETURN jsonb_build_object('id',v_id);

  ELSIF p_action = 'customers.link_admin' THEN
    v_actor := master_private.require_permission('customers.access');
    v_org := (p_payload->>'organization_id')::uuid;
    v_email := lower(btrim(coalesce(p_payload->>'email','')));
    v_name := btrim(coalesce(p_payload->>'reason',''));
    IF length(v_name) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe o motivo do vínculo.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.organizations WHERE id=v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Organização não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT count(*) INTO v_count FROM auth.users WHERE lower(email)=v_email;
    IF v_count<>1 THEN RAISE EXCEPTION 'É necessário informar uma conta existente e única.' USING ERRCODE='22023'; END IF;
    SELECT id INTO v_id FROM auth.users WHERE lower(email)=v_email;
    SELECT to_jsonb(m) INTO v_before FROM public.organization_memberships m WHERE organization_id=v_org AND user_id=v_id;
    INSERT INTO public.organization_memberships(organization_id,user_id,role,ativo,invited_by)
      VALUES(v_org,v_id,'owner',true,v_actor)
      ON CONFLICT(organization_id,user_id) DO UPDATE SET role='owner',ativo=true,invited_by=v_actor,updated_at=now();
    PERFORM master_private.refresh_onboarding(v_org);
    PERFORM master_private.log_event(v_actor,'customer.admin_linked','organization_membership',v_id,v_org,v_before,jsonb_build_object('role','owner','active',true,'reason',v_name));
    RETURN jsonb_build_object('user_id',v_id);

  ELSIF p_action = 'plans.list' THEN
    v_actor := master_private.require_permission('plans.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.name),'[]'::jsonb) INTO v_result FROM (
      SELECT p.id,p.code,p.name,p.description,p.status,p.created_at,
        pv.id AS version_id,pv.version,pv.monthly_cents,pv.employee_limit,pv.features
      FROM master_private.plans p
      LEFT JOIN LATERAL (SELECT * FROM master_private.plan_versions x WHERE x.plan_id=p.id ORDER BY x.version DESC LIMIT 1) pv ON true
      ORDER BY p.name LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'plans.create' THEN
    v_actor := master_private.require_permission('plans.write');
    v_name := btrim(coalesce(p_payload->>'name',''));
    v_code := lower(btrim(coalesce(p_payload->>'code','')));
    IF length(v_name) NOT BETWEEN 2 AND 100 OR v_code !~ '^[a-z0-9][a-z0-9_-]{1,39}$' THEN
      RAISE EXCEPTION 'Informe nome e código válidos para o plano.' USING ERRCODE='22023';
    END IF;
    v_amount := NULLIF(p_payload->>'monthly_cents','')::bigint;
    v_limit := NULLIF(p_payload->>'employee_limit','')::integer;
    IF v_amount < 0 OR v_limit <= 0 THEN RAISE EXCEPTION 'Preço ou limite inválido.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.plans(code,name,description,created_by) VALUES (v_code,v_name,left(coalesce(p_payload->>'description',''),1000),v_actor) RETURNING id INTO v_plan;
    INSERT INTO master_private.plan_versions(plan_id,version,monthly_cents,employee_limit,created_by) VALUES (v_plan,1,v_amount,v_limit,v_actor) RETURNING id INTO v_version;
    PERFORM master_private.log_event(v_actor,'plan.created','plan',v_plan,NULL,NULL,jsonb_build_object('code',v_code,'name',v_name,'version',1,'monthly_cents',v_amount,'employee_limit',v_limit,'status','draft'));
    RETURN jsonb_build_object('id',v_plan,'version_id',v_version,'status','draft');

  ELSIF p_action = 'plans.version' THEN
    v_actor := master_private.require_permission('plans.write');
    v_plan := (p_payload->>'plan_id')::uuid;
    SELECT status INTO v_status FROM master_private.plans WHERE id=v_plan AND status <> 'archived' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado.' USING ERRCODE='22023'; END IF;
    v_amount := NULLIF(p_payload->>'monthly_cents','')::bigint;
    v_limit := NULLIF(p_payload->>'employee_limit','')::integer;
    IF v_amount < 0 OR v_limit <= 0 THEN RAISE EXCEPTION 'Preço ou limite inválido.' USING ERRCODE='22023'; END IF;
    IF v_status='active' THEN
      PERFORM master_private.require_permission('plans.publish');
      IF v_amount IS NULL THEN RAISE EXCEPTION 'Uma versão ativa precisa ter preço definido.' USING ERRCODE='22023'; END IF;
    END IF;
    SELECT coalesce(max(version),0)+1 INTO v_count FROM master_private.plan_versions WHERE plan_id=v_plan;
    INSERT INTO master_private.plan_versions(plan_id,version,monthly_cents,employee_limit,created_by) VALUES (v_plan,v_count,v_amount,v_limit,v_actor) RETURNING id INTO v_version;
    PERFORM master_private.log_event(v_actor,'plan.versioned','plan',v_plan,NULL,NULL,jsonb_build_object('version',v_count,'monthly_cents',v_amount,'employee_limit',v_limit));
    RETURN jsonb_build_object('id',v_plan,'version_id',v_version,'version',v_count);

  ELSIF p_action = 'plans.set_status' THEN
    v_actor := master_private.require_permission('plans.publish');
    v_plan := (p_payload->>'plan_id')::uuid;
    v_status := coalesce(p_payload->>'status','');
    IF v_status NOT IN ('active','archived') THEN RAISE EXCEPTION 'Situação de plano inválida.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(p) INTO v_before FROM master_private.plans p WHERE id=v_plan FOR UPDATE;
    IF v_before IS NULL THEN RAISE EXCEPTION 'Plano não encontrado.' USING ERRCODE='22023'; END IF;
    IF v_status='active' AND (SELECT monthly_cents FROM master_private.plan_versions WHERE plan_id=v_plan ORDER BY version DESC LIMIT 1) IS NULL THEN
      RAISE EXCEPTION 'Defina o preço antes de ativar o plano.' USING ERRCODE='22023';
    END IF;
    UPDATE master_private.plans SET status=v_status WHERE id=v_plan;
    PERFORM master_private.log_event(v_actor,'plan.status_changed','plan',v_plan,NULL,jsonb_build_object('status',v_before->>'status'),jsonb_build_object('status',v_status));
    RETURN jsonb_build_object('id',v_plan,'status',v_status);

  ELSIF p_action = 'plans.assign_terms' THEN
    v_actor := master_private.require_permission('terms.write');
    v_org := (p_payload->>'organization_id')::uuid;
    v_version := (p_payload->>'version_id')::uuid;
    v_amount := NULLIF(p_payload->>'monthly_cents','')::bigint;
    v_date := (p_payload->>'starts_on')::date;
    IF v_org IS NULL OR v_version IS NULL OR v_date IS NULL OR v_amount IS NULL OR v_amount < 0 THEN RAISE EXCEPTION 'Condições comerciais inválidas.' USING ERRCODE='22023'; END IF;
    IF v_date > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Agendamento futuro ainda não está disponível.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.organization_subscriptions WHERE organization_id=v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura existente não encontrada.' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM master_private.plan_versions pv JOIN master_private.plans p ON p.id=pv.plan_id WHERE pv.id=v_version AND p.status='active';
    IF NOT FOUND THEN RAISE EXCEPTION 'Selecione uma versão de plano ativo.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(t) INTO v_before FROM master_private.subscription_terms t WHERE organization_id=v_org;
    INSERT INTO master_private.subscription_terms(organization_id,plan_version_id,monthly_cents,starts_on,created_by)
      VALUES(v_org,v_version,v_amount,v_date,v_actor)
      ON CONFLICT (organization_id) DO UPDATE SET plan_version_id=excluded.plan_version_id,monthly_cents=excluded.monthly_cents,
        starts_on=excluded.starts_on,created_by=excluded.created_by,updated_at=now();
    PERFORM master_private.log_event(v_actor,'subscription.terms_assigned','subscription',v_org,v_org,v_before,jsonb_build_object('version_id',v_version,'monthly_cents',v_amount,'starts_on',v_date));
    RETURN jsonb_build_object('organization_id',v_org);

  ELSIF p_action = 'billing.list' THEN
    v_actor := master_private.require_permission('billing.read');
    v_limit := least(greatest(coalesce((p_payload->>'limit')::integer,25),1),100);
    v_offset := greatest(coalesce((p_payload->>'offset')::integer,0),0);
    SELECT count(*) INTO v_count FROM master_private.invoices;
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT i.id,i.organization_id,o.nome AS organization_name,i.description,i.amount_cents,i.due_on,
        CASE WHEN i.status IN ('issued','partial') AND i.due_on < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'overdue' ELSE i.status END AS status,i.created_at,
        coalesce(p.paid_cents,0) AS paid_cents, i.amount_cents-coalesce(p.paid_cents,0) AS balance_cents
      FROM master_private.invoices i JOIN public.organizations o ON o.id=i.organization_id
      LEFT JOIN (SELECT pay.invoice_id,sum(pay.amount_cents-coalesce(adj.adjusted,0)) AS paid_cents FROM master_private.payments pay
        LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) adj ON adj.payment_id=pay.id GROUP BY pay.invoice_id) p ON p.invoice_id=i.id
      ORDER BY i.created_at DESC,i.id LIMIT v_limit OFFSET v_offset
    ) r;
    RETURN jsonb_build_object('items',v_result,'total',v_count,'limit',v_limit,'offset',v_offset);

  ELSIF p_action = 'billing.get' THEN
    v_actor := master_private.require_permission('billing.read');
    v_id := (p_payload->>'invoice_id')::uuid;
    SELECT jsonb_build_object('id',i.id,'organization_name',o.nome,'description',i.description,'amount_cents',i.amount_cents,
      'due_on',i.due_on,'status',i.status,'payments',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.paid_on DESC,r.created_at DESC) FROM (
        SELECT p.id,p.amount_cents,p.paid_on,p.method,p.created_at,coalesce(a.adjusted_cents,0) AS adjusted_cents,
          p.amount_cents-coalesce(a.adjusted_cents,0) AS refundable_cents
        FROM master_private.payments p LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted_cents FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id
        WHERE p.invoice_id=i.id) r),'[]'::jsonb)) INTO v_result
    FROM master_private.invoices i JOIN public.organizations o ON o.id=i.organization_id WHERE i.id=v_id;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='22023'; END IF;
    RETURN v_result;

  ELSIF p_action = 'billing.create_invoice' THEN
    v_actor := master_private.require_permission('billing.write');
    v_org := (p_payload->>'organization_id')::uuid;
    v_request := (p_payload->>'request_id')::uuid;
    v_amount := (p_payload->>'amount_cents')::bigint;
    v_date := (p_payload->>'due_on')::date;
    v_name := btrim(coalesce(p_payload->>'description',''));
    IF v_org IS NULL OR v_request IS NULL OR v_amount IS NULL OR v_amount <= 0 OR v_date IS NULL OR length(v_name) NOT BETWEEN 2 AND 250 THEN
      RAISE EXCEPTION 'Informe cliente, descrição, vencimento e valor válidos.' USING ERRCODE='22023';
    END IF;
    SELECT * INTO v_row FROM master_private.invoices WHERE request_id=v_request;
    IF FOUND THEN
      IF v_row.organization_id<>v_org OR v_row.amount_cents<>v_amount OR v_row.due_on<>v_date OR v_row.description<>v_name THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505';
      END IF;
      RETURN jsonb_build_object('id',v_row.id,'replayed',true);
    END IF;
    INSERT INTO master_private.invoices (organization_id,description,amount_cents,due_on,request_id,created_by)
      VALUES (v_org,v_name,v_amount,v_date,v_request,v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'invoice.created','invoice',v_id,v_org,NULL,jsonb_build_object('amount_cents',v_amount,'due_on',v_date,'description',v_name));
    RETURN jsonb_build_object('id',v_id,'replayed',false);

  ELSIF p_action = 'billing.record_payment' THEN
    v_actor := master_private.require_permission('billing.write');
    v_id := (p_payload->>'invoice_id')::uuid;
    v_request := (p_payload->>'request_id')::uuid;
    v_amount := (p_payload->>'amount_cents')::bigint;
    v_date := (p_payload->>'paid_on')::date;
    v_code := coalesce(p_payload->>'method','');
    IF v_id IS NULL OR v_request IS NULL OR v_amount IS NULL OR v_amount <= 0 OR v_date IS NULL OR v_code NOT IN ('pix','boleto','card','transfer','cash','other') THEN
      RAISE EXCEPTION 'Dados do pagamento inválidos.' USING ERRCODE='22023';
    END IF;
    SELECT * INTO v_row FROM master_private.invoices WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(p) INTO v_result FROM master_private.payments p WHERE p.request_id=v_request;
    IF v_result IS NOT NULL THEN
      IF (v_result->>'invoice_id')::uuid<>v_id OR (v_result->>'amount_cents')::bigint<>v_amount OR (v_result->>'paid_on')::date<>v_date OR v_result->>'method'<>v_code THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505';
      END IF;
      RETURN jsonb_build_object('id',v_result->>'id','replayed',true);
    END IF;
    IF v_row.status IN ('paid','cancelled') THEN RAISE EXCEPTION 'Fatura não aceita novos pagamentos.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(sum(p.amount_cents-coalesce(a.adjusted,0)),0) INTO v_paid FROM master_private.payments p
      LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id WHERE p.invoice_id=v_id;
    IF v_amount > v_row.amount_cents-v_paid THEN RAISE EXCEPTION 'O pagamento excede o saldo da fatura.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.payments (invoice_id,amount_cents,paid_on,method,request_id,created_by)
      VALUES (v_id,v_amount,v_date,v_code,v_request,v_actor) RETURNING id INTO v_plan;
    v_status := CASE WHEN v_paid+v_amount=v_row.amount_cents THEN 'paid' ELSE 'partial' END;
    UPDATE master_private.invoices SET status=v_status WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'payment.recorded','payment',v_plan,v_row.organization_id,NULL,jsonb_build_object('invoice_id',v_id,'amount_cents',v_amount,'paid_on',v_date,'method',v_code));
    RETURN jsonb_build_object('id',v_plan,'invoice_status',v_status,'replayed',false);

  ELSIF p_action = 'billing.record_refund' THEN
    v_actor := master_private.require_permission('billing.write');
    v_plan := (p_payload->>'payment_id')::uuid;
    v_request := (p_payload->>'request_id')::uuid;
    v_amount := (p_payload->>'amount_cents')::bigint;
    v_date := (p_payload->>'adjusted_on')::date;
    v_name := btrim(coalesce(p_payload->>'reason',''));
    IF v_plan IS NULL OR v_request IS NULL OR v_amount IS NULL OR v_amount<=0 OR v_date IS NULL OR length(v_name) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Dados do reembolso inválidos.' USING ERRCODE='22023';
    END IF;
    SELECT invoice_id INTO v_id FROM master_private.payments WHERE id=v_plan;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Pagamento não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_row FROM master_private.invoices WHERE id=v_id FOR UPDATE;
    SELECT to_jsonb(a) INTO v_result FROM master_private.payment_adjustments a WHERE a.request_id=v_request;
    IF v_result IS NOT NULL THEN
      IF (v_result->>'payment_id')::uuid<>v_plan OR (v_result->>'amount_cents')::bigint<>v_amount OR (v_result->>'adjusted_on')::date<>v_date OR v_result->>'reason'<>v_name THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505';
      END IF;
      RETURN jsonb_build_object('id',v_result->>'id','replayed',true);
    END IF;
    SELECT p.amount_cents-coalesce(sum(a.amount_cents),0) INTO v_paid FROM master_private.payments p
      LEFT JOIN master_private.payment_adjustments a ON a.payment_id=p.id WHERE p.id=v_plan GROUP BY p.id,p.amount_cents;
    IF v_amount>v_paid THEN RAISE EXCEPTION 'O reembolso excede o valor disponível do pagamento.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.payment_adjustments(payment_id,amount_cents,adjusted_on,reason,request_id,created_by)
      VALUES(v_plan,v_amount,v_date,v_name,v_request,v_actor) RETURNING id INTO v_version;
    SELECT coalesce(sum(p.amount_cents-coalesce(a.adjusted,0)),0) INTO v_paid FROM master_private.payments p
      LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id WHERE p.invoice_id=v_id;
    v_status:=CASE WHEN v_paid=0 THEN 'issued' WHEN v_paid<v_row.amount_cents THEN 'partial' ELSE 'paid' END;
    UPDATE master_private.invoices SET status=v_status WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'payment.refund_recorded','refund',v_version,v_row.organization_id,NULL,
      jsonb_build_object('payment_id',v_plan,'invoice_id',v_id,'amount_cents',v_amount,'adjusted_on',v_date,'reason',v_name));
    RETURN jsonb_build_object('id',v_version,'invoice_status',v_status,'replayed',false);

  ELSIF p_action = 'billing.cancel_invoice' THEN
    v_actor := master_private.require_permission('billing.write');
    v_id := (p_payload->>'invoice_id')::uuid;
    v_name := btrim(coalesce(p_payload->>'reason',''));
    IF v_id IS NULL OR length(v_name) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe o motivo do cancelamento.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_row FROM master_private.invoices WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='22023'; END IF;
    IF v_row.status='cancelled' THEN RETURN jsonb_build_object('id',v_id,'replayed',true); END IF;
    SELECT coalesce(sum(p.amount_cents-coalesce(a.adjusted,0)),0) INTO v_paid FROM master_private.payments p
      LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) a ON a.payment_id=p.id WHERE p.invoice_id=v_id;
    IF v_paid>0 THEN RAISE EXCEPTION 'Registre os reembolsos antes de cancelar uma fatura com pagamentos.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.invoices SET status='cancelled' WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'invoice.cancelled','invoice',v_id,v_row.organization_id,jsonb_build_object('status',v_row.status),jsonb_build_object('status','cancelled','reason',v_name));
    RETURN jsonb_build_object('id',v_id,'replayed',false);

  ELSIF p_action = 'kiosks.list' THEN
    v_actor := master_private.require_permission('kiosks.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.organization_name,r.name),'[]'::jsonb) INTO v_result FROM (
      SELECT k.id,k.name,k.status,k.last_seen_at,k.created_at,o.nome AS organization_name,c.nome AS company_name,
        CASE WHEN k.status='revoked' THEN 'desativado' WHEN k.last_seen_at IS NULL THEN 'não monitorado'
          WHEN k.last_seen_at < now()-interval '15 minutes' THEN 'sem comunicação recente' ELSE 'com comunicação recente' END AS connection_status
      FROM public.kiosk_devices k JOIN public.organizations o ON o.id=k.organization_id
      LEFT JOIN public.companies c ON c.id=k.company_id ORDER BY o.nome,k.name LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'costs.list' THEN
    v_actor := master_private.require_permission('costs.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.period_month DESC,r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT c.id,c.category,c.description,c.amount_cents,c.period_month,c.confidence,c.created_at,o.nome AS organization_name
      FROM master_private.cost_entries c LEFT JOIN public.organizations o ON o.id=c.organization_id
      ORDER BY c.period_month DESC,c.created_at DESC LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'costs.create' THEN
    v_actor := master_private.require_permission('costs.write');
    v_org := NULLIF(p_payload->>'organization_id','')::uuid;
    v_request := (p_payload->>'request_id')::uuid;
    v_amount := (p_payload->>'amount_cents')::bigint;
    v_date := (p_payload->>'period_month')::date;
    v_name := btrim(coalesce(p_payload->>'description',''));
    v_code := coalesce(p_payload->>'category','');
    v_status := coalesce(p_payload->>'confidence','');
    IF v_request IS NULL OR v_amount IS NULL OR v_amount<0 OR v_date IS NULL OR extract(day FROM v_date)<>1 OR length(v_name) NOT BETWEEN 2 AND 250
      OR v_code NOT IN ('infrastructure','biometrics','storage','support','payments','communications','other') OR v_status NOT IN ('estimated','confirmed') THEN
      RAISE EXCEPTION 'Dados do custo inválidos.' USING ERRCODE='22023';
    END IF;
    SELECT * INTO v_row FROM master_private.cost_entries WHERE request_id=v_request;
    IF FOUND THEN
      IF v_row.organization_id IS DISTINCT FROM v_org OR v_row.amount_cents<>v_amount OR v_row.period_month<>v_date OR v_row.description<>v_name OR v_row.category<>v_code OR v_row.confidence<>v_status THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505';
      END IF;
      RETURN jsonb_build_object('id',v_row.id,'replayed',true);
    END IF;
    INSERT INTO master_private.cost_entries(organization_id,category,description,amount_cents,period_month,confidence,request_id,created_by)
      VALUES(v_org,v_code,v_name,v_amount,v_date,v_status,v_request,v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'cost.created','cost',v_id,v_org,NULL,jsonb_build_object('amount_cents',v_amount,'period_month',v_date,'category',v_code,'confidence',v_status));
    RETURN jsonb_build_object('id',v_id,'replayed',false);

  ELSIF p_action = 'profitability.list' THEN
    v_actor := master_private.require_permission('costs.read');
    PERFORM master_private.require_permission('billing.read');
    v_date := coalesce(NULLIF(p_payload->>'period_month','')::date,date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo')::date);
    IF extract(day FROM v_date)<>1 THEN RAISE EXCEPTION 'Competência inválida.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.organization_name),'[]'::jsonb) INTO v_result FROM (
      SELECT o.id AS organization_id,o.nome AS organization_name,t.monthly_cents,
        CASE WHEN c.entries>0 THEN c.amount_cents ELSE NULL END AS cost_cents,
        CASE WHEN c.entries>0 AND t.monthly_cents IS NOT NULL THEN t.monthly_cents-c.amount_cents ELSE NULL END AS margin_cents,
        coalesce(c.entries,0) AS cost_entries,coalesce(c.estimated_entries,0) AS estimated_entries
      FROM public.organizations o
      LEFT JOIN master_private.subscription_terms t ON t.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS entries,sum(amount_cents) AS amount_cents,
        count(*) FILTER (WHERE confidence='estimated') AS estimated_entries
        FROM master_private.cost_entries WHERE period_month=v_date AND organization_id IS NOT NULL GROUP BY organization_id) c ON c.organization_id=o.id
      WHERE t.organization_id IS NOT NULL OR c.organization_id IS NOT NULL
      ORDER BY o.nome,o.id LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result,'period_month',v_date);

  ELSIF p_action = 'leads.list' THEN
    v_actor := master_private.require_permission('leads.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.updated_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT id,name,contact_email,stage,expected_employees,estimated_cents,notes,created_at,updated_at
      FROM master_private.leads ORDER BY updated_at DESC,id LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'leads.create' THEN
    v_actor := master_private.require_permission('leads.write');
    v_name := btrim(coalesce(p_payload->>'name',''));
    v_email := nullif(lower(btrim(coalesce(p_payload->>'contact_email',''))),'');
    v_limit := NULLIF(p_payload->>'expected_employees','')::integer;
    v_amount := NULLIF(p_payload->>'estimated_cents','')::bigint;
    IF length(v_name) NOT BETWEEN 2 AND 150 OR v_limit<=0 OR v_amount<0 OR
      (v_email IS NOT NULL AND (length(v_email)>254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')) THEN
      RAISE EXCEPTION 'Dados da oportunidade inválidos.' USING ERRCODE='22023';
    END IF;
    INSERT INTO master_private.leads(name,contact_email,expected_employees,estimated_cents,notes,created_by)
      VALUES(v_name,v_email,v_limit,v_amount,left(coalesce(p_payload->>'notes',''),3000),v_actor) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'lead.created','lead',v_id,NULL,NULL,jsonb_build_object('name',v_name));
    RETURN jsonb_build_object('id',v_id);

  ELSIF p_action = 'leads.move' THEN
    v_actor := master_private.require_permission('leads.write');
    v_id := (p_payload->>'lead_id')::uuid;
    v_status := coalesce(p_payload->>'stage','');
    IF v_status NOT IN ('new','contacted','demo','trial','proposal','negotiation','won','lost') THEN RAISE EXCEPTION 'Etapa inválida.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(l) INTO v_before FROM master_private.leads l WHERE id=v_id FOR UPDATE;
    IF v_before IS NULL THEN RAISE EXCEPTION 'Oportunidade não encontrada.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.leads SET stage=v_status,updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'lead.stage_changed','lead',v_id,NULL,jsonb_build_object('stage',v_before->>'stage'),jsonb_build_object('stage',v_status));
    RETURN jsonb_build_object('id',v_id);

  ELSIF p_action = 'support.list' THEN
    v_actor := master_private.require_permission('support.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.updated_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT t.id,t.subject,t.description,t.priority,t.status,t.visible_to_customer,t.created_at,t.updated_at,o.nome AS organization_name
      FROM master_private.support_tickets t JOIN public.organizations o ON o.id=t.organization_id ORDER BY t.updated_at DESC,t.id LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'support.create' THEN
    v_actor := master_private.require_permission('support.write');
    v_org := (p_payload->>'organization_id')::uuid;
    v_name := btrim(coalesce(p_payload->>'subject',''));
    v_code := btrim(coalesce(p_payload->>'description',''));
    v_status := coalesce(p_payload->>'priority','normal');
    IF v_org IS NULL OR length(v_name) NOT BETWEEN 2 AND 200 OR length(v_code) NOT BETWEEN 2 AND 5000 OR v_status NOT IN ('low','normal','high','urgent') THEN
      RAISE EXCEPTION 'Dados do chamado inválidos.' USING ERRCODE='22023';
    END IF;
    INSERT INTO master_private.support_tickets(organization_id,subject,description,priority,created_by,visible_to_customer)
      VALUES(v_org,v_name,v_code,v_status,v_actor,coalesce((p_payload->>'visible_to_customer')::boolean,false)) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_actor,'ticket.created','ticket',v_id,v_org,NULL,jsonb_build_object('subject',v_name,'priority',v_status,'visible_to_customer',coalesce((p_payload->>'visible_to_customer')::boolean,false)));
    RETURN jsonb_build_object('id',v_id);

  ELSIF p_action = 'support.thread' THEN
    v_actor := master_private.require_permission('support.read');
    v_id := (p_payload->>'ticket_id')::uuid;
    SELECT jsonb_build_object('id',t.id,'subject',t.subject,'description',t.description,'status',t.status,'visible_to_customer',t.visible_to_customer,
      'messages',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at,m.id) FROM (
        SELECT id,content,visibility,created_at,author_id FROM master_private.support_messages WHERE ticket_id=t.id ORDER BY created_at,id LIMIT 500) m),'[]'::jsonb))
      INTO v_result FROM master_private.support_tickets t WHERE t.id=v_id;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.' USING ERRCODE='22023'; END IF;
    RETURN v_result;

  ELSIF p_action = 'support.reply' THEN
    v_actor := master_private.require_permission('support.write');
    v_id := (p_payload->>'ticket_id')::uuid;v_request := (p_payload->>'request_id')::uuid;
    v_search := btrim(coalesce(p_payload->>'content',''));v_status:=coalesce(p_payload->>'visibility','internal');
    IF v_id IS NULL OR v_request IS NULL OR length(v_search) NOT BETWEEN 1 AND 5000 OR v_status NOT IN ('internal','public') THEN
      RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_row FROM master_private.support_tickets WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chamado não encontrado.' USING ERRCODE='22023'; END IF;
    IF v_status='public' AND NOT v_row.visible_to_customer THEN RAISE EXCEPTION 'Este chamado é interno.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(m) INTO v_before FROM master_private.support_messages m WHERE request_id=v_request;
    IF v_before IS NOT NULL THEN
      IF (v_before->>'ticket_id')::uuid<>v_id OR (v_before->>'author_id')::uuid<>v_actor OR v_before->>'content'<>v_search OR v_before->>'visibility'<>v_status THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_before->>'id','replayed',true);
    END IF;
    IF v_row.status='closed' THEN RAISE EXCEPTION 'Chamado encerrado não aceita respostas.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.support_messages(ticket_id,author_id,visibility,content,request_id) VALUES(v_id,v_actor,v_status,v_search,v_request) RETURNING id INTO v_version;
    UPDATE master_private.support_tickets SET updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'ticket.message_created','ticket',v_id,v_row.organization_id,NULL,jsonb_build_object('visibility',v_status));
    RETURN jsonb_build_object('id',v_version,'replayed',false);

  ELSIF p_action = 'support.status' THEN
    v_actor := master_private.require_permission('support.write');
    v_id := (p_payload->>'ticket_id')::uuid;
    v_status := coalesce(p_payload->>'status','');
    IF v_status NOT IN ('open','in_progress','waiting_customer','resolved','closed') THEN RAISE EXCEPTION 'Situação inválida.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(t),t.organization_id INTO v_before,v_org FROM master_private.support_tickets t WHERE id=v_id FOR UPDATE;
    IF v_before IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.support_tickets SET status=v_status,updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'ticket.status_changed','ticket',v_id,v_org,jsonb_build_object('status',v_before->>'status'),jsonb_build_object('status',v_status));
    RETURN jsonb_build_object('id',v_id);

  ELSIF p_action = 'requests.list' THEN
    v_actor := master_private.require_permission('requests.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT r.id,r.kind,r.description,r.status,r.created_at,r.updated_at,o.nome AS organization_name
      FROM master_private.client_requests r JOIN public.organizations o ON o.id=r.organization_id ORDER BY r.created_at DESC,r.id LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'requests.status' THEN
    v_actor := master_private.require_permission('requests.write');
    v_id := (p_payload->>'request_id')::uuid;
    v_status := coalesce(p_payload->>'status','');
    IF v_status NOT IN ('open','in_progress','resolved') THEN RAISE EXCEPTION 'Situação inválida.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(r),r.organization_id INTO v_before,v_org FROM master_private.client_requests r WHERE id=v_id FOR UPDATE;
    IF v_before IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.client_requests SET status=v_status,updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'request.status_changed','client_request',v_id,v_org,jsonb_build_object('status',v_before->>'status'),jsonb_build_object('status',v_status));
    RETURN jsonb_build_object('id',v_id);

  ELSIF p_action = 'contracts.list' THEN
    v_actor := master_private.require_permission('contracts.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT c.id,c.title,c.organization_id,o.nome AS organization_name,c.created_at,
        v.id AS version_id,v.version,v.status,v.content_hash,v.offered_at,a.accepted_at
      FROM master_private.contracts c JOIN public.organizations o ON o.id=c.organization_id
      JOIN LATERAL(SELECT * FROM master_private.contract_versions x WHERE x.contract_id=c.id ORDER BY x.version DESC LIMIT 1) v ON true
      LEFT JOIN master_private.contract_acceptances a ON a.version_id=v.id
      ORDER BY c.created_at DESC,c.id LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'contracts.versions' THEN
    v_actor := master_private.require_permission('contracts.read');
    v_id := (p_payload->>'contract_id')::uuid;
    IF NOT EXISTS(SELECT 1 FROM master_private.contracts WHERE id=v_id) THEN RAISE EXCEPTION 'Contrato não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.version DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT v.id,v.version,v.status,v.content_hash,v.created_at,a.accepted_at
      FROM master_private.contract_versions v LEFT JOIN master_private.contract_acceptances a ON a.version_id=v.id
      WHERE v.contract_id=v_id ORDER BY v.version DESC LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'contracts.get' THEN
    v_actor := master_private.require_permission('contracts.read');
    v_version := (p_payload->>'version_id')::uuid;
    SELECT jsonb_build_object('id',v.id,'contract_id',c.id,'title',c.title,'organization_name',o.nome,
      'version',v.version,'content',v.content,'content_hash',v.content_hash,'status',v.status,'offered_at',v.offered_at,'accepted_at',a.accepted_at)
    INTO v_result FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id
      JOIN public.organizations o ON o.id=c.organization_id LEFT JOIN master_private.contract_acceptances a ON a.version_id=v.id WHERE v.id=v_version;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Contrato não encontrado.' USING ERRCODE='22023'; END IF;
    RETURN v_result;

  ELSIF p_action = 'contracts.create' THEN
    v_actor := master_private.require_permission('contracts.write');
    v_org := (p_payload->>'organization_id')::uuid;
    v_name := btrim(coalesce(p_payload->>'title',''));
    v_search := coalesce(p_payload->>'content','');
    IF v_org IS NULL OR length(v_name) NOT BETWEEN 2 AND 150 OR length(btrim(v_search)) NOT BETWEEN 20 AND 20000 THEN
      RAISE EXCEPTION 'Informe cliente, título e conteúdo válidos.' USING ERRCODE='22023'; END IF;
    v_code:=encode(sha256(convert_to(v_search,'UTF8')),'hex');
    INSERT INTO master_private.contracts(organization_id,title,created_by) VALUES(v_org,v_name,v_actor) RETURNING id INTO v_id;
    INSERT INTO master_private.contract_versions(contract_id,version,content,content_hash,created_by)
      VALUES(v_id,1,v_search,v_code,v_actor) RETURNING id INTO v_version;
    PERFORM master_private.log_event(v_actor,'contract.created','contract',v_id,v_org,NULL,jsonb_build_object('title',v_name,'version',1,'content_hash',v_code));
    RETURN jsonb_build_object('id',v_id,'version_id',v_version);

  ELSIF p_action = 'contracts.new_version' THEN
    v_actor := master_private.require_permission('contracts.write');
    v_id := (p_payload->>'contract_id')::uuid;
    v_search := coalesce(p_payload->>'content','');
    IF length(btrim(v_search)) NOT BETWEEN 20 AND 20000 THEN RAISE EXCEPTION 'Conteúdo contratual inválido.' USING ERRCODE='22023'; END IF;
    SELECT organization_id INTO v_org FROM master_private.contracts WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contrato não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT coalesce(max(version),0)+1 INTO v_count FROM master_private.contract_versions WHERE contract_id=v_id;
    v_code:=encode(sha256(convert_to(v_search,'UTF8')),'hex');
    INSERT INTO master_private.contract_versions(contract_id,version,content,content_hash,created_by)
      VALUES(v_id,v_count,v_search,v_code,v_actor) RETURNING id INTO v_version;
    PERFORM master_private.log_event(v_actor,'contract.versioned','contract',v_id,v_org,NULL,jsonb_build_object('version',v_count,'content_hash',v_code));
    RETURN jsonb_build_object('id',v_id,'version_id',v_version,'version',v_count);

  ELSIF p_action = 'contracts.offer' THEN
    v_actor := master_private.require_permission('contracts.write');
    v_version := (p_payload->>'version_id')::uuid;
    SELECT v.*,c.organization_id INTO v_row FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id WHERE v.id=v_version FOR UPDATE OF v;
    IF NOT FOUND THEN RAISE EXCEPTION 'Versão não encontrada.' USING ERRCODE='22023'; END IF;
    IF v_row.status='offered' THEN RETURN jsonb_build_object('id',v_version,'replayed',true); END IF;
    IF v_row.status<>'draft' THEN RAISE EXCEPTION 'Esta versão não pode ser disponibilizada.' USING ERRCODE='22023'; END IF;
    IF EXISTS(SELECT 1 FROM master_private.contract_versions WHERE contract_id=v_row.contract_id AND version>v_row.version) THEN
      RAISE EXCEPTION 'Somente a versão mais recente pode ser disponibilizada.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.contract_versions SET status='superseded' WHERE contract_id=v_row.contract_id AND status='offered';
    UPDATE master_private.contract_versions SET status='offered',offered_at=now() WHERE id=v_version;
    PERFORM master_private.log_event(v_actor,'contract.offered','contract_version',v_version,v_row.organization_id,NULL,jsonb_build_object('content_hash',v_row.content_hash));
    RETURN jsonb_build_object('id',v_version,'replayed',false);

  ELSIF p_action = 'reports.customers' THEN
    v_actor := master_private.require_permission('reports.export');
    PERFORM master_private.require_permission('customers.read');
    v_search:=left(btrim(coalesce(p_payload->>'search','')),120);
    SELECT count(*) INTO v_count FROM public.organizations o WHERE v_search='' OR o.nome ILIKE '%'||v_search||'%';
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.nome),'[]'::jsonb) INTO v_result FROM (
      SELECT o.nome,o.slug,o.status,s.plan,s.status AS subscription_status,s.employee_limit,coalesce(e.employees,0) AS employees
      FROM public.organizations o LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
      LEFT JOIN (SELECT organization_id,count(*) AS employees FROM public.employees WHERE ativo GROUP BY organization_id) e ON e.organization_id=o.id
      WHERE v_search='' OR o.nome ILIKE '%'||v_search||'%' ORDER BY o.nome,o.id LIMIT 1000
    ) r;
    PERFORM master_private.log_event(v_actor,'report.customers_exported','report',NULL,NULL,NULL,jsonb_build_object('count',least(v_count,1000),'partial',v_count>1000));
    RETURN jsonb_build_object('items',v_result,'total',v_count,'partial',v_count>1000);

  ELSIF p_action = 'reports.invoices' THEN
    v_actor := master_private.require_permission('reports.export');
    PERFORM master_private.require_permission('billing.read');
    SELECT count(*) INTO v_count FROM master_private.invoices;
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT o.nome AS organization_name,i.description,i.amount_cents,i.due_on,
        CASE WHEN i.status IN ('issued','partial') AND i.due_on<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'overdue' ELSE i.status END AS status,
        i.created_at,coalesce(p.paid_cents,0) AS paid_cents,i.amount_cents-coalesce(p.paid_cents,0) AS balance_cents
      FROM master_private.invoices i JOIN public.organizations o ON o.id=i.organization_id
      LEFT JOIN (SELECT pay.invoice_id,sum(pay.amount_cents-coalesce(adj.adjusted,0)) AS paid_cents FROM master_private.payments pay
        LEFT JOIN (SELECT payment_id,sum(amount_cents) AS adjusted FROM master_private.payment_adjustments GROUP BY payment_id) adj ON adj.payment_id=pay.id GROUP BY pay.invoice_id) p ON p.invoice_id=i.id
      ORDER BY i.created_at DESC,i.id LIMIT 1000
    ) r;
    PERFORM master_private.log_event(v_actor,'report.invoices_exported','report',NULL,NULL,NULL,jsonb_build_object('count',least(v_count,1000),'partial',v_count>1000));
    RETURN jsonb_build_object('items',v_result,'total',v_count,'partial',v_count>1000);

  ELSIF p_action = 'audit.list' THEN
    v_actor := master_private.require_permission('audit.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT a.id,a.action,a.entity_type,a.entity_id,a.organization_id,a.created_at,s.display_name AS actor_name
      FROM master_private.audit_events a LEFT JOIN master_private.staff s ON s.user_id=a.actor_id
      ORDER BY a.created_at DESC,a.id LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'integrations.events' THEN
    v_actor := master_private.require_permission('integrations.read');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.received_at DESC),'[]'::jsonb) INTO v_result FROM (
      SELECT event_id,event_type,processing_status,received_at FROM master_private.gateway_events ORDER BY received_at DESC LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result,'pending',(SELECT count(*) FROM master_private.gateway_events WHERE processing_status='pending'));

  ELSIF p_action = 'team.list' THEN
    v_actor := master_private.require_permission('team.manage');
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.display_name),'[]'::jsonb) INTO v_result FROM (
      SELECT s.user_id,s.display_name,s.role,s.active,s.created_at,u.email
      FROM master_private.staff s JOIN auth.users u ON u.id=s.user_id ORDER BY s.display_name LIMIT 100
    ) r;
    RETURN jsonb_build_object('items',v_result);

  ELSIF p_action = 'team.assign' THEN
    v_actor := master_private.require_permission('team.manage');
    PERFORM pg_advisory_xact_lock(hashtextextended('wf-master-staff',0));
    v_actor := master_private.require_permission('team.manage');
    v_email := lower(btrim(coalesce(p_payload->>'email','')));
    v_name := btrim(coalesce(p_payload->>'name',''));
    v_role := coalesce(p_payload->>'role','');
    v_search := btrim(coalesce(p_payload->>'reason',''));
    IF length(v_name) NOT BETWEEN 2 AND 120 OR length(v_search) NOT BETWEEN 5 AND 500 OR v_role NOT IN ('owner','admin','finance','sales','support','operations','auditor','viewer') THEN
      RAISE EXCEPTION 'Nome ou perfil inválido.' USING ERRCODE='22023';
    END IF;
    SELECT id INTO v_id FROM auth.users WHERE lower(email)=v_email;
    IF v_id IS NULL THEN RAISE EXCEPTION 'A conta precisa existir antes de receber acesso Master.' USING ERRCODE='22023'; END IF;
    IF v_id=v_actor THEN RAISE EXCEPTION 'O próprio acesso não pode ser alterado por esta ação.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(s) INTO v_before FROM master_private.staff s WHERE s.user_id=v_id;
    INSERT INTO master_private.staff(user_id,display_name,role,active) VALUES(v_id,v_name,v_role,true)
      ON CONFLICT (user_id) DO UPDATE SET display_name=excluded.display_name,role=excluded.role,active=true,updated_at=now();
    PERFORM master_private.log_event(v_actor,'staff.assigned','staff',v_id,NULL,v_before,jsonb_build_object('name',v_name,'role',v_role,'active',true,'reason',v_search));
    RETURN jsonb_build_object('user_id',v_id);

  ELSIF p_action = 'team.revoke' THEN
    v_actor := master_private.require_permission('team.manage');
    PERFORM pg_advisory_xact_lock(hashtextextended('wf-master-staff',0));
    v_actor := master_private.require_permission('team.manage');
    v_id := (p_payload->>'user_id')::uuid;
    v_name := btrim(coalesce(p_payload->>'reason',''));
    IF length(v_name) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Informe o motivo da desativação.' USING ERRCODE='22023'; END IF;
    IF v_id IS NULL OR v_id=v_actor THEN RAISE EXCEPTION 'O próprio acesso não pode ser desativado por esta ação.' USING ERRCODE='22023'; END IF;
    SELECT to_jsonb(s) INTO v_before FROM master_private.staff s WHERE user_id=v_id FOR UPDATE;
    IF v_before IS NULL THEN RAISE EXCEPTION 'Acesso não encontrado.' USING ERRCODE='22023'; END IF;
    IF NOT (v_before->>'active')::boolean THEN RETURN jsonb_build_object('user_id',v_id,'replayed',true); END IF;
    IF v_before->>'role'='owner' AND (SELECT count(*) FROM master_private.staff WHERE role='owner' AND active)<=1 THEN
      RAISE EXCEPTION 'O último proprietário não pode ser desativado.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.staff SET active=false,updated_at=now() WHERE user_id=v_id;
    PERFORM master_private.log_event(v_actor,'staff.revoked','staff',v_id,NULL,jsonb_build_object('role',v_before->>'role','active',true),jsonb_build_object('active',false,'reason',v_name));
    RETURN jsonb_build_object('user_id',v_id,'replayed',false);

  ELSE
    RAISE EXCEPTION 'Ação Master desconhecida.' USING ERRCODE='22023';
  END IF;
END;
$$;

CREATE FUNCTION public.master_saas(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT master_private.api(p_action, p_payload);
$$;

CREATE FUNCTION master_private.client_api(p_action text,p_organization_id uuid,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid:=auth.uid(); v_result jsonb; v_id uuid; v_request uuid; v_kind text; v_description text;
  v_existing master_private.client_requests%ROWTYPE; v_acceptance master_private.contract_acceptances%ROWTYPE;
  v_contract master_private.contract_versions%ROWTYPE; v_ticket master_private.support_tickets%ROWTYPE;
  v_message master_private.support_messages%ROWTYPE; v_subject text;
BEGIN
  IF v_user IS NULL OR NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=p_organization_id AND user_id=v_user AND ativo AND role IN ('owner','admin')) THEN
    RAISE EXCEPTION 'Acesso à assinatura não autorizado.' USING ERRCODE='42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  IF p_action='summary' THEN
    SELECT jsonb_build_object('organization_name',o.nome,'plan',s.plan,'status',s.status,'employee_limit',s.employee_limit,
      'trial_ends_at',s.trial_ends_at,'current_period_ends_at',s.current_period_ends_at,
      'employees',(SELECT count(*) FROM public.employees e WHERE e.organization_id=o.id AND e.ativo),
      'companies',(SELECT count(*) FROM public.companies c WHERE c.organization_id=o.id),
      'commercial_plan',p.name,'monthly_cents',t.monthly_cents,
      'invoices',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at DESC) FROM (
        SELECT invoice.id,invoice.description,invoice.amount_cents,invoice.due_on,
          CASE WHEN invoice.status IN ('issued','partial') AND invoice.due_on<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'overdue' ELSE invoice.status END AS status,
          invoice.created_at FROM master_private.invoices invoice WHERE invoice.organization_id=o.id ORDER BY invoice.created_at DESC LIMIT 50) i),'[]'::jsonb),
      'contracts',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC) FROM (
        SELECT v.id,c.title,v.version,v.status,v.content_hash,v.created_at,a.accepted_at
        FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id
        LEFT JOIN master_private.contract_acceptances a ON a.version_id=v.id
        WHERE c.organization_id=o.id AND v.status IN ('offered','accepted') ORDER BY v.created_at DESC LIMIT 50) r),'[]'::jsonb),
      'tickets',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.updated_at DESC) FROM (
        SELECT id,subject,status,updated_at FROM master_private.support_tickets
        WHERE organization_id=o.id AND visible_to_customer ORDER BY updated_at DESC LIMIT 50) r),'[]'::jsonb),
      'requests',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC) FROM (
        SELECT id,kind,description,status,created_at FROM master_private.client_requests WHERE organization_id=o.id ORDER BY created_at DESC LIMIT 50) r),'[]'::jsonb)) INTO v_result
    FROM public.organizations o JOIN public.organization_subscriptions s ON s.organization_id=o.id
    LEFT JOIN master_private.subscription_terms t ON t.organization_id=o.id
    LEFT JOIN master_private.plan_versions pv ON pv.id=t.plan_version_id
    LEFT JOIN master_private.plans p ON p.id=pv.plan_id WHERE o.id=p_organization_id;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Assinatura não encontrada.' USING ERRCODE='22023'; END IF;
    RETURN v_result;
  ELSIF p_action='contract' THEN
    v_id:=(p_payload->>'version_id')::uuid;
    SELECT jsonb_build_object('id',v.id,'title',c.title,'version',v.version,'content',v.content,
      'content_hash',v.content_hash,'status',v.status,'accepted_at',a.accepted_at) INTO v_result
    FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id
    LEFT JOIN master_private.contract_acceptances a ON a.version_id=v.id
    WHERE v.id=v_id AND c.organization_id=p_organization_id AND v.status IN ('offered','accepted');
    IF v_result IS NULL THEN RAISE EXCEPTION 'Contrato não encontrado.' USING ERRCODE='22023'; END IF;
    RETURN v_result;
  ELSIF p_action='accept_contract' THEN
    v_id:=(p_payload->>'version_id')::uuid; v_request:=(p_payload->>'request_id')::uuid;
    IF v_id IS NULL OR v_request IS NULL OR p_payload->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'Leia o contrato e confirme o aceite.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_acceptance FROM master_private.contract_acceptances WHERE request_id=v_request;
    IF FOUND THEN
      IF v_acceptance.organization_id<>p_organization_id OR v_acceptance.accepted_by<>v_user OR v_acceptance.version_id<>v_id THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_acceptance.id,'replayed',true);
    END IF;
    SELECT v.* INTO v_contract FROM master_private.contract_versions v JOIN master_private.contracts c ON c.id=v.contract_id
      WHERE v.id=v_id AND c.organization_id=p_organization_id FOR UPDATE OF v;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contrato não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_acceptance FROM master_private.contract_acceptances WHERE request_id=v_request;
    IF FOUND THEN
      IF v_acceptance.organization_id<>p_organization_id OR v_acceptance.accepted_by<>v_user OR v_acceptance.version_id<>v_id THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_acceptance.id,'replayed',true);
    END IF;
    IF v_contract.status<>'offered' THEN RAISE EXCEPTION 'Esta versão não está disponível para aceite.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.contract_acceptances(version_id,organization_id,accepted_by,content_hash,request_id)
      VALUES(v_id,p_organization_id,v_user,v_contract.content_hash,v_request) RETURNING id INTO v_request;
    UPDATE master_private.contract_versions SET status='accepted' WHERE id=v_id;
    PERFORM master_private.log_event(v_user,'contract.accepted','contract_version',v_id,p_organization_id,NULL,jsonb_build_object('content_hash',v_contract.content_hash));
    RETURN jsonb_build_object('id',v_request,'replayed',false);
  ELSIF p_action='tickets.create' THEN
    v_request:=(p_payload->>'request_id')::uuid;v_subject:=btrim(coalesce(p_payload->>'subject',''));v_description:=btrim(coalesce(p_payload->>'description',''));
    IF v_request IS NULL OR length(v_subject) NOT BETWEEN 2 AND 200 OR length(v_description) NOT BETWEEN 2 AND 5000 THEN
      RAISE EXCEPTION 'Dados do chamado inválidos.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.support_tickets(organization_id,subject,description,created_by,visible_to_customer,request_id)
      VALUES(p_organization_id,v_subject,v_description,v_user,true,v_request) ON CONFLICT(request_id) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      SELECT * INTO v_ticket FROM master_private.support_tickets WHERE request_id=v_request;
      IF v_ticket.organization_id<>p_organization_id OR v_ticket.created_by<>v_user OR v_ticket.subject<>v_subject OR v_ticket.description<>v_description THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_ticket.id,'replayed',true);
    END IF;
    PERFORM master_private.log_event(v_user,'ticket.customer_created','ticket',v_id,p_organization_id,NULL,jsonb_build_object('subject',v_subject));
    RETURN jsonb_build_object('id',v_id,'replayed',false);
  ELSIF p_action='tickets.thread' THEN
    v_id:=(p_payload->>'ticket_id')::uuid;
    SELECT jsonb_build_object('id',t.id,'subject',t.subject,'description',t.description,'status',t.status,
      'messages',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at,m.id) FROM (
        SELECT m.id,m.content,m.created_at,CASE WHEN m.author_id=v_user THEN 'Você'
          WHEN EXISTS(SELECT 1 FROM master_private.staff s WHERE s.user_id=m.author_id) THEN 'Equipe WF Digital'
          ELSE 'Responsável da organização' END AS author
        FROM master_private.support_messages m WHERE m.ticket_id=t.id AND m.visibility='public' ORDER BY m.created_at,m.id LIMIT 500) m),'[]'::jsonb))
      INTO v_result FROM master_private.support_tickets t WHERE t.id=v_id AND t.organization_id=p_organization_id AND t.visible_to_customer;
    IF v_result IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.' USING ERRCODE='22023'; END IF;
    RETURN v_result;
  ELSIF p_action='tickets.reply' THEN
    v_id:=(p_payload->>'ticket_id')::uuid;v_request:=(p_payload->>'request_id')::uuid;v_description:=btrim(coalesce(p_payload->>'content',''));
    IF v_id IS NULL OR v_request IS NULL OR length(v_description) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_ticket FROM master_private.support_tickets WHERE id=v_id AND organization_id=p_organization_id AND visible_to_customer FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chamado não encontrado.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_message FROM master_private.support_messages WHERE request_id=v_request;
    IF FOUND THEN
      IF v_message.ticket_id<>v_id OR v_message.author_id<>v_user OR v_message.content<>v_description OR v_message.visibility<>'public' THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_message.id,'replayed',true);
    END IF;
    IF v_ticket.status='closed' THEN RAISE EXCEPTION 'Chamado encerrado não aceita respostas.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.support_messages(ticket_id,author_id,visibility,content,request_id) VALUES(v_id,v_user,'public',v_description,v_request) RETURNING id INTO v_request;
    UPDATE master_private.support_tickets SET updated_at=now() WHERE id=v_id;
    PERFORM master_private.log_event(v_user,'ticket.customer_replied','ticket',v_id,p_organization_id,NULL,NULL);
    RETURN jsonb_build_object('id',v_request,'replayed',false);
  ELSIF p_action='request' THEN
    v_request:=(p_payload->>'request_id')::uuid;
    v_kind:=coalesce(p_payload->>'kind','');v_description:=btrim(coalesce(p_payload->>'description',''));
    IF v_request IS NULL OR v_kind NOT IN ('plan_change','limit_increase','support') OR length(v_description) NOT BETWEEN 5 AND 2000 THEN
      RAISE EXCEPTION 'Solicitação inválida.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_existing FROM master_private.client_requests WHERE request_id=v_request;
    IF FOUND THEN
      IF v_existing.organization_id<>p_organization_id OR v_existing.requested_by<>v_user OR v_existing.kind<>v_kind OR v_existing.description<>v_description THEN
        RAISE EXCEPTION 'Identificador de operação já utilizado com dados diferentes.' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('id',v_existing.id,'replayed',true);
    END IF;
    INSERT INTO master_private.client_requests(organization_id,requested_by,kind,description,request_id)
      VALUES(p_organization_id,v_user,v_kind,v_description,v_request) RETURNING id INTO v_id;
    PERFORM master_private.log_event(v_user,'client.requested','client_request',v_id,p_organization_id,NULL,jsonb_build_object('kind',v_kind));
    RETURN jsonb_build_object('id',v_id,'replayed',false);
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;

CREATE FUNCTION public.client_subscription(p_action text,p_organization_id uuid,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT master_private.client_api(p_action,p_organization_id,p_payload);
$$;

CREATE FUNCTION master_private.ingest_asaas(p_event_id text,p_event_type text,p_payment_id text,p_reference text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_inserted integer; v_existing master_private.gateway_events%ROWTYPE;
BEGIN
  IF length(coalesce(p_event_id,'')) NOT BETWEEN 1 AND 200 OR p_event_type !~ '^PAYMENT_[A-Z_]{1,80}$'
     OR length(coalesce(p_payment_id,''))>200 OR length(coalesce(p_reference,''))>200 THEN
    RAISE EXCEPTION 'Evento inválido.' USING ERRCODE='22023';
  END IF;
  INSERT INTO master_private.gateway_events(event_id,event_type,external_payment_id,external_reference)
    VALUES(p_event_id,p_event_type,p_payment_id,p_reference) ON CONFLICT(event_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted=0 THEN
    SELECT * INTO v_existing FROM master_private.gateway_events WHERE event_id=p_event_id;
    IF v_existing.event_type IS DISTINCT FROM p_event_type OR v_existing.external_payment_id IS DISTINCT FROM p_payment_id
       OR v_existing.external_reference IS DISTINCT FROM p_reference THEN
      RAISE EXCEPTION 'Identificador de evento reutilizado com conteúdo diferente.' USING ERRCODE='23505';
    END IF;
  END IF;
  RETURN jsonb_build_object('duplicate',v_inserted=0);
END;
$$;

CREATE FUNCTION public.master_asaas_ingest(p_event_id text,p_event_type text,p_payment_id text,p_reference text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT master_private.ingest_asaas(p_event_id,p_event_type,p_payment_id,p_reference);
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA master_private FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION master_private.api(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION master_private.client_api(text,uuid,jsonb) TO authenticated;
GRANT USAGE ON SCHEMA master_private TO service_role;
GRANT EXECUTE ON FUNCTION master_private.ingest_asaas(text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.master_saas(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.master_saas(text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.client_subscription(text,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_subscription(text,uuid,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.master_asaas_ingest(text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.master_asaas_ingest(text,text,text,text) TO service_role;
