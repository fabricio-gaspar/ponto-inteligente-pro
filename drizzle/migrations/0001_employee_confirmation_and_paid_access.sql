REVOKE INSERT ON public.assinaturas, public.biometric_consents FROM authenticated, anon;
DROP POLICY IF EXISTS assinaturas_insert ON public.assinaturas;
DROP POLICY IF EXISTS biometric_consents_insert ON public.biometric_consents;
DROP POLICY IF EXISTS "Admins manage subscription" ON public.organization_subscriptions;
REVOKE INSERT, UPDATE, DELETE ON public.organization_subscriptions FROM authenticated, anon;
GRANT ALL ON public.organization_subscriptions TO service_role;
DROP POLICY IF EXISTS employee_documents_tenant_select ON storage.objects;
DROP POLICY IF EXISTS employee_documents_tenant_read ON storage.objects;

CREATE OR REPLACE FUNCTION public.can_view_user_role(p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (auth.uid()=p_user_id OR public.is_platform_administrator() OR EXISTS (
 SELECT 1 FROM public.organization_memberships mine JOIN public.organization_memberships theirs ON theirs.organization_id=mine.organization_id
 WHERE mine.user_id=auth.uid() AND mine.ativo AND mine.role IN ('owner','admin','manager') AND theirs.user_id=p_user_id AND theirs.ativo));
$$;
REVOKE ALL ON FUNCTION public.can_view_user_role(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_view_user_role(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid) RETURNS public.app_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT role FROM public.user_roles WHERE user_id=_user_id AND public.can_view_user_role(_user_id) LIMIT 1 $$;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.can_view_user_role(_user_id) AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
ALTER POLICY user_roles_select_self ON public.user_roles USING ((select public.can_view_user_role(user_id)));

CREATE TABLE public.occurrence_acknowledgments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organizations(id),
 employee_id uuid NOT NULL REFERENCES public.employees(id), occurrence_id uuid NOT NULL REFERENCES public.attendance_occurrences(id),
 acknowledged_at timestamptz NOT NULL DEFAULT now(), payload jsonb NOT NULL, payload_hash text NOT NULL, ip text,
 UNIQUE(occurrence_id,employee_id));
GRANT SELECT ON public.occurrence_acknowledgments TO authenticated;
GRANT ALL ON public.occurrence_acknowledgments TO service_role;
ALTER TABLE public.occurrence_acknowledgments ENABLE ROW LEVEL SECURITY;
CREATE POLICY occurrence_acknowledgments_select ON public.occurrence_acknowledgments FOR SELECT TO authenticated USING ((select public.can_manage_organization(organization_id)));
CREATE INDEX occurrence_acknowledgments_org_idx ON public.occurrence_acknowledgments(organization_id);
CREATE INDEX occurrence_acknowledgments_employee_idx ON public.occurrence_acknowledgments(employee_id);
CREATE TRIGGER occurrence_acknowledgments_immutable BEFORE UPDATE OR DELETE ON public.occurrence_acknowledgments FOR EACH ROW EXECUTE FUNCTION public.prevent_evidence_mutation();

CREATE OR REPLACE FUNCTION public.prevent_self_occurrence_approval() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='approved' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) AND auth.uid() IS NOT NULL THEN
  IF NEW.requested_by=auth.uid() OR EXISTS(SELECT 1 FROM public.employees e JOIN public.profiles p ON lower(trim(p.email))=lower(trim(e.email)) WHERE e.id=NEW.employee_id AND e.organization_id=NEW.organization_id AND p.user_id=auth.uid() AND nullif(trim(e.email),'') IS NOT NULL) THEN
   RAISE EXCEPTION 'Outro gestor deve aprovar esta ocorrência' USING ERRCODE='42501';
  END IF;
  NEW.decided_by:=auth.uid(); NEW.decided_at:=now();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prevent_self_occurrence_approval BEFORE INSERT OR UPDATE ON public.attendance_occurrences FOR EACH ROW EXECUTE FUNCTION public.prevent_self_occurrence_approval();

CREATE OR REPLACE FUNCTION public.is_active_auth_session(p_session_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM auth.sessions WHERE id=p_session_id AND (not_after IS NULL OR not_after>now())) $$;
REVOKE ALL ON FUNCTION public.is_active_auth_session(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_auth_session(uuid) TO service_role;