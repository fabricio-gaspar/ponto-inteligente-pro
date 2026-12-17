-- Company contact information and a permission-checked, tenant-scoped Master edit.
ALTER TABLE public.companies ADD COLUMN email_contato text;

CREATE FUNCTION master_private.company_snapshot(c public.companies) RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT jsonb_build_object(
    'id',c.id,'name',c.nome,'document_type',c.tipo_documento,'document',c.cnpj,
    'registration',c.inscricao,'address',c.endereco,'district',c.bairro,'city',c.cidade,
    'postal_code',c.cep,'state',c.estado,'country',c.pais,'phone',c.telefone,'fax',c.fax,
    'contact_email',c.email_contato,'cei',c.cei,'payroll_number',c.numero_folha,'responsible_name',c.responsavel_nome,
    'responsible_role',c.responsavel_cargo,'responsible_email',c.responsavel_email,'active',c.ativo);
$$;
REVOKE ALL ON FUNCTION master_private.company_snapshot(public.companies) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION master_private.edit_company(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid; org_id uuid; company_id uuid; old_company public.companies%ROWTYPE;
  before_data jsonb; after_data jsonb; f jsonb; doc text; kind text; general_email text; person_email text;
BEGIN
  actor:=master_private.require_permission('customers.write');
  org_id:=nullif(p->>'organization_id','')::uuid;
  company_id:=nullif(p->>'company_id','')::uuid;
  f:=p->'fields';
  IF org_id IS NULL OR company_id IS NULL OR jsonb_typeof(f) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p->'expected') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Informe a empresa e os dados para edição.' USING ERRCODE='22023';
  END IF;
  -- Serialize with archival before testing whether the organization is available.
  PERFORM 1 FROM public.organizations WHERE id=org_id FOR SHARE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM master_private.archived_organizations WHERE organization_id=org_id) THEN
    RAISE EXCEPTION 'Organização não encontrada ou arquivada.' USING ERRCODE='22023';
  END IF;
  kind:=upper(btrim(coalesce(f->>'document_type','')));
  doc:=regexp_replace(coalesce(f->>'document',''),'[^0-9]','','g');
  general_email:=nullif(btrim(coalesce(f->>'contact_email','')),'');
  person_email:=nullif(btrim(coalesce(f->>'responsible_email','')),'');
  IF length(btrim(coalesce(f->>'name',''))) NOT BETWEEN 2 AND 150
     OR NOT master_private.valid_tax_id(kind,doc)
     OR length(btrim(coalesce(f->>'responsible_name',''))) NOT BETWEEN 2 AND 150
     OR length(btrim(coalesce(f->>'responsible_role',''))) NOT BETWEEN 2 AND 100
     OR length(btrim(coalesce(f->>'country',''))) NOT BETWEEN 1 AND 100
     OR length(coalesce(f->>'registration',''))>100 OR length(coalesce(f->>'address',''))>250
     OR length(coalesce(f->>'district',''))>150 OR length(coalesce(f->>'city',''))>150
     OR length(coalesce(f->>'state',''))>100 OR length(coalesce(f->>'postal_code',''))>30
     OR length(coalesce(f->>'phone',''))>40 OR length(coalesce(f->>'fax',''))>40
     OR length(coalesce(f->>'cei',''))>40 OR length(coalesce(f->>'payroll_number',''))>40
     OR (general_email IS NOT NULL AND (length(general_email)>254 OR general_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
     OR (person_email IS NOT NULL AND (length(person_email)>254 OR person_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) THEN
    RAISE EXCEPTION 'Confira nome, documento, país, responsável e contatos informados.' USING ERRCODE='22023';
  END IF;
  -- Match the advisory lock used by customers.add_company to prevent duplicates.
  PERFORM pg_advisory_xact_lock(hashtextextended(org_id::text||':'||doc,0));
  SELECT * INTO old_company FROM public.companies WHERE id=company_id AND organization_id=org_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Empresa não encontrada nesta organização.' USING ERRCODE='22023'; END IF;
  before_data:=master_private.company_snapshot(old_company);
  IF before_data IS DISTINCT FROM p->'expected' THEN
    RAISE EXCEPTION 'Os dados foram alterados por outra pessoa. Feche e abra a edição novamente.' USING ERRCODE='40001';
  END IF;
  IF EXISTS(SELECT 1 FROM public.companies c WHERE c.organization_id=org_id AND c.id<>company_id AND regexp_replace(c.cnpj,'[^0-9]','','g')=doc) THEN
    RAISE EXCEPTION 'Documento já cadastrado nesta organização.' USING ERRCODE='23505';
  END IF;
  IF (kind IS DISTINCT FROM old_company.tipo_documento OR doc IS DISTINCT FROM regexp_replace(old_company.cnpj,'[^0-9]','','g'))
     AND EXISTS(SELECT 1 FROM public.punches WHERE organization_id=org_id AND empresa_id=company_id) THEN
    RAISE EXCEPTION 'Não é possível alterar o CPF ou CNPJ de uma empresa com registros de ponto.' USING ERRCODE='55000';
  END IF;
  UPDATE public.companies SET nome=btrim(f->>'name'),tipo_documento=kind,cnpj=doc,
    inscricao=btrim(coalesce(f->>'registration','')),endereco=btrim(coalesce(f->>'address','')),
    bairro=btrim(coalesce(f->>'district','')),cidade=btrim(coalesce(f->>'city','')),
    cep=btrim(coalesce(f->>'postal_code','')),estado=upper(btrim(coalesce(f->>'state',''))),
    pais=btrim(f->>'country'),telefone=nullif(btrim(coalesce(f->>'phone','')),''),
    fax=nullif(btrim(coalesce(f->>'fax','')),''),email_contato=general_email,
    cei=nullif(btrim(coalesce(f->>'cei','')),''),numero_folha=nullif(btrim(coalesce(f->>'payroll_number','')),''),
    responsavel_nome=btrim(f->>'responsible_name'),responsavel_cargo=btrim(f->>'responsible_role'),
    responsavel_email=person_email
  WHERE id=company_id AND organization_id=org_id RETURNING master_private.company_snapshot(companies.*) INTO after_data;
  IF before_data IS DISTINCT FROM after_data THEN
    PERFORM master_private.log_event(actor,'customer.company_updated','company',company_id,org_id,before_data,after_data);
  END IF;
  RETURN after_data;
END;
$$;
REVOKE ALL ON FUNCTION master_private.edit_company(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION master_private.company_detail_saas_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; company_items jsonb; organization_id_value uuid;
BEGIN
  IF p_action='customers.update_company' THEN RETURN master_private.edit_company(p_payload); END IF;
  result:=master_private.archive_saas_api(p_action,p_payload);
  IF p_action<>'customers.get' THEN RETURN result; END IF;
  PERFORM master_private.require_permission('customers.read');
  organization_id_value:=(result->>'id')::uuid;
  SELECT coalesce(jsonb_agg(master_private.company_snapshot(c) ORDER BY c.nome,c.id),'[]'::jsonb)
    INTO company_items FROM public.companies c WHERE c.organization_id=organization_id_value;
  RETURN jsonb_set(result,'{companies}',company_items);
END;
$$;
