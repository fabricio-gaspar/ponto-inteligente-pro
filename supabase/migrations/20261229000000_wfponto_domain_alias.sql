-- Keep the internal organization identifier stable when its public brand changes.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS domain_slug text,
  ADD COLUMN IF NOT EXISTS display_name text;

ALTER TABLE public.organizations ADD CONSTRAINT organizations_domain_slug_format
  CHECK (domain_slug IS NULL OR (
    length(domain_slug) <= 63 AND domain_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND domain_slug NOT IN ('www','api','admin','mail','app','status')
  ));
ALTER TABLE public.organizations ADD CONSTRAINT organizations_display_name_length
  CHECK (display_name IS NULL OR length(btrim(display_name)) BETWEEN 2 AND 120);
CREATE UNIQUE INDEX organizations_domain_slug_unique ON public.organizations(domain_slug)
  WHERE domain_slug IS NOT NULL;

CREATE FUNCTION master_private.validate_organization_domain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.domain_slug IS DISTINCT FROM OLD.domain_slug
      OR NEW.display_name IS DISTINCT FROM OLD.display_name) AND auth.uid() IS NOT NULL THEN
    PERFORM master_private.require_permission('customers.write');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(817240106);
  IF EXISTS (SELECT 1 FROM public.organizations o WHERE o.id <> NEW.id AND
      (o.slug = coalesce(NEW.domain_slug, NEW.slug) OR o.domain_slug = NEW.slug
       OR (NEW.domain_slug IS NOT NULL AND o.domain_slug = NEW.domain_slug))) THEN
    RAISE EXCEPTION 'Endereço de empresa já utilizado.' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER organizations_validate_domain
  BEFORE INSERT OR UPDATE OF slug, domain_slug, display_name ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION master_private.validate_organization_domain();

CREATE FUNCTION public.master_tenant_domain(
  p_organization_id uuid, p_save boolean DEFAULT false,
  p_domain_slug text DEFAULT NULL, p_display_name text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid; v_old public.organizations%ROWTYPE; v_new public.organizations%ROWTYPE;
BEGIN
  v_actor := master_private.require_permission(CASE WHEN p_save THEN 'customers.write' ELSE 'customers.read' END);
  SELECT * INTO v_old FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Empresa não encontrada.' USING ERRCODE = 'P0002'; END IF;
  IF p_save THEN
    UPDATE public.organizations SET domain_slug = nullif(lower(btrim(p_domain_slug)), ''),
      display_name = nullif(btrim(p_display_name), '')
      WHERE id = p_organization_id RETURNING * INTO v_new;
    PERFORM master_private.log_event(v_actor,'customer.domain_updated','organization',v_new.id,v_new.id,
      jsonb_build_object('domain_slug',v_old.domain_slug,'display_name',v_old.display_name),
      jsonb_build_object('domain_slug',v_new.domain_slug,'display_name',v_new.display_name));
  ELSE v_new := v_old;
  END IF;
  RETURN jsonb_build_object('slug',v_new.slug,'domain_slug',v_new.domain_slug,'display_name',v_new.display_name);
END;
$$;
REVOKE ALL ON FUNCTION public.master_tenant_domain(uuid,boolean,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.master_tenant_domain(uuid,boolean,text,text) TO authenticated;
REVOKE ALL ON FUNCTION master_private.validate_organization_domain() FROM PUBLIC, anon, authenticated;
