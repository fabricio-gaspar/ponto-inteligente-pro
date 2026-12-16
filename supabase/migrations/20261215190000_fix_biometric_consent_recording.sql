-- Corrige a gravação do consentimento biométrico no fluxo administrativo.
-- O escopo continua limitado à organização que o usuário pode administrar.

GRANT INSERT ON public.biometric_consents TO authenticated;
GRANT INSERT ON public.audit_logs TO authenticated;

DROP POLICY IF EXISTS biometric_consents_tenant_insert ON public.biometric_consents;
CREATE POLICY biometric_consents_tenant_insert
  ON public.biometric_consents
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_manage_organization(organization_id));

DROP POLICY IF EXISTS audit_logs_tenant_insert ON public.audit_logs;
CREATE POLICY audit_logs_tenant_insert
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_manage_organization(organization_id));
