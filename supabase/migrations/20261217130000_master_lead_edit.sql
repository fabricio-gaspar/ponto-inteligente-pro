-- Update opportunity details without replacing the stage or its audit history.
CREATE FUNCTION master_private.edit_lead(p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid;lead_id uuid;v_name text;email text;employees integer;amount bigint;v_notes text;before_row master_private.leads%ROWTYPE;
BEGIN
  actor:=master_private.require_permission('leads.write');
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  lead_id:=(p_payload->>'lead_id')::uuid;v_name:=btrim(coalesce(p_payload->>'name',''));email:=nullif(lower(btrim(coalesce(p_payload->>'contact_email',''))),'');
  employees:=nullif(p_payload->>'expected_employees','')::integer;amount:=nullif(p_payload->>'estimated_cents','')::bigint;v_notes:=coalesce(p_payload->>'notes','');
  IF length(v_name) NOT BETWEEN 2 AND 150 OR employees<=0 OR amount<0 OR amount>99999999999999 OR length(v_notes)>3000
    OR (email IS NOT NULL AND (length(email)>254 OR email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')) THEN RAISE EXCEPTION 'Dados da oportunidade inválidos.' USING ERRCODE='22023'; END IF;
  SELECT * INTO before_row FROM master_private.leads WHERE id=lead_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Oportunidade não encontrada.' USING ERRCODE='22023'; END IF;
  UPDATE master_private.leads SET name=v_name,contact_email=email,expected_employees=employees,estimated_cents=amount,notes=v_notes,updated_at=now() WHERE id=lead_id;
  PERFORM master_private.log_event(actor,'lead.edited','lead',lead_id,NULL,jsonb_build_object('name',before_row.name),jsonb_build_object('name',v_name));
  RETURN jsonb_build_object('id',lead_id);
END;
$$;
CREATE FUNCTION public.master_lead_edit(p_payload jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.edit_lead(p_payload); $$;
REVOKE ALL ON FUNCTION master_private.edit_lead(jsonb),public.master_lead_edit(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.edit_lead(jsonb),public.master_lead_edit(jsonb) TO authenticated;
