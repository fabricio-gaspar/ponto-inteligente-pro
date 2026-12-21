-- Compare the complete previous configuration in PostgreSQL, not in the URL.
CREATE FUNCTION public.compare_and_set_company_rep_config(
  p_organization_id uuid,
  p_company_id uuid,
  p_expected jsonb,
  p_expected_is_sql_null boolean,
  p_next jsonb
)
RETURNS TABLE (rep_config jsonb)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $function$
  UPDATE public.companies AS company
  SET rep_config = p_next
  WHERE company.organization_id = p_organization_id
    AND company.id = p_company_id
    AND pg_catalog.jsonb_typeof(p_next) = 'object'
    AND (
      (p_expected_is_sql_null IS TRUE AND p_expected IS NULL AND company.rep_config IS NULL)
      OR
      (p_expected_is_sql_null IS FALSE AND company.rep_config = COALESCE(p_expected, 'null'::jsonb))
    )
  RETURNING company.rep_config;
$function$;

REVOKE ALL ON FUNCTION public.compare_and_set_company_rep_config(uuid, uuid, jsonb, boolean, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.compare_and_set_company_rep_config(uuid, uuid, jsonb, boolean, jsonb)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
