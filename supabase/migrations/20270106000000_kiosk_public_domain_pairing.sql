-- Run the entire migration in one transaction: the table lock must cover
-- validation, backfill and trigger creation. Preserve both identifiers; stop
-- for manual reconciliation instead of renaming an existing tenant.
LOCK TABLE public.organizations IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS domain_slug text;

DO $$
DECLARE v_bad text; v_conflict text;
BEGIN
  SELECT string_agg(DISTINCT value, ', ' ORDER BY value) INTO v_bad
  FROM public.organizations o
  CROSS JOIN LATERAL (VALUES (o.slug), (o.domain_slug)) AS names(value)
  WHERE value IS NOT NULL AND (
    length(value) > 54 OR value !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR value IN ('www','api','admin','mail','app','status','master')
    OR value LIKE '%-quiosque'
  );
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Domínios existentes inválidos ou reservados; reconcilie antes da migração: %', v_bad
      USING ERRCODE = '23514';
  END IF;
  SELECT string_agg(name, ', ' ORDER BY name) INTO v_conflict FROM (
    SELECT name FROM (
      SELECT id, slug AS name FROM public.organizations
      UNION
      SELECT id, domain_slug FROM public.organizations WHERE domain_slug IS NOT NULL
    ) AS names GROUP BY name HAVING count(*) > 1
  ) AS conflicts;
  IF v_conflict IS NOT NULL THEN
    RAISE EXCEPTION 'Colisão de domínio entre organizações; reconcilie antes da migração: %', v_conflict
      USING ERRCODE = '23505';
  END IF;
END $$;

-- The 9-character suffix leaves 54 octets for the tenant label.
ALTER TABLE public.organizations ADD CONSTRAINT organizations_kiosk_public_names_check CHECK (
  length(slug) <= 54 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  AND slug NOT IN ('www','api','admin','mail','app','status','master')
  AND slug NOT LIKE '%-quiosque'
  AND (domain_slug IS NULL OR (
    length(domain_slug) <= 54 AND domain_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND domain_slug NOT IN ('www','api','admin','mail','app','status','master')
    AND domain_slug NOT LIKE '%-quiosque'
  ))
);

-- A unique index, rather than a snapshot-dependent existence query, arbitrates
-- cross-column collisions even for concurrent transactions with stale snapshots.
CREATE TABLE kiosk_private.organization_domain_names (
  name text COLLATE "C" PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE
);
REVOKE ALL ON kiosk_private.organization_domain_names FROM PUBLIC, anon, authenticated;
INSERT INTO kiosk_private.organization_domain_names(name, organization_id)
SELECT slug, id FROM public.organizations
UNION
SELECT domain_slug, id FROM public.organizations WHERE domain_slug IS NOT NULL;

CREATE FUNCTION kiosk_private.sync_organization_domain_names() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug IS NOT DISTINCT FROM OLD.slug
     AND NEW.domain_slug IS NOT DISTINCT FROM OLD.domain_slug THEN
    RETURN NEW;
  END IF;
  DELETE FROM kiosk_private.organization_domain_names WHERE organization_id = NEW.id;
  INSERT INTO kiosk_private.organization_domain_names(name, organization_id)
    SELECT NEW.slug, NEW.id
    UNION SELECT NEW.domain_slug, NEW.id WHERE NEW.domain_slug IS NOT NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION kiosk_private.sync_organization_domain_names() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER organizations_sync_domain_names
  AFTER INSERT OR UPDATE OF slug, domain_slug ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION kiosk_private.sync_organization_domain_names();

CREATE OR REPLACE FUNCTION public.claim_kiosk_pairing_for_tenant(p_hash text, p_secret_hash text, p_slug text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(p_slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_slug) > 54
     OR p_slug IN ('www','api','admin','mail','app','status','master')
     OR p_slug LIKE '%-quiosque' THEN
    RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023';
  END IF;
  PERFORM p.id FROM kiosk_private.pairings p
    JOIN public.organizations o ON o.id=p.organization_id
    WHERE p.code_hash=p_hash AND (o.slug=p_slug OR o.domain_slug=p_slug)
      AND o.status IN ('active','ACTIVE','ativa','ATIVA')
    FOR UPDATE OF p, o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023';
  END IF;
  RETURN public.claim_kiosk_pairing(p_hash,p_secret_hash);
END $$;
REVOKE ALL ON FUNCTION public.claim_kiosk_pairing_for_tenant(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kiosk_pairing_for_tenant(text,text,text) TO service_role;
