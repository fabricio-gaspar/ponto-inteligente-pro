ALTER POLICY employees_select ON public.employees USING (public.can_manage_organization(organization_id));
CREATE OR REPLACE FUNCTION public.guard_employee_plan_capacity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE max_employees integer; active_employees integer;
BEGIN
 IF NOT NEW.ativo THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.ativo AND OLD.organization_id=NEW.organization_id THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.organization_id::text,5701));
 SELECT employee_limit INTO max_employees FROM public.organization_subscriptions WHERE organization_id=NEW.organization_id FOR UPDATE;
 IF max_employees IS NULL THEN RAISE EXCEPTION 'Assinatura da organização indisponível' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO active_employees FROM public.employees WHERE organization_id=NEW.organization_id AND ativo AND id IS DISTINCT FROM NEW.id;
 IF active_employees>=max_employees THEN RAISE EXCEPTION 'Limite de funcionários ativos da assinatura atingido' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_employee_plan_capacity BEFORE INSERT OR UPDATE OF ativo,organization_id ON public.employees FOR EACH ROW EXECUTE FUNCTION public.guard_employee_plan_capacity();
REVOKE ALL ON FUNCTION public.guard_employee_plan_capacity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_employee_plan_capacity() TO service_role;