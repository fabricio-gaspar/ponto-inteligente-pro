-- Schema-only source; no customer rows, credentials or secrets.
-- Target: clean PostgreSQL 17 database. See README.md.

ALTER TABLE public.abonos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assinaturas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_punch_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_portal_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_portal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_schedule_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_schedule_day_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escalas_mensais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extra_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funcoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.justificativas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kiosk_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.occurrence_acknowledgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.period_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_administrators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.punch_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.punch_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.punches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timecard_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_sites ENABLE ROW LEVEL SECURITY;

CREATE POLICY abonos_select ON public.abonos AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY abonos_write ON public.abonos AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY assinaturas_select ON public.assinaturas AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY attendance_occurrences_tenant_manage ON public.attendance_occurrences AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY attendance_occurrences_tenant_select ON public.attendance_occurrences AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY audit_logs_select ON public.audit_logs AS PERMISSIVE FOR SELECT TO authenticated USING (((organization_id IS NOT NULL) AND can_manage_organization(organization_id)));

CREATE POLICY biometric_consents_select ON public.biometric_consents AS PERMISSIVE FOR SELECT TO authenticated USING (can_manage_organization(organization_id));

CREATE POLICY biometric_sessions_tenant_select ON public.biometric_sessions AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY biometric_templates_tenant_manage ON public.biometric_templates AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY biometric_templates_tenant_select ON public.biometric_templates AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY companies_insert ON public.companies AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY companies_select ON public.companies AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY companies_update ON public.companies AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY cost_centers_tenant_insert ON public.cost_centers AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY cost_centers_tenant_select ON public.cost_centers AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY cost_centers_tenant_update ON public.cost_centers AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY customers_tenant_insert ON public.customers AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY customers_tenant_select ON public.customers AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY customers_tenant_update ON public.customers AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY departments_select ON public.departments AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY departments_write ON public.departments AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY document_receipts_tenant_select ON public.document_receipts AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY employee_assignments_tenant_insert ON public.employee_assignments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_assignments_tenant_select ON public.employee_assignments AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY employee_assignments_tenant_update ON public.employee_assignments AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_documents_select ON public.employee_documents AS PERMISSIVE FOR SELECT TO authenticated USING (can_manage_organization(organization_id));

CREATE POLICY employee_documents_write ON public.employee_documents AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_leaves_select ON public.employee_leaves AS PERMISSIVE FOR SELECT TO authenticated USING (can_manage_organization(organization_id));

CREATE POLICY employee_leaves_write ON public.employee_leaves AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_schedule_assignments_tenant_insert ON public.employee_schedule_assignments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_schedule_assignments_tenant_select ON public.employee_schedule_assignments AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY employee_schedule_assignments_tenant_update ON public.employee_schedule_assignments AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_schedule_day_overrides_tenant_insert ON public.employee_schedule_day_overrides AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employee_schedule_day_overrides_tenant_select ON public.employee_schedule_day_overrides AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY employee_schedule_day_overrides_tenant_update ON public.employee_schedule_day_overrides AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employees_insert ON public.employees AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY employees_select ON public.employees AS PERMISSIVE FOR SELECT TO authenticated USING (can_manage_organization(organization_id));

CREATE POLICY employees_update ON public.employees AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY escalas_select ON public.escalas_mensais AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY escalas_write ON public.escalas_mensais AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY export_logs_insert ON public.export_logs AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY export_logs_select ON public.export_logs AS PERMISSIVE FOR SELECT TO authenticated USING (can_manage_organization(organization_id));

CREATE POLICY extra_config_select ON public.extra_config AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY extra_config_write ON public.extra_config AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY funcoes_select ON public.funcoes AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY funcoes_write ON public.funcoes AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY holidays_select ON public.holidays AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY holidays_write ON public.holidays AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY justificativas_select ON public.justificativas AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY justificativas_write ON public.justificativas AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY kiosk_devices_tenant_manage ON public.kiosk_devices AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY kiosk_devices_tenant_select ON public.kiosk_devices AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY notification_outbox_tenant_manage ON public.notification_outbox AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY notification_outbox_tenant_select ON public.notification_outbox AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY occurrence_acknowledgments_select ON public.occurrence_acknowledgments AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT can_manage_organization(occurrence_acknowledgments.organization_id) AS can_manage_organization));

CREATE POLICY memberships_select ON public.organization_memberships AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR can_manage_organization(organization_id)));

CREATE POLICY "Members read subscription" ON public.organization_subscriptions AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY organizations_select ON public.organizations AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(id));

CREATE POLICY organizations_update ON public.organizations AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(id)) WITH CHECK (can_manage_organization(id));

CREATE POLICY period_closures_tenant_manage ON public.period_closures AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY period_closures_tenant_select ON public.period_closures AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY privacy_requests_tenant_manage ON public.privacy_requests AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY privacy_requests_tenant_select ON public.privacy_requests AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY profiles_select ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING (shares_organization_with(user_id));

CREATE POLICY profiles_update_self ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE POLICY projects_tenant_insert ON public.projects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY projects_tenant_select ON public.projects AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY projects_tenant_update ON public.projects AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY punch_cancellations_select ON public.punch_cancellations AS PERMISSIVE FOR SELECT TO authenticated USING (can_manage_organization(organization_id));

CREATE POLICY punch_receipts_tenant_manage ON public.punch_receipts AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY punch_receipts_tenant_select ON public.punch_receipts AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY punches_managed_update ON public.punches AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY punches_select ON public.punches AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY schedule_versions_tenant_manage ON public.schedule_versions AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY schedule_versions_tenant_select ON public.schedule_versions AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY schedules_select ON public.schedules AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY schedules_write ON public.schedules AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY timecard_edits_select ON public.timecard_edits AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY timecard_edits_write ON public.timecard_edits AS PERMISSIVE FOR ALL TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY user_roles_select_self ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT can_view_user_role(user_roles.user_id) AS can_view_user_role));

CREATE POLICY work_sites_tenant_insert ON public.work_sites AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (can_manage_organization(organization_id));

CREATE POLICY work_sites_tenant_select ON public.work_sites AS PERMISSIVE FOR SELECT TO authenticated USING (is_organization_member(organization_id));

CREATE POLICY work_sites_tenant_update ON public.work_sites AS PERMISSIVE FOR UPDATE TO authenticated USING (can_manage_organization(organization_id)) WITH CHECK (can_manage_organization(organization_id));


-- Minimal private-file compatibility policies. There is intentionally no
-- reusable SELECT policy on storage.objects.
CREATE POLICY employee_documents_tenant_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  );
CREATE POLICY employee_documents_tenant_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  )
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  );
CREATE POLICY employee_documents_tenant_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.can_manage_organization(public.safe_uuid((storage.foldername(name))[1]))
  );

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER guard_independent_absence_credit BEFORE INSERT OR DELETE OR UPDATE ON public.abonos FOR EACH ROW EXECUTE FUNCTION guard_independent_time_adjustment();
CREATE TRIGGER set_abono_organization BEFORE INSERT OR UPDATE OF funcionario_id ON public.abonos FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee_funcionario();
CREATE TRIGGER enforce_signature_immutability BEFORE DELETE OR UPDATE ON public.assinaturas FOR EACH ROW EXECUTE FUNCTION block_signature_modification();
CREATE TRIGGER set_signature_organization BEFORE INSERT OR UPDATE OF employee_id ON public.assinaturas FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee();
CREATE TRIGGER guard_occurrence_request_author BEFORE UPDATE ON public.attendance_occurrences FOR EACH ROW EXECUTE FUNCTION guard_occurrence_request_author();
CREATE TRIGGER prevent_self_occurrence_approval BEFORE INSERT OR UPDATE ON public.attendance_occurrences FOR EACH ROW EXECUTE FUNCTION prevent_self_occurrence_approval();
CREATE TRIGGER trg_guard_closed_occurrences BEFORE INSERT OR DELETE OR UPDATE ON public.attendance_occurrences FOR EACH ROW EXECUTE FUNCTION guard_closed_attendance_period();
CREATE TRIGGER enforce_audit_immutability BEFORE DELETE OR UPDATE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION block_audit_log_modification();
CREATE TRIGGER enforce_consent_immutability BEFORE DELETE OR UPDATE ON public.biometric_consents FOR EACH ROW EXECUTE FUNCTION block_consent_modification();
CREATE TRIGGER set_biometric_consent_organization BEFORE INSERT OR UPDATE OF employee_id ON public.biometric_consents FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee();
CREATE TRIGGER trg_immutable_biometric_sessions BEFORE DELETE ON public.biometric_sessions FOR EACH ROW EXECUTE FUNCTION prevent_evidence_mutation();
CREATE TRIGGER prevent_company_delete BEFORE DELETE ON public.companies FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();
CREATE TRIGGER set_department_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.departments FOR EACH ROW EXECUTE FUNCTION set_organization_from_company();
CREATE TRIGGER trg_immutable_document_receipts BEFORE DELETE OR UPDATE ON public.document_receipts FOR EACH ROW EXECUTE FUNCTION prevent_evidence_mutation();
CREATE TRIGGER trg_prevent_assignment_overlap BEFORE INSERT OR UPDATE ON public.employee_assignments FOR EACH ROW EXECUTE FUNCTION prevent_assignment_overlap();
CREATE TRIGGER set_employee_document_organization BEFORE INSERT OR UPDATE OF employee_id ON public.employee_documents FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee();
CREATE TRIGGER guard_independent_leave_adjustment BEFORE INSERT OR DELETE OR UPDATE ON public.employee_leaves FOR EACH ROW EXECUTE FUNCTION guard_independent_time_adjustment();
CREATE TRIGGER set_employee_leave_organization BEFORE INSERT OR UPDATE OF employee_id ON public.employee_leaves FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee();
CREATE TRIGGER trg_mirror_employee_leave_occurrence AFTER INSERT OR DELETE OR UPDATE ON public.employee_leaves FOR EACH ROW EXECUTE FUNCTION mirror_employee_leave_occurrence();
CREATE TRIGGER trg_employee_schedule_assignment_closed_period BEFORE INSERT OR UPDATE ON public.employee_schedule_assignments FOR EACH ROW EXECUTE FUNCTION protect_employee_schedule_closed_period();
CREATE TRIGGER trg_prevent_employee_schedule_overlap BEFORE INSERT OR UPDATE ON public.employee_schedule_assignments FOR EACH ROW EXECUTE FUNCTION prevent_employee_schedule_overlap();
CREATE TRIGGER trg_employee_schedule_override_closed_period BEFORE INSERT OR UPDATE ON public.employee_schedule_day_overrides FOR EACH ROW EXECUTE FUNCTION protect_employee_schedule_closed_period();
CREATE TRIGGER guard_employee_plan_capacity BEFORE INSERT OR UPDATE OF ativo, organization_id ON public.employees FOR EACH ROW EXECUTE FUNCTION guard_employee_plan_capacity();
CREATE TRIGGER prevent_employee_delete BEFORE DELETE ON public.employees FOR EACH ROW EXECUTE FUNCTION prevent_historical_delete();
CREATE TRIGGER set_employee_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.employees FOR EACH ROW EXECUTE FUNCTION set_organization_from_company();
CREATE TRIGGER update_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER zz_guard_employee_biometric_enable BEFORE INSERT OR UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION guard_employee_biometric_enable();
CREATE TRIGGER set_escala_organization BEFORE INSERT OR UPDATE OF employee_id ON public.escalas_mensais FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee();
CREATE TRIGGER update_escalas_mensais_updated_at BEFORE UPDATE ON public.escalas_mensais FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER enforce_export_log_immutability BEFORE DELETE OR UPDATE ON public.export_logs FOR EACH ROW EXECUTE FUNCTION block_export_log_modification();
CREATE TRIGGER set_export_log_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.export_logs FOR EACH ROW EXECUTE FUNCTION set_organization_from_company_config();
CREATE TRIGGER set_extra_config_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.extra_config FOR EACH ROW EXECUTE FUNCTION set_organization_from_company_config();
CREATE TRIGGER update_extra_config_updated_at BEFORE UPDATE ON public.extra_config FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_function_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.funcoes FOR EACH ROW EXECUTE FUNCTION set_organization_from_company();
CREATE TRIGGER set_holiday_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.holidays FOR EACH ROW EXECUTE FUNCTION set_organization_from_company();
CREATE TRIGGER set_justificativa_organization BEFORE INSERT OR UPDATE OF funcionario_id ON public.justificativas FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee_funcionario();
CREATE TRIGGER occurrence_acknowledgments_immutable BEFORE DELETE OR UPDATE ON public.occurrence_acknowledgments FOR EACH ROW EXECUTE FUNCTION prevent_evidence_mutation();
CREATE TRIGGER enforce_punch_cancellation_immutability BEFORE DELETE OR UPDATE ON public.punch_cancellations FOR EACH ROW EXECUTE FUNCTION block_punch_cancellation_modification();
CREATE TRIGGER trg_immutable_punch_receipts BEFORE DELETE OR UPDATE ON public.punch_receipts FOR EACH ROW EXECUTE FUNCTION prevent_evidence_mutation();
CREATE TRIGGER audit_punch_cancellation AFTER UPDATE ON public.punches FOR EACH ROW EXECUTE FUNCTION log_punch_cancellation();
CREATE TRIGGER enforce_punch_immutability BEFORE UPDATE ON public.punches FOR EACH ROW EXECUTE FUNCTION block_punch_immutable_fields();
CREATE TRIGGER set_punch_organization BEFORE INSERT ON public.punches FOR EACH ROW EXECUTE FUNCTION assign_punch_integrity_fields();
CREATE TRIGGER set_schedule_organization BEFORE INSERT OR UPDATE OF empresa_id ON public.schedules FOR EACH ROW EXECUTE FUNCTION set_organization_from_company();
CREATE TRIGGER trg_version_schedule_rules AFTER INSERT OR UPDATE ON public.schedules FOR EACH ROW EXECUTE FUNCTION version_schedule_rules();
CREATE TRIGGER guard_independent_time_adjustment BEFORE INSERT OR DELETE OR UPDATE ON public.timecard_edits FOR EACH ROW EXECUTE FUNCTION guard_independent_time_adjustment();
CREATE TRIGGER set_timecard_edit_organization BEFORE INSERT OR UPDATE OF employee_id ON public.timecard_edits FOR EACH ROW EXECUTE FUNCTION set_organization_from_employee();
CREATE TRIGGER update_timecard_edits_updated_at BEFORE UPDATE ON public.timecard_edits FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


REVOKE ALL ON TABLE public.abonos FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.abonos TO anon;
GRANT INSERT ON TABLE public.abonos TO anon;
GRANT SELECT ON TABLE public.abonos TO anon;
GRANT UPDATE ON TABLE public.abonos TO anon;
GRANT DELETE ON TABLE public.abonos TO authenticated;
GRANT INSERT ON TABLE public.abonos TO authenticated;
GRANT SELECT ON TABLE public.abonos TO authenticated;
GRANT UPDATE ON TABLE public.abonos TO authenticated;
GRANT DELETE ON TABLE public.abonos TO service_role;
GRANT INSERT ON TABLE public.abonos TO service_role;
GRANT SELECT ON TABLE public.abonos TO service_role;
GRANT UPDATE ON TABLE public.abonos TO service_role;

REVOKE ALL ON TABLE public.assinaturas FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.assinaturas TO anon;
GRANT SELECT ON TABLE public.assinaturas TO anon;
GRANT UPDATE ON TABLE public.assinaturas TO anon;
GRANT DELETE ON TABLE public.assinaturas TO authenticated;
GRANT SELECT ON TABLE public.assinaturas TO authenticated;
GRANT UPDATE ON TABLE public.assinaturas TO authenticated;
GRANT DELETE ON TABLE public.assinaturas TO service_role;
GRANT INSERT ON TABLE public.assinaturas TO service_role;
GRANT SELECT ON TABLE public.assinaturas TO service_role;
GRANT UPDATE ON TABLE public.assinaturas TO service_role;

REVOKE ALL ON TABLE public.attendance_occurrences FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.attendance_occurrences TO anon;
GRANT INSERT ON TABLE public.attendance_occurrences TO anon;
GRANT SELECT ON TABLE public.attendance_occurrences TO anon;
GRANT UPDATE ON TABLE public.attendance_occurrences TO anon;
GRANT DELETE ON TABLE public.attendance_occurrences TO authenticated;
GRANT INSERT ON TABLE public.attendance_occurrences TO authenticated;
GRANT SELECT ON TABLE public.attendance_occurrences TO authenticated;
GRANT UPDATE ON TABLE public.attendance_occurrences TO authenticated;
GRANT DELETE ON TABLE public.attendance_occurrences TO service_role;
GRANT INSERT ON TABLE public.attendance_occurrences TO service_role;
GRANT SELECT ON TABLE public.attendance_occurrences TO service_role;
GRANT UPDATE ON TABLE public.attendance_occurrences TO service_role;

REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.audit_logs TO anon;
GRANT INSERT ON TABLE public.audit_logs TO anon;
GRANT SELECT ON TABLE public.audit_logs TO anon;
GRANT UPDATE ON TABLE public.audit_logs TO anon;
GRANT DELETE ON TABLE public.audit_logs TO authenticated;
GRANT INSERT ON TABLE public.audit_logs TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;
GRANT UPDATE ON TABLE public.audit_logs TO authenticated;
GRANT DELETE ON TABLE public.audit_logs TO service_role;
GRANT INSERT ON TABLE public.audit_logs TO service_role;
GRANT SELECT ON TABLE public.audit_logs TO service_role;
GRANT UPDATE ON TABLE public.audit_logs TO service_role;

REVOKE ALL ON TABLE public.biometric_consents FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.biometric_consents TO anon;
GRANT SELECT ON TABLE public.biometric_consents TO anon;
GRANT UPDATE ON TABLE public.biometric_consents TO anon;
GRANT DELETE ON TABLE public.biometric_consents TO authenticated;
GRANT SELECT ON TABLE public.biometric_consents TO authenticated;
GRANT UPDATE ON TABLE public.biometric_consents TO authenticated;
GRANT DELETE ON TABLE public.biometric_consents TO service_role;
GRANT INSERT ON TABLE public.biometric_consents TO service_role;
GRANT SELECT ON TABLE public.biometric_consents TO service_role;
GRANT UPDATE ON TABLE public.biometric_consents TO service_role;

REVOKE ALL ON TABLE public.biometric_sessions FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.biometric_sessions TO anon;
GRANT INSERT ON TABLE public.biometric_sessions TO anon;
GRANT SELECT ON TABLE public.biometric_sessions TO anon;
GRANT UPDATE ON TABLE public.biometric_sessions TO anon;
GRANT SELECT ON TABLE public.biometric_sessions TO authenticated;
GRANT DELETE ON TABLE public.biometric_sessions TO service_role;
GRANT INSERT ON TABLE public.biometric_sessions TO service_role;
GRANT SELECT ON TABLE public.biometric_sessions TO service_role;
GRANT UPDATE ON TABLE public.biometric_sessions TO service_role;

REVOKE ALL ON TABLE public.biometric_templates FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.biometric_templates TO anon;
GRANT INSERT ON TABLE public.biometric_templates TO anon;
GRANT SELECT ON TABLE public.biometric_templates TO anon;
GRANT UPDATE ON TABLE public.biometric_templates TO anon;
GRANT DELETE ON TABLE public.biometric_templates TO authenticated;
GRANT INSERT ON TABLE public.biometric_templates TO authenticated;
GRANT SELECT ON TABLE public.biometric_templates TO authenticated;
GRANT UPDATE ON TABLE public.biometric_templates TO authenticated;
GRANT DELETE ON TABLE public.biometric_templates TO service_role;
GRANT INSERT ON TABLE public.biometric_templates TO service_role;
GRANT SELECT ON TABLE public.biometric_templates TO service_role;
GRANT UPDATE ON TABLE public.biometric_templates TO service_role;

REVOKE ALL ON TABLE public.companies FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.companies TO anon;
GRANT INSERT ON TABLE public.companies TO anon;
GRANT SELECT ON TABLE public.companies TO anon;
GRANT UPDATE ON TABLE public.companies TO anon;
GRANT DELETE ON TABLE public.companies TO authenticated;
GRANT INSERT ON TABLE public.companies TO authenticated;
GRANT SELECT ON TABLE public.companies TO authenticated;
GRANT UPDATE ON TABLE public.companies TO authenticated;
GRANT DELETE ON TABLE public.companies TO service_role;
GRANT INSERT ON TABLE public.companies TO service_role;
GRANT SELECT ON TABLE public.companies TO service_role;
GRANT UPDATE ON TABLE public.companies TO service_role;

REVOKE ALL ON TABLE public.company_punch_sequences FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.company_punch_sequences TO anon;
GRANT INSERT ON TABLE public.company_punch_sequences TO anon;
GRANT SELECT ON TABLE public.company_punch_sequences TO anon;
GRANT UPDATE ON TABLE public.company_punch_sequences TO anon;
GRANT DELETE ON TABLE public.company_punch_sequences TO authenticated;
GRANT INSERT ON TABLE public.company_punch_sequences TO authenticated;
GRANT SELECT ON TABLE public.company_punch_sequences TO authenticated;
GRANT UPDATE ON TABLE public.company_punch_sequences TO authenticated;
GRANT DELETE ON TABLE public.company_punch_sequences TO service_role;
GRANT INSERT ON TABLE public.company_punch_sequences TO service_role;
GRANT SELECT ON TABLE public.company_punch_sequences TO service_role;
GRANT UPDATE ON TABLE public.company_punch_sequences TO service_role;

REVOKE ALL ON TABLE public.cost_centers FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.cost_centers TO anon;
GRANT INSERT ON TABLE public.cost_centers TO anon;
GRANT SELECT ON TABLE public.cost_centers TO anon;
GRANT UPDATE ON TABLE public.cost_centers TO anon;
GRANT DELETE ON TABLE public.cost_centers TO authenticated;
GRANT INSERT ON TABLE public.cost_centers TO authenticated;
GRANT SELECT ON TABLE public.cost_centers TO authenticated;
GRANT UPDATE ON TABLE public.cost_centers TO authenticated;
GRANT DELETE ON TABLE public.cost_centers TO service_role;
GRANT INSERT ON TABLE public.cost_centers TO service_role;
GRANT SELECT ON TABLE public.cost_centers TO service_role;
GRANT UPDATE ON TABLE public.cost_centers TO service_role;

REVOKE ALL ON TABLE public.customers FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.customers TO anon;
GRANT INSERT ON TABLE public.customers TO anon;
GRANT SELECT ON TABLE public.customers TO anon;
GRANT UPDATE ON TABLE public.customers TO anon;
GRANT DELETE ON TABLE public.customers TO authenticated;
GRANT INSERT ON TABLE public.customers TO authenticated;
GRANT SELECT ON TABLE public.customers TO authenticated;
GRANT UPDATE ON TABLE public.customers TO authenticated;
GRANT DELETE ON TABLE public.customers TO service_role;
GRANT INSERT ON TABLE public.customers TO service_role;
GRANT SELECT ON TABLE public.customers TO service_role;
GRANT UPDATE ON TABLE public.customers TO service_role;

REVOKE ALL ON TABLE public.departments FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.departments TO anon;
GRANT INSERT ON TABLE public.departments TO anon;
GRANT SELECT ON TABLE public.departments TO anon;
GRANT UPDATE ON TABLE public.departments TO anon;
GRANT DELETE ON TABLE public.departments TO authenticated;
GRANT INSERT ON TABLE public.departments TO authenticated;
GRANT SELECT ON TABLE public.departments TO authenticated;
GRANT UPDATE ON TABLE public.departments TO authenticated;
GRANT DELETE ON TABLE public.departments TO service_role;
GRANT INSERT ON TABLE public.departments TO service_role;
GRANT SELECT ON TABLE public.departments TO service_role;
GRANT UPDATE ON TABLE public.departments TO service_role;

REVOKE ALL ON TABLE public.document_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.document_receipts TO anon;
GRANT INSERT ON TABLE public.document_receipts TO anon;
GRANT SELECT ON TABLE public.document_receipts TO anon;
GRANT UPDATE ON TABLE public.document_receipts TO anon;
GRANT DELETE ON TABLE public.document_receipts TO authenticated;
GRANT SELECT ON TABLE public.document_receipts TO authenticated;
GRANT UPDATE ON TABLE public.document_receipts TO authenticated;
GRANT DELETE ON TABLE public.document_receipts TO service_role;
GRANT INSERT ON TABLE public.document_receipts TO service_role;
GRANT SELECT ON TABLE public.document_receipts TO service_role;
GRANT UPDATE ON TABLE public.document_receipts TO service_role;

REVOKE ALL ON TABLE public.employee_assignments FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_assignments TO anon;
GRANT INSERT ON TABLE public.employee_assignments TO anon;
GRANT SELECT ON TABLE public.employee_assignments TO anon;
GRANT UPDATE ON TABLE public.employee_assignments TO anon;
GRANT DELETE ON TABLE public.employee_assignments TO authenticated;
GRANT INSERT ON TABLE public.employee_assignments TO authenticated;
GRANT SELECT ON TABLE public.employee_assignments TO authenticated;
GRANT UPDATE ON TABLE public.employee_assignments TO authenticated;
GRANT DELETE ON TABLE public.employee_assignments TO service_role;
GRANT INSERT ON TABLE public.employee_assignments TO service_role;
GRANT SELECT ON TABLE public.employee_assignments TO service_role;
GRANT UPDATE ON TABLE public.employee_assignments TO service_role;

REVOKE ALL ON TABLE public.employee_documents FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_documents TO anon;
GRANT INSERT ON TABLE public.employee_documents TO anon;
GRANT SELECT ON TABLE public.employee_documents TO anon;
GRANT UPDATE ON TABLE public.employee_documents TO anon;
GRANT DELETE ON TABLE public.employee_documents TO authenticated;
GRANT INSERT ON TABLE public.employee_documents TO authenticated;
GRANT SELECT ON TABLE public.employee_documents TO authenticated;
GRANT UPDATE ON TABLE public.employee_documents TO authenticated;
GRANT DELETE ON TABLE public.employee_documents TO service_role;
GRANT INSERT ON TABLE public.employee_documents TO service_role;
GRANT SELECT ON TABLE public.employee_documents TO service_role;
GRANT UPDATE ON TABLE public.employee_documents TO service_role;

REVOKE ALL ON TABLE public.employee_leaves FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_leaves TO anon;
GRANT INSERT ON TABLE public.employee_leaves TO anon;
GRANT SELECT ON TABLE public.employee_leaves TO anon;
GRANT UPDATE ON TABLE public.employee_leaves TO anon;
GRANT DELETE ON TABLE public.employee_leaves TO authenticated;
GRANT INSERT ON TABLE public.employee_leaves TO authenticated;
GRANT SELECT ON TABLE public.employee_leaves TO authenticated;
GRANT UPDATE ON TABLE public.employee_leaves TO authenticated;
GRANT DELETE ON TABLE public.employee_leaves TO service_role;
GRANT INSERT ON TABLE public.employee_leaves TO service_role;
GRANT SELECT ON TABLE public.employee_leaves TO service_role;
GRANT UPDATE ON TABLE public.employee_leaves TO service_role;

REVOKE ALL ON TABLE public.employee_portal_credentials FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_portal_credentials TO anon;
GRANT INSERT ON TABLE public.employee_portal_credentials TO anon;
GRANT SELECT ON TABLE public.employee_portal_credentials TO anon;
GRANT UPDATE ON TABLE public.employee_portal_credentials TO anon;
GRANT DELETE ON TABLE public.employee_portal_credentials TO authenticated;
GRANT INSERT ON TABLE public.employee_portal_credentials TO authenticated;
GRANT SELECT ON TABLE public.employee_portal_credentials TO authenticated;
GRANT UPDATE ON TABLE public.employee_portal_credentials TO authenticated;
GRANT DELETE ON TABLE public.employee_portal_credentials TO service_role;
GRANT INSERT ON TABLE public.employee_portal_credentials TO service_role;
GRANT SELECT ON TABLE public.employee_portal_credentials TO service_role;
GRANT UPDATE ON TABLE public.employee_portal_credentials TO service_role;

REVOKE ALL ON TABLE public.employee_portal_sessions FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_portal_sessions TO anon;
GRANT INSERT ON TABLE public.employee_portal_sessions TO anon;
GRANT SELECT ON TABLE public.employee_portal_sessions TO anon;
GRANT UPDATE ON TABLE public.employee_portal_sessions TO anon;
GRANT DELETE ON TABLE public.employee_portal_sessions TO authenticated;
GRANT INSERT ON TABLE public.employee_portal_sessions TO authenticated;
GRANT SELECT ON TABLE public.employee_portal_sessions TO authenticated;
GRANT UPDATE ON TABLE public.employee_portal_sessions TO authenticated;
GRANT DELETE ON TABLE public.employee_portal_sessions TO service_role;
GRANT INSERT ON TABLE public.employee_portal_sessions TO service_role;
GRANT SELECT ON TABLE public.employee_portal_sessions TO service_role;
GRANT UPDATE ON TABLE public.employee_portal_sessions TO service_role;

REVOKE ALL ON TABLE public.employee_schedule_assignments FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_schedule_assignments TO anon;
GRANT INSERT ON TABLE public.employee_schedule_assignments TO anon;
GRANT SELECT ON TABLE public.employee_schedule_assignments TO anon;
GRANT UPDATE ON TABLE public.employee_schedule_assignments TO anon;
GRANT DELETE ON TABLE public.employee_schedule_assignments TO authenticated;
GRANT INSERT ON TABLE public.employee_schedule_assignments TO authenticated;
GRANT SELECT ON TABLE public.employee_schedule_assignments TO authenticated;
GRANT UPDATE ON TABLE public.employee_schedule_assignments TO authenticated;
GRANT DELETE ON TABLE public.employee_schedule_assignments TO service_role;
GRANT INSERT ON TABLE public.employee_schedule_assignments TO service_role;
GRANT SELECT ON TABLE public.employee_schedule_assignments TO service_role;
GRANT UPDATE ON TABLE public.employee_schedule_assignments TO service_role;

REVOKE ALL ON TABLE public.employee_schedule_day_overrides FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employee_schedule_day_overrides TO anon;
GRANT INSERT ON TABLE public.employee_schedule_day_overrides TO anon;
GRANT SELECT ON TABLE public.employee_schedule_day_overrides TO anon;
GRANT UPDATE ON TABLE public.employee_schedule_day_overrides TO anon;
GRANT DELETE ON TABLE public.employee_schedule_day_overrides TO authenticated;
GRANT INSERT ON TABLE public.employee_schedule_day_overrides TO authenticated;
GRANT SELECT ON TABLE public.employee_schedule_day_overrides TO authenticated;
GRANT UPDATE ON TABLE public.employee_schedule_day_overrides TO authenticated;
GRANT DELETE ON TABLE public.employee_schedule_day_overrides TO service_role;
GRANT INSERT ON TABLE public.employee_schedule_day_overrides TO service_role;
GRANT SELECT ON TABLE public.employee_schedule_day_overrides TO service_role;
GRANT UPDATE ON TABLE public.employee_schedule_day_overrides TO service_role;

REVOKE ALL ON TABLE public.employees FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.employees TO anon;
GRANT INSERT ON TABLE public.employees TO anon;
GRANT SELECT ON TABLE public.employees TO anon;
GRANT UPDATE ON TABLE public.employees TO anon;
GRANT DELETE ON TABLE public.employees TO authenticated;
GRANT INSERT ON TABLE public.employees TO authenticated;
GRANT SELECT ON TABLE public.employees TO authenticated;
GRANT UPDATE ON TABLE public.employees TO authenticated;
GRANT DELETE ON TABLE public.employees TO service_role;
GRANT INSERT ON TABLE public.employees TO service_role;
GRANT SELECT ON TABLE public.employees TO service_role;
GRANT UPDATE ON TABLE public.employees TO service_role;

REVOKE ALL ON TABLE public.escalas_mensais FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.escalas_mensais TO anon;
GRANT INSERT ON TABLE public.escalas_mensais TO anon;
GRANT SELECT ON TABLE public.escalas_mensais TO anon;
GRANT UPDATE ON TABLE public.escalas_mensais TO anon;
GRANT DELETE ON TABLE public.escalas_mensais TO authenticated;
GRANT INSERT ON TABLE public.escalas_mensais TO authenticated;
GRANT SELECT ON TABLE public.escalas_mensais TO authenticated;
GRANT UPDATE ON TABLE public.escalas_mensais TO authenticated;
GRANT DELETE ON TABLE public.escalas_mensais TO service_role;
GRANT INSERT ON TABLE public.escalas_mensais TO service_role;
GRANT SELECT ON TABLE public.escalas_mensais TO service_role;
GRANT UPDATE ON TABLE public.escalas_mensais TO service_role;

REVOKE ALL ON TABLE public.export_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.export_logs TO anon;
GRANT INSERT ON TABLE public.export_logs TO anon;
GRANT SELECT ON TABLE public.export_logs TO anon;
GRANT UPDATE ON TABLE public.export_logs TO anon;
GRANT DELETE ON TABLE public.export_logs TO authenticated;
GRANT INSERT ON TABLE public.export_logs TO authenticated;
GRANT SELECT ON TABLE public.export_logs TO authenticated;
GRANT UPDATE ON TABLE public.export_logs TO authenticated;
GRANT DELETE ON TABLE public.export_logs TO service_role;
GRANT INSERT ON TABLE public.export_logs TO service_role;
GRANT SELECT ON TABLE public.export_logs TO service_role;
GRANT UPDATE ON TABLE public.export_logs TO service_role;

REVOKE ALL ON TABLE public.extra_config FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.extra_config TO anon;
GRANT INSERT ON TABLE public.extra_config TO anon;
GRANT SELECT ON TABLE public.extra_config TO anon;
GRANT UPDATE ON TABLE public.extra_config TO anon;
GRANT DELETE ON TABLE public.extra_config TO authenticated;
GRANT INSERT ON TABLE public.extra_config TO authenticated;
GRANT SELECT ON TABLE public.extra_config TO authenticated;
GRANT UPDATE ON TABLE public.extra_config TO authenticated;
GRANT DELETE ON TABLE public.extra_config TO service_role;
GRANT INSERT ON TABLE public.extra_config TO service_role;
GRANT SELECT ON TABLE public.extra_config TO service_role;
GRANT UPDATE ON TABLE public.extra_config TO service_role;

REVOKE ALL ON TABLE public.funcoes FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.funcoes TO anon;
GRANT INSERT ON TABLE public.funcoes TO anon;
GRANT SELECT ON TABLE public.funcoes TO anon;
GRANT UPDATE ON TABLE public.funcoes TO anon;
GRANT DELETE ON TABLE public.funcoes TO authenticated;
GRANT INSERT ON TABLE public.funcoes TO authenticated;
GRANT SELECT ON TABLE public.funcoes TO authenticated;
GRANT UPDATE ON TABLE public.funcoes TO authenticated;
GRANT DELETE ON TABLE public.funcoes TO service_role;
GRANT INSERT ON TABLE public.funcoes TO service_role;
GRANT SELECT ON TABLE public.funcoes TO service_role;
GRANT UPDATE ON TABLE public.funcoes TO service_role;

REVOKE ALL ON TABLE public.holidays FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.holidays TO anon;
GRANT INSERT ON TABLE public.holidays TO anon;
GRANT SELECT ON TABLE public.holidays TO anon;
GRANT UPDATE ON TABLE public.holidays TO anon;
GRANT DELETE ON TABLE public.holidays TO authenticated;
GRANT INSERT ON TABLE public.holidays TO authenticated;
GRANT SELECT ON TABLE public.holidays TO authenticated;
GRANT UPDATE ON TABLE public.holidays TO authenticated;
GRANT DELETE ON TABLE public.holidays TO service_role;
GRANT INSERT ON TABLE public.holidays TO service_role;
GRANT SELECT ON TABLE public.holidays TO service_role;
GRANT UPDATE ON TABLE public.holidays TO service_role;

REVOKE ALL ON TABLE public.justificativas FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.justificativas TO anon;
GRANT INSERT ON TABLE public.justificativas TO anon;
GRANT SELECT ON TABLE public.justificativas TO anon;
GRANT UPDATE ON TABLE public.justificativas TO anon;
GRANT DELETE ON TABLE public.justificativas TO authenticated;
GRANT INSERT ON TABLE public.justificativas TO authenticated;
GRANT SELECT ON TABLE public.justificativas TO authenticated;
GRANT UPDATE ON TABLE public.justificativas TO authenticated;
GRANT DELETE ON TABLE public.justificativas TO service_role;
GRANT INSERT ON TABLE public.justificativas TO service_role;
GRANT SELECT ON TABLE public.justificativas TO service_role;
GRANT UPDATE ON TABLE public.justificativas TO service_role;

REVOKE ALL ON TABLE public.kiosk_devices FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.kiosk_devices TO anon;
GRANT INSERT ON TABLE public.kiosk_devices TO anon;
GRANT SELECT ON TABLE public.kiosk_devices TO anon;
GRANT UPDATE ON TABLE public.kiosk_devices TO anon;
GRANT DELETE ON TABLE public.kiosk_devices TO authenticated;
GRANT INSERT ON TABLE public.kiosk_devices TO authenticated;
GRANT SELECT ON TABLE public.kiosk_devices TO authenticated;
GRANT UPDATE ON TABLE public.kiosk_devices TO authenticated;
GRANT DELETE ON TABLE public.kiosk_devices TO service_role;
GRANT INSERT ON TABLE public.kiosk_devices TO service_role;
GRANT SELECT ON TABLE public.kiosk_devices TO service_role;
GRANT UPDATE ON TABLE public.kiosk_devices TO service_role;

REVOKE ALL ON TABLE public.notification_outbox FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.notification_outbox TO anon;
GRANT INSERT ON TABLE public.notification_outbox TO anon;
GRANT SELECT ON TABLE public.notification_outbox TO anon;
GRANT UPDATE ON TABLE public.notification_outbox TO anon;
GRANT DELETE ON TABLE public.notification_outbox TO authenticated;
GRANT INSERT ON TABLE public.notification_outbox TO authenticated;
GRANT SELECT ON TABLE public.notification_outbox TO authenticated;
GRANT UPDATE ON TABLE public.notification_outbox TO authenticated;
GRANT DELETE ON TABLE public.notification_outbox TO service_role;
GRANT INSERT ON TABLE public.notification_outbox TO service_role;
GRANT SELECT ON TABLE public.notification_outbox TO service_role;
GRANT UPDATE ON TABLE public.notification_outbox TO service_role;

REVOKE ALL ON TABLE public.occurrence_acknowledgments FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.occurrence_acknowledgments TO anon;
GRANT INSERT ON TABLE public.occurrence_acknowledgments TO anon;
GRANT SELECT ON TABLE public.occurrence_acknowledgments TO anon;
GRANT UPDATE ON TABLE public.occurrence_acknowledgments TO anon;
GRANT DELETE ON TABLE public.occurrence_acknowledgments TO authenticated;
GRANT INSERT ON TABLE public.occurrence_acknowledgments TO authenticated;
GRANT SELECT ON TABLE public.occurrence_acknowledgments TO authenticated;
GRANT UPDATE ON TABLE public.occurrence_acknowledgments TO authenticated;
GRANT DELETE ON TABLE public.occurrence_acknowledgments TO service_role;
GRANT INSERT ON TABLE public.occurrence_acknowledgments TO service_role;
GRANT SELECT ON TABLE public.occurrence_acknowledgments TO service_role;
GRANT UPDATE ON TABLE public.occurrence_acknowledgments TO service_role;

REVOKE ALL ON TABLE public.organization_memberships FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.organization_memberships TO anon;
GRANT INSERT ON TABLE public.organization_memberships TO anon;
GRANT SELECT ON TABLE public.organization_memberships TO anon;
GRANT UPDATE ON TABLE public.organization_memberships TO anon;
GRANT DELETE ON TABLE public.organization_memberships TO authenticated;
GRANT INSERT ON TABLE public.organization_memberships TO authenticated;
GRANT SELECT ON TABLE public.organization_memberships TO authenticated;
GRANT UPDATE ON TABLE public.organization_memberships TO authenticated;
GRANT DELETE ON TABLE public.organization_memberships TO service_role;
GRANT INSERT ON TABLE public.organization_memberships TO service_role;
GRANT SELECT ON TABLE public.organization_memberships TO service_role;
GRANT UPDATE ON TABLE public.organization_memberships TO service_role;

REVOKE ALL ON TABLE public.organization_subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.organization_subscriptions TO anon;
GRANT SELECT ON TABLE public.organization_subscriptions TO authenticated;
GRANT DELETE ON TABLE public.organization_subscriptions TO service_role;
GRANT INSERT ON TABLE public.organization_subscriptions TO service_role;
GRANT SELECT ON TABLE public.organization_subscriptions TO service_role;
GRANT UPDATE ON TABLE public.organization_subscriptions TO service_role;

REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.organizations TO anon;
GRANT INSERT ON TABLE public.organizations TO anon;
GRANT SELECT ON TABLE public.organizations TO anon;
GRANT UPDATE ON TABLE public.organizations TO anon;
GRANT DELETE ON TABLE public.organizations TO authenticated;
GRANT INSERT ON TABLE public.organizations TO authenticated;
GRANT SELECT ON TABLE public.organizations TO authenticated;
GRANT UPDATE ON TABLE public.organizations TO authenticated;
GRANT DELETE ON TABLE public.organizations TO service_role;
GRANT INSERT ON TABLE public.organizations TO service_role;
GRANT SELECT ON TABLE public.organizations TO service_role;
GRANT UPDATE ON TABLE public.organizations TO service_role;

REVOKE ALL ON TABLE public.period_closures FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.period_closures TO anon;
GRANT INSERT ON TABLE public.period_closures TO anon;
GRANT SELECT ON TABLE public.period_closures TO anon;
GRANT UPDATE ON TABLE public.period_closures TO anon;
GRANT DELETE ON TABLE public.period_closures TO authenticated;
GRANT INSERT ON TABLE public.period_closures TO authenticated;
GRANT SELECT ON TABLE public.period_closures TO authenticated;
GRANT UPDATE ON TABLE public.period_closures TO authenticated;
GRANT DELETE ON TABLE public.period_closures TO service_role;
GRANT INSERT ON TABLE public.period_closures TO service_role;
GRANT SELECT ON TABLE public.period_closures TO service_role;
GRANT UPDATE ON TABLE public.period_closures TO service_role;

REVOKE ALL ON TABLE public.platform_administrators FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.platform_administrators TO anon;
GRANT INSERT ON TABLE public.platform_administrators TO anon;
GRANT SELECT ON TABLE public.platform_administrators TO anon;
GRANT UPDATE ON TABLE public.platform_administrators TO anon;
GRANT DELETE ON TABLE public.platform_administrators TO authenticated;
GRANT INSERT ON TABLE public.platform_administrators TO authenticated;
GRANT SELECT ON TABLE public.platform_administrators TO authenticated;
GRANT UPDATE ON TABLE public.platform_administrators TO authenticated;
GRANT DELETE ON TABLE public.platform_administrators TO service_role;
GRANT INSERT ON TABLE public.platform_administrators TO service_role;
GRANT SELECT ON TABLE public.platform_administrators TO service_role;
GRANT UPDATE ON TABLE public.platform_administrators TO service_role;

REVOKE ALL ON TABLE public.portal_login_attempts FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.portal_login_attempts TO anon;
GRANT INSERT ON TABLE public.portal_login_attempts TO anon;
GRANT SELECT ON TABLE public.portal_login_attempts TO anon;
GRANT UPDATE ON TABLE public.portal_login_attempts TO anon;
GRANT DELETE ON TABLE public.portal_login_attempts TO authenticated;
GRANT INSERT ON TABLE public.portal_login_attempts TO authenticated;
GRANT SELECT ON TABLE public.portal_login_attempts TO authenticated;
GRANT UPDATE ON TABLE public.portal_login_attempts TO authenticated;
GRANT DELETE ON TABLE public.portal_login_attempts TO service_role;
GRANT INSERT ON TABLE public.portal_login_attempts TO service_role;
GRANT SELECT ON TABLE public.portal_login_attempts TO service_role;
GRANT UPDATE ON TABLE public.portal_login_attempts TO service_role;

REVOKE ALL ON TABLE public.privacy_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.privacy_requests TO anon;
GRANT INSERT ON TABLE public.privacy_requests TO anon;
GRANT SELECT ON TABLE public.privacy_requests TO anon;
GRANT UPDATE ON TABLE public.privacy_requests TO anon;
GRANT DELETE ON TABLE public.privacy_requests TO authenticated;
GRANT INSERT ON TABLE public.privacy_requests TO authenticated;
GRANT SELECT ON TABLE public.privacy_requests TO authenticated;
GRANT UPDATE ON TABLE public.privacy_requests TO authenticated;
GRANT DELETE ON TABLE public.privacy_requests TO service_role;
GRANT INSERT ON TABLE public.privacy_requests TO service_role;
GRANT SELECT ON TABLE public.privacy_requests TO service_role;
GRANT UPDATE ON TABLE public.privacy_requests TO service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.profiles TO anon;
GRANT INSERT ON TABLE public.profiles TO anon;
GRANT SELECT ON TABLE public.profiles TO anon;
GRANT UPDATE ON TABLE public.profiles TO anon;
GRANT DELETE ON TABLE public.profiles TO authenticated;
GRANT INSERT ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE ON TABLE public.profiles TO authenticated;
GRANT DELETE ON TABLE public.profiles TO service_role;
GRANT INSERT ON TABLE public.profiles TO service_role;
GRANT SELECT ON TABLE public.profiles TO service_role;
GRANT UPDATE ON TABLE public.profiles TO service_role;

REVOKE ALL ON TABLE public.projects FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.projects TO anon;
GRANT INSERT ON TABLE public.projects TO anon;
GRANT SELECT ON TABLE public.projects TO anon;
GRANT UPDATE ON TABLE public.projects TO anon;
GRANT DELETE ON TABLE public.projects TO authenticated;
GRANT INSERT ON TABLE public.projects TO authenticated;
GRANT SELECT ON TABLE public.projects TO authenticated;
GRANT UPDATE ON TABLE public.projects TO authenticated;
GRANT DELETE ON TABLE public.projects TO service_role;
GRANT INSERT ON TABLE public.projects TO service_role;
GRANT SELECT ON TABLE public.projects TO service_role;
GRANT UPDATE ON TABLE public.projects TO service_role;

REVOKE ALL ON TABLE public.punch_cancellations FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.punch_cancellations TO anon;
GRANT INSERT ON TABLE public.punch_cancellations TO anon;
GRANT SELECT ON TABLE public.punch_cancellations TO anon;
GRANT UPDATE ON TABLE public.punch_cancellations TO anon;
GRANT DELETE ON TABLE public.punch_cancellations TO authenticated;
GRANT INSERT ON TABLE public.punch_cancellations TO authenticated;
GRANT SELECT ON TABLE public.punch_cancellations TO authenticated;
GRANT UPDATE ON TABLE public.punch_cancellations TO authenticated;
GRANT DELETE ON TABLE public.punch_cancellations TO service_role;
GRANT INSERT ON TABLE public.punch_cancellations TO service_role;
GRANT SELECT ON TABLE public.punch_cancellations TO service_role;
GRANT UPDATE ON TABLE public.punch_cancellations TO service_role;

REVOKE ALL ON TABLE public.punch_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.punch_receipts TO anon;
GRANT INSERT ON TABLE public.punch_receipts TO anon;
GRANT SELECT ON TABLE public.punch_receipts TO anon;
GRANT UPDATE ON TABLE public.punch_receipts TO anon;
GRANT DELETE ON TABLE public.punch_receipts TO authenticated;
GRANT INSERT ON TABLE public.punch_receipts TO authenticated;
GRANT SELECT ON TABLE public.punch_receipts TO authenticated;
GRANT UPDATE ON TABLE public.punch_receipts TO authenticated;
GRANT DELETE ON TABLE public.punch_receipts TO service_role;
GRANT INSERT ON TABLE public.punch_receipts TO service_role;
GRANT SELECT ON TABLE public.punch_receipts TO service_role;
GRANT UPDATE ON TABLE public.punch_receipts TO service_role;

REVOKE ALL ON TABLE public.punches FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.punches TO anon;
GRANT INSERT ON TABLE public.punches TO anon;
GRANT SELECT ON TABLE public.punches TO anon;
GRANT UPDATE ON TABLE public.punches TO anon;
GRANT DELETE ON TABLE public.punches TO authenticated;
GRANT INSERT ON TABLE public.punches TO authenticated;
GRANT SELECT ON TABLE public.punches TO authenticated;
GRANT UPDATE ON TABLE public.punches TO authenticated;
GRANT DELETE ON TABLE public.punches TO service_role;
GRANT INSERT ON TABLE public.punches TO service_role;
GRANT SELECT ON TABLE public.punches TO service_role;
GRANT UPDATE ON TABLE public.punches TO service_role;

REVOKE ALL ON SEQUENCE public.punches_nsr_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON SEQUENCE public.punches_nsr_seq TO anon;
GRANT UPDATE ON SEQUENCE public.punches_nsr_seq TO anon;
GRANT USAGE ON SEQUENCE public.punches_nsr_seq TO anon;
GRANT SELECT ON SEQUENCE public.punches_nsr_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.punches_nsr_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.punches_nsr_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.punches_nsr_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.punches_nsr_seq TO service_role;
GRANT USAGE ON SEQUENCE public.punches_nsr_seq TO service_role;

REVOKE ALL ON TABLE public.schedule_versions FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.schedule_versions TO anon;
GRANT INSERT ON TABLE public.schedule_versions TO anon;
GRANT SELECT ON TABLE public.schedule_versions TO anon;
GRANT UPDATE ON TABLE public.schedule_versions TO anon;
GRANT DELETE ON TABLE public.schedule_versions TO authenticated;
GRANT INSERT ON TABLE public.schedule_versions TO authenticated;
GRANT SELECT ON TABLE public.schedule_versions TO authenticated;
GRANT UPDATE ON TABLE public.schedule_versions TO authenticated;
GRANT DELETE ON TABLE public.schedule_versions TO service_role;
GRANT INSERT ON TABLE public.schedule_versions TO service_role;
GRANT SELECT ON TABLE public.schedule_versions TO service_role;
GRANT UPDATE ON TABLE public.schedule_versions TO service_role;

REVOKE ALL ON TABLE public.schedules FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.schedules TO anon;
GRANT INSERT ON TABLE public.schedules TO anon;
GRANT SELECT ON TABLE public.schedules TO anon;
GRANT UPDATE ON TABLE public.schedules TO anon;
GRANT DELETE ON TABLE public.schedules TO authenticated;
GRANT INSERT ON TABLE public.schedules TO authenticated;
GRANT SELECT ON TABLE public.schedules TO authenticated;
GRANT UPDATE ON TABLE public.schedules TO authenticated;
GRANT DELETE ON TABLE public.schedules TO service_role;
GRANT INSERT ON TABLE public.schedules TO service_role;
GRANT SELECT ON TABLE public.schedules TO service_role;
GRANT UPDATE ON TABLE public.schedules TO service_role;

REVOKE ALL ON TABLE public.timecard_edits FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.timecard_edits TO anon;
GRANT INSERT ON TABLE public.timecard_edits TO anon;
GRANT SELECT ON TABLE public.timecard_edits TO anon;
GRANT UPDATE ON TABLE public.timecard_edits TO anon;
GRANT DELETE ON TABLE public.timecard_edits TO authenticated;
GRANT INSERT ON TABLE public.timecard_edits TO authenticated;
GRANT SELECT ON TABLE public.timecard_edits TO authenticated;
GRANT UPDATE ON TABLE public.timecard_edits TO authenticated;
GRANT DELETE ON TABLE public.timecard_edits TO service_role;
GRANT INSERT ON TABLE public.timecard_edits TO service_role;
GRANT SELECT ON TABLE public.timecard_edits TO service_role;
GRANT UPDATE ON TABLE public.timecard_edits TO service_role;

REVOKE ALL ON TABLE public.user_roles FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.user_roles TO anon;
GRANT INSERT ON TABLE public.user_roles TO anon;
GRANT SELECT ON TABLE public.user_roles TO anon;
GRANT UPDATE ON TABLE public.user_roles TO anon;
GRANT DELETE ON TABLE public.user_roles TO authenticated;
GRANT INSERT ON TABLE public.user_roles TO authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;
GRANT UPDATE ON TABLE public.user_roles TO authenticated;
GRANT DELETE ON TABLE public.user_roles TO service_role;
GRANT INSERT ON TABLE public.user_roles TO service_role;
GRANT SELECT ON TABLE public.user_roles TO service_role;
GRANT UPDATE ON TABLE public.user_roles TO service_role;

REVOKE ALL ON TABLE public.work_sites FROM PUBLIC, anon, authenticated, service_role;
GRANT DELETE ON TABLE public.work_sites TO anon;
GRANT INSERT ON TABLE public.work_sites TO anon;
GRANT SELECT ON TABLE public.work_sites TO anon;
GRANT UPDATE ON TABLE public.work_sites TO anon;
GRANT DELETE ON TABLE public.work_sites TO authenticated;
GRANT INSERT ON TABLE public.work_sites TO authenticated;
GRANT SELECT ON TABLE public.work_sites TO authenticated;
GRANT UPDATE ON TABLE public.work_sites TO authenticated;
GRANT DELETE ON TABLE public.work_sites TO service_role;
GRANT INSERT ON TABLE public.work_sites TO service_role;
GRANT SELECT ON TABLE public.work_sites TO service_role;
GRANT UPDATE ON TABLE public.work_sites TO service_role;

REVOKE ALL ON FUNCTION public.assign_employee_schedule(p_organization_id uuid, p_employee_id uuid, p_schedule_id uuid, p_valid_from date, p_valid_to date, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_employee_schedule(p_organization_id uuid, p_employee_id uuid, p_schedule_id uuid, p_valid_from date, p_valid_to date, p_reason text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_employee_schedule(p_organization_id uuid, p_employee_id uuid, p_schedule_id uuid, p_valid_from date, p_valid_to date, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.assign_punch_integrity_fields() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_punch_integrity_fields() TO anon;
GRANT EXECUTE ON FUNCTION public.assign_punch_integrity_fields() TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_punch_integrity_fields() TO service_role;

REVOKE ALL ON FUNCTION public.block_audit_log_modification() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_audit_log_modification() TO anon;
GRANT EXECUTE ON FUNCTION public.block_audit_log_modification() TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_audit_log_modification() TO service_role;

REVOKE ALL ON FUNCTION public.block_consent_modification() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_consent_modification() TO anon;
GRANT EXECUTE ON FUNCTION public.block_consent_modification() TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_consent_modification() TO service_role;

REVOKE ALL ON FUNCTION public.block_export_log_modification() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_export_log_modification() TO anon;
GRANT EXECUTE ON FUNCTION public.block_export_log_modification() TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_export_log_modification() TO service_role;

REVOKE ALL ON FUNCTION public.block_punch_cancellation_modification() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_punch_cancellation_modification() TO anon;
GRANT EXECUTE ON FUNCTION public.block_punch_cancellation_modification() TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_punch_cancellation_modification() TO service_role;

REVOKE ALL ON FUNCTION public.block_punch_immutable_fields() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_punch_immutable_fields() TO anon;
GRANT EXECUTE ON FUNCTION public.block_punch_immutable_fields() TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_punch_immutable_fields() TO service_role;

REVOKE ALL ON FUNCTION public.block_signature_modification() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_signature_modification() TO anon;
GRANT EXECUTE ON FUNCTION public.block_signature_modification() TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_signature_modification() TO service_role;

REVOKE ALL ON FUNCTION public.can_manage_organization(p_organization_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_organization(p_organization_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_organization(p_organization_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.can_view_user_role(p_user_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_user_role(p_user_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_user_role(p_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.close_period_secure(p_organization_id uuid, p_company_id uuid, p_starts_on date, p_ends_on date, p_snapshot jsonb, p_snapshot_hash text, p_rules_snapshot jsonb, p_actor uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.close_period_secure(p_organization_id uuid, p_company_id uuid, p_starts_on date, p_ends_on date, p_snapshot jsonb, p_snapshot_hash text, p_rules_snapshot jsonb, p_actor uuid) TO service_role;

REVOKE ALL ON FUNCTION public.get_user_role(_user_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_user_role(_user_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_role(_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.guard_closed_attendance_period() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_closed_attendance_period() TO anon;
GRANT EXECUTE ON FUNCTION public.guard_closed_attendance_period() TO authenticated;
GRANT EXECUTE ON FUNCTION public.guard_closed_attendance_period() TO service_role;

REVOKE ALL ON FUNCTION public.guard_employee_biometric_enable() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_employee_biometric_enable() TO anon;
GRANT EXECUTE ON FUNCTION public.guard_employee_biometric_enable() TO authenticated;
GRANT EXECUTE ON FUNCTION public.guard_employee_biometric_enable() TO service_role;

REVOKE ALL ON FUNCTION public.guard_employee_plan_capacity() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_employee_plan_capacity() TO service_role;

REVOKE ALL ON FUNCTION public.guard_independent_time_adjustment() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_independent_time_adjustment() TO service_role;

REVOKE ALL ON FUNCTION public.guard_occurrence_request_author() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guard_occurrence_request_author() TO anon;
GRANT EXECUTE ON FUNCTION public.guard_occurrence_request_author() TO authenticated;
GRANT EXECUTE ON FUNCTION public.guard_occurrence_request_author() TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO anon;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;

REVOKE ALL ON FUNCTION public.has_role(_user_id uuid, _role app_role) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role(_user_id uuid, _role app_role) TO anon;
GRANT EXECUTE ON FUNCTION public.has_role(_user_id uuid, _role app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(_user_id uuid, _role app_role) TO service_role;

REVOKE ALL ON FUNCTION public.initialize_organization(p_organization_name text, p_document_type text, p_document text, p_responsible_name text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.initialize_organization(p_organization_name text, p_document_type text, p_document text, p_responsible_name text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.initialize_organization(p_organization_name text, p_document_type text, p_document text, p_responsible_name text) TO service_role;

REVOKE ALL ON FUNCTION public.is_active_auth_session(p_session_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_auth_session(p_session_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.is_organization_member(p_organization_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_organization_member(p_organization_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_organization_member(p_organization_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.is_own_employee_record(p_employee_id uuid, p_organization_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_own_employee_record(p_employee_id uuid, p_organization_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_own_employee_record(p_employee_id uuid, p_organization_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.is_platform_administrator() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_platform_administrator() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_administrator() TO service_role;

REVOKE ALL ON FUNCTION public.log_punch_cancellation() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_punch_cancellation() TO anon;
GRANT EXECUTE ON FUNCTION public.log_punch_cancellation() TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_punch_cancellation() TO service_role;

REVOKE ALL ON FUNCTION public.mirror_employee_leave_occurrence() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mirror_employee_leave_occurrence() TO anon;
GRANT EXECUTE ON FUNCTION public.mirror_employee_leave_occurrence() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mirror_employee_leave_occurrence() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_assignment_overlap() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prevent_assignment_overlap() TO anon;
GRANT EXECUTE ON FUNCTION public.prevent_assignment_overlap() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_assignment_overlap() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_employee_schedule_overlap() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prevent_employee_schedule_overlap() TO anon;
GRANT EXECUTE ON FUNCTION public.prevent_employee_schedule_overlap() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_employee_schedule_overlap() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_evidence_mutation() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prevent_evidence_mutation() TO anon;
GRANT EXECUTE ON FUNCTION public.prevent_evidence_mutation() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_evidence_mutation() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_historical_delete() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prevent_historical_delete() TO anon;
GRANT EXECUTE ON FUNCTION public.prevent_historical_delete() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_historical_delete() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_self_occurrence_approval() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prevent_self_occurrence_approval() TO anon;
GRANT EXECUTE ON FUNCTION public.prevent_self_occurrence_approval() TO authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_self_occurrence_approval() TO service_role;

REVOKE ALL ON FUNCTION public.protect_employee_schedule_closed_period() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.protect_employee_schedule_closed_period() TO anon;
GRANT EXECUTE ON FUNCTION public.protect_employee_schedule_closed_period() TO authenticated;
GRANT EXECUTE ON FUNCTION public.protect_employee_schedule_closed_period() TO service_role;

REVOKE ALL ON FUNCTION public.record_audit_event(p_organization_id uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_audit_event(p_organization_id uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_audit_event(p_organization_id uuid, p_action text, p_entity_type text, p_entity_id text, p_details jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.record_punch_secure(p_organization_id uuid, p_employee_id uuid, p_timestamp timestamp with time zone, p_type text, p_source text, p_device_id text, p_lat double precision, p_lng double precision, p_idempotency_key text, p_biometric_proof jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_punch_secure(p_organization_id uuid, p_employee_id uuid, p_timestamp timestamp with time zone, p_type text, p_source text, p_device_id text, p_lat double precision, p_lng double precision, p_idempotency_key text, p_biometric_proof jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.record_verified_punch(p_organization_id uuid, p_employee_id uuid, p_timestamp timestamp with time zone, p_type text, p_source text, p_device_id text, p_lat double precision, p_lng double precision, p_idempotency_key text, p_biometric_session_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_verified_punch(p_organization_id uuid, p_employee_id uuid, p_timestamp timestamp with time zone, p_type text, p_source text, p_device_id text, p_lat double precision, p_lng double precision, p_idempotency_key text, p_biometric_session_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.reopen_period_secure(p_organization_id uuid, p_closure_id uuid, p_reason text, p_actor uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reopen_period_secure(p_organization_id uuid, p_closure_id uuid, p_reason text, p_actor uuid) TO service_role;

REVOKE ALL ON FUNCTION public.safe_uuid(value text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.safe_uuid(value text) TO anon;
GRANT EXECUTE ON FUNCTION public.safe_uuid(value text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.safe_uuid(value text) TO service_role;

REVOKE ALL ON FUNCTION public.set_organization_from_company() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_organization_from_company() TO anon;
GRANT EXECUTE ON FUNCTION public.set_organization_from_company() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_organization_from_company() TO service_role;

REVOKE ALL ON FUNCTION public.set_organization_from_company_config() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_organization_from_company_config() TO anon;
GRANT EXECUTE ON FUNCTION public.set_organization_from_company_config() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_organization_from_company_config() TO service_role;

REVOKE ALL ON FUNCTION public.set_organization_from_employee() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_organization_from_employee() TO anon;
GRANT EXECUTE ON FUNCTION public.set_organization_from_employee() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_organization_from_employee() TO service_role;

REVOKE ALL ON FUNCTION public.set_organization_from_employee_funcionario() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_organization_from_employee_funcionario() TO anon;
GRANT EXECUTE ON FUNCTION public.set_organization_from_employee_funcionario() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_organization_from_employee_funcionario() TO service_role;

REVOKE ALL ON FUNCTION public.shares_organization_with(p_user_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.shares_organization_with(p_user_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_organization_with(p_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_updated_at_column() TO anon;
GRANT EXECUTE ON FUNCTION public.update_updated_at_column() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_updated_at_column() TO service_role;

REVOKE ALL ON FUNCTION public.version_schedule_rules() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.version_schedule_rules() TO anon;
GRANT EXECUTE ON FUNCTION public.version_schedule_rules() TO authenticated;
GRANT EXECUTE ON FUNCTION public.version_schedule_rules() TO service_role;
