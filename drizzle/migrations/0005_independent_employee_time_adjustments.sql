CREATE OR REPLACE FUNCTION public.is_own_employee_record(p_employee_id uuid,p_organization_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$ SELECT EXISTS(SELECT 1 FROM public.employees e JOIN auth.users u ON lower(trim(u.email))=lower(trim(e.email)) WHERE e.id=p_employee_id AND e.organization_id=p_organization_id AND u.id=auth.uid() AND nullif(trim(e.email),'') IS NOT NULL); $$;
REVOKE ALL ON FUNCTION public.is_own_employee_record(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_own_employee_record(uuid,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_independent_time_adjustment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$ DECLARE target_employee uuid; target_org uuid; record_data jsonb; BEGIN
 record_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 target_employee:=coalesce(record_data->>'employee_id',record_data->>'funcionario_id')::uuid;
 target_org:=(record_data->>'organization_id')::uuid;
 IF public.is_own_employee_record(target_employee,target_org) OR (TG_OP='UPDATE' AND public.is_own_employee_record(coalesce(to_jsonb(OLD)->>'employee_id',to_jsonb(OLD)->>'funcionario_id')::uuid,(to_jsonb(OLD)->>'organization_id')::uuid)) THEN RAISE EXCEPTION 'Outro gestor deve revisar alterações do seu próprio ponto ou afastamento' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER guard_independent_time_adjustment BEFORE INSERT OR UPDATE OR DELETE ON public.timecard_edits FOR EACH ROW EXECUTE FUNCTION public.guard_independent_time_adjustment();
CREATE TRIGGER guard_independent_leave_adjustment BEFORE INSERT OR UPDATE OR DELETE ON public.employee_leaves FOR EACH ROW EXECUTE FUNCTION public.guard_independent_time_adjustment();
CREATE TRIGGER guard_independent_absence_credit BEFORE INSERT OR UPDATE OR DELETE ON public.abonos FOR EACH ROW EXECUTE FUNCTION public.guard_independent_time_adjustment();
REVOKE ALL ON FUNCTION public.guard_independent_time_adjustment() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_independent_time_adjustment() TO service_role;