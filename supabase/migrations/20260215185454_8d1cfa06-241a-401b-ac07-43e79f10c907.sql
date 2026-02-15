
-- ============================================================
-- 1. Replace permissive RLS policies with auth-required ones
-- ============================================================

-- employees
DROP POLICY IF EXISTS "Allow all access to employees" ON employees;
CREATE POLICY "Auth users can read employees" ON employees FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert employees" ON employees FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update employees" ON employees FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete employees" ON employees FOR DELETE USING (auth.uid() IS NOT NULL);

-- punches
DROP POLICY IF EXISTS "Allow all access to punches" ON punches;
CREATE POLICY "Auth users can read punches" ON punches FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert punches" ON punches FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update punches" ON punches FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete punches" ON punches FOR DELETE USING (auth.uid() IS NOT NULL);

-- companies
DROP POLICY IF EXISTS "Allow all access to companies" ON companies;
CREATE POLICY "Auth users can read companies" ON companies FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert companies" ON companies FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update companies" ON companies FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete companies" ON companies FOR DELETE USING (auth.uid() IS NOT NULL);

-- schedules
DROP POLICY IF EXISTS "Allow all access to schedules" ON schedules;
CREATE POLICY "Auth users can read schedules" ON schedules FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert schedules" ON schedules FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update schedules" ON schedules FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete schedules" ON schedules FOR DELETE USING (auth.uid() IS NOT NULL);

-- departments
DROP POLICY IF EXISTS "Allow all access to departments" ON departments;
CREATE POLICY "Auth users can read departments" ON departments FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert departments" ON departments FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update departments" ON departments FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete departments" ON departments FOR DELETE USING (auth.uid() IS NOT NULL);

-- funcoes
DROP POLICY IF EXISTS "Allow all access to funcoes" ON funcoes;
CREATE POLICY "Auth users can read funcoes" ON funcoes FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert funcoes" ON funcoes FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update funcoes" ON funcoes FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete funcoes" ON funcoes FOR DELETE USING (auth.uid() IS NOT NULL);

-- holidays
DROP POLICY IF EXISTS "Allow all access to holidays" ON holidays;
CREATE POLICY "Auth users can read holidays" ON holidays FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert holidays" ON holidays FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update holidays" ON holidays FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete holidays" ON holidays FOR DELETE USING (auth.uid() IS NOT NULL);

-- escalas_mensais
DROP POLICY IF EXISTS "Allow all access to escalas_mensais" ON escalas_mensais;
CREATE POLICY "Auth users can read escalas_mensais" ON escalas_mensais FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert escalas_mensais" ON escalas_mensais FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update escalas_mensais" ON escalas_mensais FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete escalas_mensais" ON escalas_mensais FOR DELETE USING (auth.uid() IS NOT NULL);

-- extra_config
DROP POLICY IF EXISTS "Allow all access to extra_config" ON extra_config;
CREATE POLICY "Auth users can read extra_config" ON extra_config FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert extra_config" ON extra_config FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update extra_config" ON extra_config FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete extra_config" ON extra_config FOR DELETE USING (auth.uid() IS NOT NULL);

-- abonos
DROP POLICY IF EXISTS "Allow all access to abonos" ON abonos;
CREATE POLICY "Auth users can read abonos" ON abonos FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert abonos" ON abonos FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update abonos" ON abonos FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete abonos" ON abonos FOR DELETE USING (auth.uid() IS NOT NULL);

-- justificativas
DROP POLICY IF EXISTS "Allow all access to justificativas" ON justificativas;
CREATE POLICY "Auth users can read justificativas" ON justificativas FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert justificativas" ON justificativas FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update justificativas" ON justificativas FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete justificativas" ON justificativas FOR DELETE USING (auth.uid() IS NOT NULL);

-- assinaturas
DROP POLICY IF EXISTS "Allow all access to assinaturas" ON assinaturas;
CREATE POLICY "Auth users can read assinaturas" ON assinaturas FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert assinaturas" ON assinaturas FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update assinaturas" ON assinaturas FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete assinaturas" ON assinaturas FOR DELETE USING (auth.uid() IS NOT NULL);

-- audit_logs (admin only for write, auth for read)
DROP POLICY IF EXISTS "Allow all access to audit_logs" ON audit_logs;
CREATE POLICY "Auth users can read audit_logs" ON audit_logs FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert audit_logs" ON audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Admins can update audit_logs" ON audit_logs FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete audit_logs" ON audit_logs FOR DELETE USING (public.has_role(auth.uid(), 'admin'));

-- timecard_edits
DROP POLICY IF EXISTS "Allow all access to timecard_edits" ON timecard_edits;
CREATE POLICY "Auth users can read timecard_edits" ON timecard_edits FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert timecard_edits" ON timecard_edits FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update timecard_edits" ON timecard_edits FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete timecard_edits" ON timecard_edits FOR DELETE USING (auth.uid() IS NOT NULL);

-- ============================================================
-- 2. Add performance indices
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_punches_employee_timestamp ON punches(employee_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_employees_matricula ON employees(matricula);
CREATE INDEX IF NOT EXISTS idx_employees_empresa ON employees(empresa_id);
CREATE INDEX IF NOT EXISTS idx_escalas_employee_period ON escalas_mensais(employee_id, ano, mes);
CREATE INDEX IF NOT EXISTS idx_employees_cpf ON employees(cpf);
CREATE INDEX IF NOT EXISTS idx_employees_ativo ON employees(ativo);

-- ============================================================
-- 3. Add UNIQUE constraint on punches.hash
-- ============================================================

ALTER TABLE punches ADD CONSTRAINT uniq_punch_hash UNIQUE (hash);
