-- Alterações administrativas preservam condições usadas e histórico financeiro.
CREATE FUNCTION master_private.commercial_manage_api(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor uuid;v_id uuid;v_new uuid;v_name text;v_code text;v_email text;
  v_coupon master_private.coupons%ROWTYPE;v_partner master_private.partners%ROWTYPE;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Dados inválidos.' USING ERRCODE='22023'; END IF;
  v_name:=btrim(coalesce(p_payload->>'name',''));
  IF length(v_name) NOT BETWEEN 2 AND 150 THEN RAISE EXCEPTION 'Informe um nome válido.' USING ERRCODE='22023'; END IF;
  IF p_action='coupon.edit' THEN
    v_actor:=master_private.require_permission('plans.publish');v_id:=(p_payload->>'id')::uuid;
    SELECT * INTO v_coupon FROM master_private.coupons WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cupom não encontrado.' USING ERRCODE='22023'; END IF;
    UPDATE master_private.coupons SET name=v_name WHERE id=v_id;
    PERFORM master_private.log_event(v_actor,'coupon.edited','coupon',v_id,NULL,jsonb_build_object('name',v_coupon.name),jsonb_build_object('name',v_name));
    RETURN jsonb_build_object('id',v_id);
  ELSIF p_action='partner.edit' OR p_action='partner.duplicate' THEN
    v_actor:=master_private.require_permission('terms.write');v_id:=(p_payload->>'id')::uuid;
    v_email:=nullif(lower(btrim(coalesce(p_payload->>'email',''))),'');
    IF v_email IS NOT NULL AND (length(v_email)>254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN RAISE EXCEPTION 'E-mail inválido.' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_partner FROM master_private.partners WHERE id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Parceiro não encontrado.' USING ERRCODE='22023'; END IF;
    IF p_action='partner.edit' THEN
      UPDATE master_private.partners SET name=v_name,contact_email=v_email WHERE id=v_id;
      PERFORM master_private.log_event(v_actor,'partner.edited','partner',v_id,NULL,jsonb_build_object('name',v_partner.name),jsonb_build_object('name',v_name));
      RETURN jsonb_build_object('id',v_id);
    END IF;
    v_code:=upper(btrim(coalesce(p_payload->>'code','')));
    IF v_code !~ '^[A-Z0-9_-]{3,40}$' THEN RAISE EXCEPTION 'Informe um código válido.' USING ERRCODE='22023'; END IF;
    INSERT INTO master_private.partners(name,referral_code,contact_email,status,created_by)
      VALUES(v_name,v_code,v_email,'disabled',v_actor) RETURNING id INTO v_new;
    PERFORM master_private.log_event(v_actor,'partner.duplicated','partner',v_new,NULL,NULL,jsonb_build_object('source_partner_id',v_id,'referral_code',v_code));
    RETURN jsonb_build_object('id',v_new,'status','disabled');
  END IF;
  RAISE EXCEPTION 'Ação desconhecida.' USING ERRCODE='22023';
END;
$$;
CREATE FUNCTION public.master_commercial_manage(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT master_private.commercial_manage_api(p_action,p_payload); $$;
REVOKE ALL ON FUNCTION master_private.commercial_manage_api(text,jsonb),public.master_commercial_manage(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION master_private.commercial_manage_api(text,jsonb),public.master_commercial_manage(text,jsonb) TO authenticated;
