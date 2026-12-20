-- Preserve an already-enabled legacy v1 consent without allowing it to enable
-- biometrics again. The BEFORE employee trigger observes the persisted state.
CREATE OR REPLACE FUNCTION public.biometric_employee_eligible(p_organization_id uuid, p_employee_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
 SELECT EXISTS (SELECT 1 FROM public.employees e WHERE e.id=p_employee_id AND e.organization_id=p_organization_id AND (
   EXISTS (SELECT 1 FROM public.biometric_administrative_authorizations a
    WHERE a.organization_id=e.organization_id AND a.employee_id=e.id AND a.revoked_at IS NULL)
   OR EXISTS (SELECT 1 FROM public.biometric_consents c
    WHERE c.organization_id=e.organization_id AND c.employee_id=e.id
      AND (c.versao_termo='2.0' OR (c.versao_termo='1.0' AND e.facial_enabled IS TRUE))
      AND NOT EXISTS (SELECT 1 FROM public.audit_logs l WHERE l.organization_id=e.organization_id
       AND l.entity_id=e.id::text AND l.action='EMPLOYEE_BIOMETRIC_CONSENT_REVOKED' AND l.timestamp>=c.data_aceite))
 ))
$$;
