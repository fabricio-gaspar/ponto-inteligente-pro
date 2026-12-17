-- Extend the existing customer response without exposing tenant tables to
-- ordinary accounts or bypassing the Master permission and archive checks.
CREATE FUNCTION master_private.company_detail_saas_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; company_items jsonb; organization_id_value uuid;
BEGIN
  result:=master_private.archive_saas_api(p_action,p_payload);
  IF p_action<>'customers.get' THEN RETURN result; END IF;
  PERFORM master_private.require_permission('customers.read');
  organization_id_value:=(result->>'id')::uuid;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.nome,'document_type',c.tipo_documento,'document',c.cnpj,
    'registration',c.inscricao,'address',c.endereco,'district',c.bairro,'city',c.cidade,
    'postal_code',c.cep,'state',c.estado,'country',c.pais,'phone',c.telefone,'fax',c.fax,
    'responsible_name',c.responsavel_nome,'responsible_role',c.responsavel_cargo,
    'responsible_email',c.responsavel_email,'active',c.ativo
  ) ORDER BY c.nome,c.id),'[]'::jsonb) INTO company_items
  FROM public.companies c WHERE c.organization_id=organization_id_value;
  RETURN jsonb_set(result,'{companies}',company_items);
END;
$$;
CREATE OR REPLACE FUNCTION public.master_saas(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT master_private.company_detail_saas_api(p_action,p_payload);
$$;
REVOKE ALL ON FUNCTION master_private.company_detail_saas_api(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.company_detail_saas_api(text,jsonb) TO authenticated;
