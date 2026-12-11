-- ============================================================
-- 1. Sequência de marcações: estava sem nenhuma proteção de acesso
-- ============================================================
ALTER TABLE public.company_punch_sequences ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.company_punch_sequences IS 'PROTEGIDA: RLS ativo sem politicas. Somente a funcao de servico (backend) le e avanca a sequencia de marcacoes.';

-- ============================================================
-- 2. Politicas que se aplicavam a "public" passam a exigir usuario autenticado
-- ============================================================
ALTER POLICY attendance_occurrences_tenant_manage ON public.attendance_occurrences TO authenticated;
ALTER POLICY attendance_occurrences_tenant_select ON public.attendance_occurrences TO authenticated;
ALTER POLICY biometric_sessions_tenant_manage ON public.biometric_sessions TO authenticated;
ALTER POLICY biometric_sessions_tenant_select ON public.biometric_sessions TO authenticated;
ALTER POLICY biometric_templates_tenant_manage ON public.biometric_templates TO authenticated;
ALTER POLICY biometric_templates_tenant_select ON public.biometric_templates TO authenticated;
ALTER POLICY kiosk_devices_tenant_manage ON public.kiosk_devices TO authenticated;
ALTER POLICY kiosk_devices_tenant_select ON public.kiosk_devices TO authenticated;
ALTER POLICY notification_outbox_tenant_manage ON public.notification_outbox TO authenticated;
ALTER POLICY notification_outbox_tenant_select ON public.notification_outbox TO authenticated;
ALTER POLICY "Admins manage subscription" ON public.organization_subscriptions TO authenticated;
ALTER POLICY "Members read subscription" ON public.organization_subscriptions TO authenticated;
ALTER POLICY period_closures_tenant_manage ON public.period_closures TO authenticated;
ALTER POLICY period_closures_tenant_select ON public.period_closures TO authenticated;
ALTER POLICY privacy_requests_tenant_manage ON public.privacy_requests TO authenticated;
ALTER POLICY privacy_requests_tenant_select ON public.privacy_requests TO authenticated;
ALTER POLICY punch_receipts_tenant_manage ON public.punch_receipts TO authenticated;
ALTER POLICY punch_receipts_tenant_select ON public.punch_receipts TO authenticated;
ALTER POLICY schedule_versions_tenant_manage ON public.schedule_versions TO authenticated;
ALTER POLICY schedule_versions_tenant_select ON public.schedule_versions TO authenticated;

-- Guarda: nenhuma politica visivel a anon/public pode mais chamar as funcoes auxiliares
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND roles && array['public','anon']::name[]
      AND concat(coalesce(qual,''), ' ', coalesce(with_check,''))
        ~ '(can_manage_organization|is_organization_member|is_platform_administrator|shares_organization_with|get_user_role|has_role)\('
  ) THEN
    RAISE EXCEPTION 'ainda existe politica visivel a anon/public chamando funcao auxiliar';
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.can_manage_organization(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_organization(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_organization_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_organization_member(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_platform_administrator() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_administrator() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.shares_organization_with(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shares_organization_with(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated, service_role;

-- ============================================================
-- 3. Fechamento e reabertura de periodo: apenas a funcao de servico
-- ============================================================
REVOKE EXECUTE ON FUNCTION public.close_period_secure(uuid, uuid, date, date, jsonb, text, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_period_secure(uuid, uuid, date, date, jsonb, text, jsonb, uuid) TO service_role;
COMMENT ON FUNCTION public.close_period_secure(uuid, uuid, date, date, jsonb, text, jsonb, uuid) IS 'PROTEGIDA: executavel apenas pela funcao de servico; autorizacao de gestor validada na funcao de fechamento.';

REVOKE EXECUTE ON FUNCTION public.reopen_period_secure(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_period_secure(uuid, uuid, text, uuid) TO service_role;
COMMENT ON FUNCTION public.reopen_period_secure(uuid, uuid, text, uuid) IS 'PROTEGIDA: executavel apenas pela funcao de servico; autorizacao de gestor validada na funcao de fechamento.';

-- ============================================================
-- 4. Funcoes de escrita planejada: autenticado apenas, nunca anon
-- ============================================================
REVOKE EXECUTE ON FUNCTION public.assign_employee_schedule(uuid, uuid, uuid, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_employee_schedule(uuid, uuid, uuid, date, date, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.initialize_organization(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initialize_organization(text, text, text, text) TO authenticated, service_role;

-- ============================================================
-- 5. Registro de auditoria: exige papel de gestao da organizacao
-- ============================================================
CREATE OR REPLACE FUNCTION public.record_audit_event(
  p_organization_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF NOT public.can_manage_organization(p_organization_id) THEN
    RAISE EXCEPTION 'Acesso negado: apenas gestao pode registrar auditoria' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
  VALUES (p_organization_id, p_action, p_entity_type, p_entity_id, auth.uid(), COALESCE(p_details, '{}'::jsonb))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.record_audit_event(uuid, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_audit_event(uuid, text, text, text, jsonb) TO authenticated, service_role;

-- ============================================================
-- 6. Recebimento de documentos: so o portal do funcionario registra
-- ============================================================
DROP POLICY IF EXISTS document_receipts_tenant_insert ON public.document_receipts;
REVOKE INSERT ON public.document_receipts FROM authenticated;
COMMENT ON TABLE public.document_receipts IS 'CONFIRMACOES SAO IMUTAVEIS e so podem ser criadas pelo portal do funcionario (funcao de servico); o painel apenas le.';

-- ============================================================
-- 7. Sessoes biomtricas: resultado so vem da funcao de servico
-- ============================================================
DROP POLICY IF EXISTS biometric_sessions_tenant_manage ON public.biometric_sessions;
REVOKE INSERT, UPDATE, DELETE ON public.biometric_sessions FROM authenticated;
GRANT SELECT ON public.biometric_sessions TO authenticated;
COMMENT ON TABLE public.biometric_sessions IS 'Status de verificacao biomtrica gravado apenas pela funcao de servico; usuarios do painel somente leem.';
