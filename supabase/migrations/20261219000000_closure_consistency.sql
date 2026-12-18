-- O teste A/B documenta deadlock preexistente entre gravações que disputam a revisão.
-- One revision store is shared with existing installations.
CREATE SCHEMA IF NOT EXISTS period_closure_private;
REVOKE ALL ON SCHEMA period_closure_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS period_closure_private.source_revisions (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
REVOKE ALL ON period_closure_private.source_revisions FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE period_closure_private.source_revisions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION period_closure_private.bump_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE old_org uuid; new_org uuid; org uuid;
BEGIN
  IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'punches' AND TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - ARRAY['locked','locked_at']) = (to_jsonb(OLD) - ARRAY['locked','locked_at']) THEN
    RETURN NEW;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_org := CASE WHEN TG_TABLE_NAME = 'organizations' THEN (to_jsonb(OLD)->>'id')::uuid ELSE (to_jsonb(OLD)->>'organization_id')::uuid END;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_org := CASE WHEN TG_TABLE_NAME = 'organizations' THEN (to_jsonb(NEW)->>'id')::uuid ELSE (to_jsonb(NEW)->>'organization_id')::uuid END;
  END IF;
  FOR org IN SELECT DISTINCT x FROM unnest(ARRAY[old_org,new_org]) x WHERE x IS NOT NULL ORDER BY x LOOP
    INSERT INTO period_closure_private.source_revisions AS r(organization_id,revision) VALUES (org,1)
      ON CONFLICT (organization_id) DO UPDATE SET revision=r.revision+1;
  END LOOP;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION period_closure_private.bump_revision() FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE target text; trigger_name text;
BEGIN
  FOREACH target IN ARRAY ARRAY['organizations','companies','employees','punches','attendance_occurrences','schedules','schedule_versions','holidays','timecard_edits','employee_schedule_assignments','employee_schedule_day_overrides','escalas_mensais'] LOOP
    trigger_name := 'closure_source_revision_' || target;
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_trigger WHERE tgrelid=format('public.%I',target)::regclass AND tgname=trigger_name AND NOT tgisinternal) THEN
      EXECUTE format('CREATE TRIGGER %I AFTER %s ON public.%I FOR EACH ROW EXECUTE FUNCTION period_closure_private.bump_revision()',trigger_name,CASE WHEN target='organizations' THEN 'INSERT OR UPDATE' ELSE 'INSERT OR UPDATE OR DELETE' END,target);
    END IF;
    EXECUTE format('REVOKE TRUNCATE ON public.%I FROM PUBLIC, anon, authenticated, service_role',target);
  END LOOP;
  IF to_regclass('fiscal_private.journey_day_revisions') IS NOT NULL AND NOT EXISTS
    (SELECT FROM pg_catalog.pg_trigger WHERE tgrelid=to_regclass('fiscal_private.journey_day_revisions') AND tgname='closure_source_revision_journey_day_revisions' AND NOT tgisinternal) THEN
    EXECUTE 'CREATE TRIGGER closure_source_revision_journey_day_revisions AFTER INSERT OR UPDATE OR DELETE ON fiscal_private.journey_day_revisions FOR EACH ROW EXECUTE FUNCTION period_closure_private.bump_revision()';
  END IF;
END $$;
INSERT INTO period_closure_private.source_revisions(organization_id) SELECT id FROM public.organizations ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.closure_evidence_revision(p_org uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT coalesce((SELECT revision FROM period_closure_private.source_revisions WHERE organization_id=p_org),0)::text
$$;
REVOKE ALL ON FUNCTION public.closure_evidence_revision(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.closure_evidence_revision(uuid) TO service_role;

-- Keep the legacy check when the column exists, and avoid accessing a removed field.
DO $$
DECLARE definition text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.block_punch_immutable_fields()'::regprocedure) INTO definition;
  IF position('OLD.biometric_proof IS DISTINCT FROM NEW.biometric_proof' IN definition)>0 THEN
    definition := replace(definition, 'OLD.biometric_proof IS DISTINCT FROM NEW.biometric_proof', '(to_jsonb(OLD)->''biometric_proof'') IS DISTINCT FROM (to_jsonb(NEW)->''biometric_proof'')');
    EXECUTE definition;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS timecard_private;
REVOKE ALL ON SCHEMA timecard_private FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION public.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid) SET SCHEMA timecard_private;
ALTER FUNCTION timecard_private.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid) RENAME TO close_period_inner;
CREATE FUNCTION public.close_period_secure(p_organization_id uuid,p_company_id uuid,p_starts_on date,p_ends_on date,p_snapshot jsonb,p_snapshot_hash text,p_rules_snapshot jsonb,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE expected text; current_revision bigint;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Fechamento exige READ COMMITTED' USING ERRCODE='25001'; END IF;
  expected:=p_snapshot->>'sourceEvidenceRevision';
  IF expected IS NULL OR expected !~ '^(0|[1-9][0-9]*)$' THEN RAISE EXCEPTION 'Revisão das evidências ausente' USING ERRCODE='40001'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company_id::text,671));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company_id::text,714007));
  PERFORM 1 FROM public.organizations WHERE id=p_organization_id FOR SHARE;
  PERFORM 1 FROM public.companies WHERE id=p_company_id AND organization_id=p_organization_id FOR SHARE;
  PERFORM id FROM public.punches WHERE organization_id=p_organization_id AND empresa_id=p_company_id AND timestamp >= (p_starts_on::timestamptz - interval '2 days') AND timestamp < (p_ends_on::timestamptz + interval '3 days') ORDER BY id FOR UPDATE;
  SELECT revision INTO current_revision FROM period_closure_private.source_revisions WHERE organization_id=p_organization_id FOR UPDATE;
  IF expected IS DISTINCT FROM coalesce(current_revision,0)::text THEN RAISE EXCEPTION 'As evidências mudaram durante o fechamento. Atualize e tente novamente.' USING ERRCODE='40001'; END IF;
  RETURN timecard_private.close_period_inner(p_organization_id,p_company_id,p_starts_on,p_ends_on,p_snapshot,p_snapshot_hash,p_rules_snapshot,p_actor);
END $$;

ALTER FUNCTION public.reopen_period_secure(uuid,uuid,text,uuid) SET SCHEMA timecard_private;
ALTER FUNCTION timecard_private.reopen_period_secure(uuid,uuid,text,uuid) RENAME TO reopen_period_inner;
CREATE FUNCTION public.reopen_period_secure(p_organization_id uuid,p_closure_id uuid,p_reason text,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE company uuid; starts date; ends date; zone text; result jsonb;
BEGIN
  SELECT pc.company_id, pc.starts_on, pc.ends_on, coalesce(nullif(pc.snapshot #>> '{organization,timezone}',''),nullif(o.timezone,''),'America/Sao_Paulo') INTO company, starts, ends, zone FROM public.period_closures pc JOIN public.organizations o ON o.id=pc.organization_id WHERE pc.id=p_closure_id AND pc.organization_id=p_organization_id;
  IF company IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(company::text,671));
    PERFORM pg_advisory_xact_lock(hashtextextended(company::text,714007));
    PERFORM id FROM public.punches WHERE organization_id=p_organization_id AND empresa_id=company AND timestamp >= (starts::timestamptz - interval '2 days') AND timestamp < (ends::timestamptz + interval '3 days') ORDER BY id FOR UPDATE;
  END IF;
  IF company IS NOT NULL AND to_regclass('period_closure_private.transition_context') IS NOT NULL THEN
    EXECUTE 'INSERT INTO period_closure_private.transition_context (backend_pid,transaction_id,action,closure_id,organization_id,company_id,starts_on,ends_on,timezone,event_time,actor,reason) VALUES (pg_backend_pid(),txid_current(),''reopen'',$1,$2,$3,$4,$5,$6,now(),$7,trim($8))'
      USING p_closure_id,p_organization_id,company,starts,ends,zone,p_actor,p_reason;
  END IF;
  result := timecard_private.reopen_period_inner(p_organization_id,p_closure_id,p_reason,p_actor);
  IF to_regclass('period_closure_private.transition_context') IS NOT NULL THEN
    EXECUTE 'DELETE FROM period_closure_private.transition_context WHERE backend_pid=pg_backend_pid() AND transaction_id=txid_current()';
  END IF;
  RETURN result;
END $$;

-- Preserve the original owners and EXECUTE ACLs rather than inheriting the
-- migration role's potentially broader SECURITY DEFINER authority.
DO $ownership$
DECLARE item record; entry record; owner_name name; wrapper_oid oid; inner_oid oid;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('public.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid)', 'timecard_private.close_period_inner(uuid,uuid,date,date,jsonb,text,jsonb,uuid)'),
    ('public.reopen_period_secure(uuid,uuid,text,uuid)', 'timecard_private.reopen_period_inner(uuid,uuid,text,uuid)')
  ) AS v(wrapper_sig, inner_sig) LOOP
    wrapper_oid := to_regprocedure(item.wrapper_sig);
    inner_oid := to_regprocedure(item.inner_sig);
    SELECT pg_get_userbyid(proowner) INTO owner_name FROM pg_proc WHERE oid=inner_oid;
    EXECUTE format('ALTER FUNCTION %s OWNER TO %I',wrapper_oid::regprocedure,owner_name);
    EXECUTE format('GRANT USAGE ON SCHEMA timecard_private, period_closure_private TO %I',owner_name);
    -- Existing fiscal implementation calls this helper as the original function owner.
    IF to_regprocedure('fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean)') IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean) TO %I',owner_name);
    END IF;
    -- Remove the new function's default grants, including custom default ACLs.
    FOR entry IN SELECT DISTINCT grantee FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=wrapper_oid AND grantee<>p.proowner LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s',wrapper_oid::regprocedure, CASE WHEN entry.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(entry.grantee)) END);
    END LOOP;
    FOR entry IN SELECT grantee, is_grantable, grantor FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=inner_oid AND grantee<>p.proowner LOOP
      IF entry.grantor <> (SELECT proowner FROM pg_proc WHERE oid=inner_oid) THEN
        RAISE EXCEPTION 'Não é possível preservar o concedente da permissão da função %',item.inner_sig;
      END IF;
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %s%s',wrapper_oid::regprocedure,CASE WHEN entry.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(entry.grantee)) END, CASE WHEN entry.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
    END LOOP;
    -- The inner function retains its owner, but no external role may bypass the wrapper.
    FOR entry IN SELECT DISTINCT grantee FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=inner_oid AND grantee<>p.proowner LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s',inner_oid::regprocedure,CASE WHEN entry.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(entry.grantee)) END);
    END LOOP;
  END LOOP;
  SELECT pg_get_userbyid(proowner) INTO owner_name FROM pg_proc WHERE oid='timecard_private.close_period_inner(uuid,uuid,date,date,jsonb,text,jsonb,uuid)'::regprocedure;
  EXECUTE format('ALTER FUNCTION public.closure_evidence_revision(uuid) OWNER TO %I',owner_name);
  -- SELECT FOR UPDATE needs UPDATE on at least one column; no table-wide write grant.
  EXECUTE format('GRANT SELECT, UPDATE (revision) ON period_closure_private.source_revisions TO %I',owner_name);
  SELECT pg_get_userbyid(proowner) INTO owner_name FROM pg_proc WHERE oid='timecard_private.reopen_period_inner(uuid,uuid,text,uuid)'::regprocedure;
  IF to_regclass('period_closure_private.transition_context') IS NOT NULL THEN
    EXECUTE format('GRANT SELECT, INSERT, DELETE ON period_closure_private.transition_context TO %I',owner_name);
  END IF;
END $ownership$;
