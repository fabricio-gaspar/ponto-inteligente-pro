-- New rules are opt-in. Neither legacy extra_config nor schedule JSON is migrated.
CREATE TABLE public.overtime_rule_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  effective_from date NOT NULL,
  weekday_percent smallint NOT NULL CHECK (weekday_percent IN (50, 70, 100)),
  saturday_percent smallint NOT NULL CHECK (saturday_percent IN (50, 70, 100)),
  sunday_percent smallint NOT NULL CHECK (sunday_percent IN (50, 70, 100)),
  holiday_percent smallint NOT NULL CHECK (holiday_percent IN (50, 70, 100)),
  day_off_percent smallint NOT NULL CHECK (day_off_percent IN (50, 70, 100)),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, revision)
);

CREATE INDEX overtime_rule_versions_effective_idx
  ON public.overtime_rule_versions (organization_id, effective_from DESC, revision DESC);

ALTER TABLE public.overtime_rule_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.overtime_rule_versions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.overtime_rule_versions TO authenticated, service_role;
CREATE POLICY overtime_rule_versions_select ON public.overtime_rule_versions
  FOR SELECT TO authenticated USING (public.is_organization_member(organization_id));

-- Any new version invalidates a closing that read evidence concurrently.
CREATE TRIGGER closure_source_revision_overtime_rule_versions
  AFTER INSERT OR UPDATE OR DELETE ON public.overtime_rule_versions
  FOR EACH ROW EXECUTE FUNCTION period_closure_private.bump_revision();

-- Append-only versions: same-date corrections create a new revision, and only
-- the latest revision for that date applies. Old effective dates cannot change.
CREATE FUNCTION public.schedule_overtime_rule_version(
  p_organization_id uuid,
  p_effective_from date,
  p_weekday_percent integer,
  p_saturday_percent integer,
  p_sunday_percent integer,
  p_holiday_percent integer,
  p_day_off_percent integer,
  p_expected_revision integer
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  zone text;
  org_status text;
  current_revision integer;
  new_id uuid;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'A programação de regras exige READ COMMITTED.' USING ERRCODE = '25001';
  END IF;
  IF actor IS NULL OR NOT (
    public.is_platform_administrator() OR EXISTS (
      SELECT 1 FROM public.organization_memberships m
      WHERE m.organization_id = p_organization_id AND m.user_id = actor
        AND m.ativo AND m.role IN ('owner', 'admin')
    )
  ) THEN
    RAISE EXCEPTION 'Sem permissão para configurar horas extras nesta organização.' USING ERRCODE = '42501';
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 0
    OR p_effective_from IS NULL OR NOT isfinite(p_effective_from)
    OR p_weekday_percent IS NULL OR p_weekday_percent NOT IN (50, 70, 100)
    OR p_saturday_percent IS NULL OR p_saturday_percent NOT IN (50, 70, 100)
    OR p_sunday_percent IS NULL OR p_sunday_percent NOT IN (50, 70, 100)
    OR p_holiday_percent IS NULL OR p_holiday_percent NOT IN (50, 70, 100)
    OR p_day_off_percent IS NULL OR p_day_off_percent NOT IN (50, 70, 100)
  THEN
    RAISE EXCEPTION 'Confira a vigência e os percentuais de 50%%, 70%% ou 100%%.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_organization_id::text, 812408));
  SELECT coalesce(nullif(timezone, ''), 'America/Sao_Paulo'), status INTO zone, org_status
    FROM public.organizations WHERE id = p_organization_id FOR SHARE;
  IF zone IS NULL OR org_status NOT IN ('ATIVA', 'ativa', 'ACTIVE', 'active') THEN
    RAISE EXCEPTION 'Organização indisponível ou inativa.' USING ERRCODE = '42501';
  END IF;
  IF p_effective_from <= (clock_timestamp() AT TIME ZONE zone)::date THEN
    RAISE EXCEPTION 'A vigência deve começar depois de hoje no fuso da organização.' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(max(revision), 0) INTO current_revision
    FROM public.overtime_rule_versions WHERE organization_id = p_organization_id;
  IF current_revision <> p_expected_revision THEN
    RAISE EXCEPTION 'As regras foram alteradas por outra pessoa. Atualize e tente novamente.' USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.overtime_rule_versions (
    organization_id, revision, effective_from, weekday_percent, saturday_percent,
    sunday_percent, holiday_percent, day_off_percent, created_by
  ) VALUES (
    p_organization_id, current_revision + 1, p_effective_from, p_weekday_percent,
    p_saturday_percent, p_sunday_percent, p_holiday_percent, p_day_off_percent, actor
  ) RETURNING id INTO new_id;
  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
  VALUES (p_organization_id, 'OVERTIME_RULE_VERSION_CREATED', 'overtime_rule_version', new_id::text, actor,
    jsonb_build_object('revision', current_revision + 1, 'effective_from', p_effective_from,
      'weekday_percent', p_weekday_percent, 'saturday_percent', p_saturday_percent,
      'sunday_percent', p_sunday_percent, 'holiday_percent', p_holiday_percent,
      'day_off_percent', p_day_off_percent));
  RETURN new_id;
END $$;

REVOKE ALL ON FUNCTION public.schedule_overtime_rule_version(uuid,date,integer,integer,integer,integer,integer,integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.schedule_overtime_rule_version(uuid,date,integer,integer,integer,integer,integer,integer)
  TO authenticated;
