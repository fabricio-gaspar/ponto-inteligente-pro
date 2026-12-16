-- One-use, short-lived enrollment codes. Only hashes are stored.
CREATE SCHEMA IF NOT EXISTS kiosk_private;
REVOKE ALL ON SCHEMA kiosk_private FROM PUBLIC,anon,authenticated;
CREATE TABLE kiosk_private.pairings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 2 AND 120),
  code_hash text NOT NULL UNIQUE CHECK(code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,
  consumed_at timestamptz,device_id uuid REFERENCES public.kiosk_devices(id),
  CHECK(expires_at>created_at),CHECK((consumed_at IS NULL)=(device_id IS NULL))
);
ALTER TABLE kiosk_private.pairings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kiosk_private.pairings FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.create_kiosk_pairing(p_org uuid,p_company uuid,p_name text,p_hash text,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_expires timestamptz:=clock_timestamp()+interval '10 minutes';
BEGIN
  IF p_org IS NULL OR p_company IS NULL OR p_actor IS NULL OR length(btrim(coalesce(p_name,''))) NOT BETWEEN 2 AND 120 OR coalesce(p_hash,'') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Dados de vinculação inválidos.' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=p_org AND user_id=p_actor AND ativo AND role IN ('owner','admin')) AND NOT EXISTS(SELECT 1 FROM public.platform_administrators WHERE user_id=p_actor) THEN RAISE EXCEPTION 'Administrador não autorizado.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.companies WHERE id=p_company AND organization_id=p_org AND ativo) THEN RAISE EXCEPTION 'Empresa indisponível.' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_org::text,96381));
  IF (SELECT count(*) FROM kiosk_private.pairings WHERE organization_id=p_org AND consumed_at IS NULL AND expires_at>clock_timestamp())>=10 THEN RAISE EXCEPTION 'Há muitos códigos de vinculação pendentes.' USING ERRCODE='54000'; END IF;
  INSERT INTO kiosk_private.pairings(organization_id,company_id,name,code_hash,created_by,expires_at) VALUES(p_org,p_company,btrim(p_name),p_hash,p_actor,v_expires) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(organization_id,action,entity_type,entity_id,user_id,details) VALUES(p_org,'KIOSK_PAIRING_CREATED','kiosk_pairing',v_id::text,p_actor,jsonb_build_object('company_id',p_company,'expires_at',v_expires));
  RETURN jsonb_build_object('expires_at',v_expires);
END;
$$;
CREATE FUNCTION public.claim_kiosk_pairing(p_hash text,p_secret_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_pair kiosk_private.pairings%ROWTYPE;v_device public.kiosk_devices%ROWTYPE;
BEGIN
  IF coalesce(p_hash,'') !~ '^[0-9a-f]{64}$' OR coalesce(p_secret_hash,'') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_pair FROM kiosk_private.pairings WHERE code_hash=p_hash FOR UPDATE;
  IF NOT FOUND OR v_pair.consumed_at IS NOT NULL OR v_pair.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=v_pair.organization_id AND user_id=v_pair.created_by AND ativo AND role IN ('owner','admin')) AND NOT EXISTS(SELECT 1 FROM public.platform_administrators WHERE user_id=v_pair.created_by) THEN RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.companies WHERE id=v_pair.company_id AND organization_id=v_pair.organization_id AND ativo) THEN RAISE EXCEPTION 'Código inválido ou expirado.' USING ERRCODE='22023'; END IF;
  INSERT INTO public.kiosk_devices(organization_id,company_id,name,secret_hash,status,created_by) VALUES(v_pair.organization_id,v_pair.company_id,v_pair.name,p_secret_hash,'active',v_pair.created_by) RETURNING * INTO v_device;
  UPDATE kiosk_private.pairings SET consumed_at=clock_timestamp(),device_id=v_device.id WHERE id=v_pair.id;
  INSERT INTO public.audit_logs(organization_id,action,entity_type,entity_id,user_id,details) VALUES(v_pair.organization_id,'KIOSK_DEVICE_PAIRED','kiosk_device',v_device.id::text,v_pair.created_by,jsonb_build_object('company_id',v_pair.company_id,'name',v_pair.name));
  RETURN jsonb_build_object('public_id',v_device.public_id,'organization_id',v_pair.organization_id,'company_id',v_pair.company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.create_kiosk_pairing(uuid,uuid,text,text,uuid),public.claim_kiosk_pairing(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_kiosk_pairing(uuid,uuid,text,text,uuid),public.claim_kiosk_pairing(text,text) TO service_role;

-- Determine direction while holding the same establishment lock used by the
-- atomic punch function; a retry keeps the original direction and receipt.
CREATE FUNCTION public.record_terminal_punch(p_organization_id uuid,p_employee_id uuid,p_timestamp timestamptz,p_device_id text,p_lat double precision,p_lng double precision,p_idempotency_key text,p_biometric_session_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_company uuid;v_zone text;v_day date;v_count bigint;v_type text;v_old public.punches%ROWTYPE;
BEGIN
  SELECT e.empresa_id,coalesce(o.timezone,'America/Sao_Paulo') INTO v_company,v_zone
    FROM public.employees e JOIN public.organizations o ON o.id=e.organization_id
    WHERE e.id=p_employee_id AND e.organization_id=p_organization_id AND e.ativo;
  IF v_company IS NULL OR p_device_id IS NULL THEN RAISE EXCEPTION 'Funcionário ou terminal inválido.' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_company::text,671));
  SELECT * INTO v_old FROM public.punches WHERE organization_id=p_organization_id AND idempotency_key=p_idempotency_key;
  IF FOUND THEN v_type:=v_old.type;
  ELSE
    BEGIN v_day:=((p_timestamp AT TIME ZONE v_zone)-interval '6 hours')::date;
    EXCEPTION WHEN invalid_parameter_value THEN v_zone:='America/Sao_Paulo';v_day:=((p_timestamp AT TIME ZONE v_zone)-interval '6 hours')::date; END;
    SELECT count(*) INTO v_count FROM public.punches p WHERE p.organization_id=p_organization_id AND p.empresa_id=v_company AND p.employee_id=p_employee_id AND p.status='ATIVO'
      AND ((p.timestamp AT TIME ZONE v_zone)-interval '6 hours')::date=v_day;
    v_type:=CASE WHEN v_count%2=0 THEN 'ENTRADA' ELSE 'SAIDA' END;
  END IF;
  RETURN public.record_verified_punch(p_organization_id,p_employee_id,p_timestamp,v_type,'kiosk',p_device_id,p_lat,p_lng,p_idempotency_key,p_biometric_session_id);
END;
$$;
REVOKE ALL ON FUNCTION public.record_terminal_punch(uuid,uuid,timestamptz,text,double precision,double precision,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_terminal_punch(uuid,uuid,timestamptz,text,double precision,double precision,text,uuid) TO service_role;
