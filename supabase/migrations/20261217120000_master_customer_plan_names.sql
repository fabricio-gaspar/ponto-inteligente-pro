-- Expose commercial plan names only to staff who may read customers.
CREATE FUNCTION master_private.customer_plan_names(p_organization_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  PERFORM master_private.require_permission('customers.read');
  IF p_organization_ids IS NULL OR cardinality(p_organization_ids)>100 THEN RAISE EXCEPTION 'Lista de organizações inválida.' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_object_agg(t.organization_id::text,p.name),'{}'::jsonb) INTO result
    FROM master_private.subscription_terms t JOIN master_private.plan_versions v ON v.id=t.plan_version_id
    JOIN master_private.plans p ON p.id=v.plan_id WHERE t.organization_id=ANY(p_organization_ids);
  RETURN result;
END;
$$;
CREATE FUNCTION public.master_customer_plan_names(p_organization_ids uuid[])
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT master_private.customer_plan_names(p_organization_ids);
$$;
REVOKE ALL ON FUNCTION master_private.customer_plan_names(uuid[]),public.master_customer_plan_names(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.customer_plan_names(uuid[]),public.master_customer_plan_names(uuid[]) TO authenticated;
