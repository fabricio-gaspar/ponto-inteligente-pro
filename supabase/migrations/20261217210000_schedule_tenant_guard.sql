-- A weekly schedule can be shared by the companies of its own tenant. The
-- legacy trigger rejected this supported case when empresa_id was omitted.
CREATE FUNCTION public.set_schedule_organization() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE company_org uuid;
BEGIN
  IF NEW.empresa_id IS NULL THEN
    IF NEW.organization_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=NEW.organization_id) THEN
      RAISE EXCEPTION 'Organização inválida para o horário.' USING ERRCODE='22023'; END IF;
    RETURN NEW;
  END IF;
  SELECT organization_id INTO company_org FROM public.companies WHERE id=NEW.empresa_id;
  IF company_org IS NULL OR (NEW.organization_id IS NOT NULL AND NEW.organization_id<>company_org) THEN
    RAISE EXCEPTION 'Empresa e organização do horário não correspondem.' USING ERRCODE='22023'; END IF;
  NEW.organization_id:=company_org;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_schedule_organization() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS set_schedule_organization ON public.schedules;
CREATE TRIGGER set_schedule_organization BEFORE INSERT OR UPDATE OF empresa_id,organization_id ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.set_schedule_organization();
