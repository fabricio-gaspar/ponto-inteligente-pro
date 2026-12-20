-- A shared kiosk receives only a short-lived session limited to biometric consent.
ALTER TABLE public.employee_portal_sessions
  ADD COLUMN session_scope text NOT NULL DEFAULT 'portal'
  CHECK (session_scope IN ('portal', 'kiosk_biometric'));

-- Only the portal's service role may record a password-confirmed choice.
-- Lock the portal session and employee for the duration of the entire choice.
CREATE FUNCTION public.record_employee_biometric_choice(
  p_session_id uuid, p_organization_id uuid, p_employee_id uuid, p_company_id uuid,
  p_revoke boolean, p_version text, p_term_hash text, p_ip text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_session public.employee_portal_sessions%ROWTYPE;
  v_employee public.employees%ROWTYPE;
BEGIN
  SELECT * INTO v_session FROM public.employee_portal_sessions
    WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.organization_id IS DISTINCT FROM p_organization_id
    OR v_session.employee_id IS DISTINCT FROM p_employee_id
    OR v_session.revoked_at IS NOT NULL OR v_session.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'Sessão do portal inválida ou expirada' USING ERRCODE = 'P0001';
  END IF;
  -- Compatible with the FK KEY SHARE taken when a punch is inserted, while
  -- still excluding another choice or a new biometric session (FOR SHARE).
  SELECT * INTO v_employee FROM public.employees
    WHERE id = p_employee_id FOR NO KEY UPDATE;
  IF NOT FOUND OR v_employee.organization_id IS DISTINCT FROM p_organization_id
    OR v_employee.empresa_id IS DISTINCT FROM p_company_id
    OR NOT v_employee.ativo OR (v_session.session_scope <> 'kiosk_biometric'
      AND lower(trim(v_employee.portal_nivel)) NOT IN ('leitura', 'completo'))
    OR NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND organization_id = p_organization_id)
    OR v_session.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'Sessão do portal inválida ou expirada' USING ERRCODE = 'P0001';
  END IF;
  IF p_revoke IS NULL OR p_version IS DISTINCT FROM '2.0'
    OR p_term_hash IS NULL OR p_term_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Dados do termo inválidos' USING ERRCODE = '22023';
  END IF;
  IF NOT p_revoke THEN
    INSERT INTO public.biometric_consents (organization_id, employee_id, versao_termo, hash_termo, ip, data_aceite)
    VALUES (p_organization_id, p_employee_id, p_version, p_term_hash, p_ip, clock_timestamp());
  END IF;
  UPDATE public.employees SET facial_enabled = NOT p_revoke WHERE id = p_employee_id;
  IF p_revoke THEN
    UPDATE public.biometric_sessions SET status = 'failed'
      WHERE organization_id = p_organization_id AND employee_id = p_employee_id
        AND status IN ('created', 'passed');
  END IF;
  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, details, "timestamp")
  VALUES (p_organization_id,
    CASE WHEN p_revoke THEN 'EMPLOYEE_BIOMETRIC_CONSENT_REVOKED' ELSE 'EMPLOYEE_BIOMETRIC_CONSENT_SIGNED' END,
    'employee', p_employee_id::text,
    jsonb_build_object('employeeId', p_employee_id, 'sessionId', p_session_id,
      'version', p_version, 'ip', p_ip, 'termHash', p_term_hash), clock_timestamp());
END;
$$;
REVOKE ALL ON FUNCTION public.record_employee_biometric_choice(uuid,uuid,uuid,uuid,boolean,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_employee_biometric_choice(uuid,uuid,uuid,uuid,boolean,text,text,text) TO service_role;

-- Serialize creation with consent changes; an eligibility check performed by a
-- caller before revocation must not create a fresh session after revocation.
CREATE FUNCTION public.guard_biometric_session_creation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM 1 FROM public.employees
    WHERE id = NEW.employee_id AND organization_id = NEW.organization_id
      AND ativo AND facial_enabled FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Funcionário sem habilitação biométrica' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_biometric_session_creation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_biometric_session_creation BEFORE INSERT ON public.biometric_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_biometric_session_creation();
