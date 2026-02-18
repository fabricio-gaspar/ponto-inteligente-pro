
-- ============================================================
-- ADEQUAÇÃO PORTARIA 671/2021 — BLOCO 1: IMUTABILIDADE ABSOLUTA
-- ============================================================

-- 1. Adicionar campos de soft-delete na tabela punches
ALTER TABLE public.punches
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ATIVO',
  ADD COLUMN IF NOT EXISTS cancelado_por uuid,
  ADD COLUMN IF NOT EXISTS cancelado_em timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text,
  ADD COLUMN IF NOT EXISTS hash_anterior text;

-- Constraint de valores válidos para status
ALTER TABLE public.punches
  DROP CONSTRAINT IF EXISTS punches_status_check;
ALTER TABLE public.punches
  ADD CONSTRAINT punches_status_check CHECK (status IN ('ATIVO', 'CANCELADO'));

-- 2. Trigger que bloqueia UPDATE nos campos imutáveis da batida
CREATE OR REPLACE FUNCTION public.block_punch_immutable_fields()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.timestamp IS DISTINCT FROM NEW.timestamp
  OR OLD.employee_id IS DISTINCT FROM NEW.employee_id
  OR OLD.type IS DISTINCT FROM NEW.type
  OR OLD.nsr IS DISTINCT FROM NEW.nsr
  OR OLD.hash IS DISTINCT FROM NEW.hash THEN
    RAISE EXCEPTION 'Campos imutáveis de batida não podem ser alterados (Portaria 671/2021)';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS enforce_punch_immutability ON public.punches;
CREATE TRIGGER enforce_punch_immutability
  BEFORE UPDATE ON public.punches
  FOR EACH ROW EXECUTE FUNCTION public.block_punch_immutable_fields();

-- 3. Remover a policy de DELETE das punches e criar policy restritiva
DROP POLICY IF EXISTS "Auth users can delete punches" ON public.punches;

CREATE POLICY "Punches delete bloqueado — Portaria 671"
  ON public.punches
  FOR DELETE
  TO authenticated
  USING (false);

-- 4. Trigger que torna audit_logs imutável
CREATE OR REPLACE FUNCTION public.block_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Registros de auditoria são imutáveis (Portaria 671/2021)';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS enforce_audit_immutability ON public.audit_logs;
CREATE TRIGGER enforce_audit_immutability
  BEFORE DELETE OR UPDATE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.block_audit_log_modification();

-- Remover policies permissivas de DELETE/UPDATE do audit_logs
DROP POLICY IF EXISTS "Admins can delete audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Admins can update audit_logs" ON public.audit_logs;

-- 5. Tabela biometric_consents (LGPD — Art. 11, Lei 13.709/2018)
CREATE TABLE IF NOT EXISTS public.biometric_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  versao_termo text NOT NULL DEFAULT '1.0',
  data_aceite timestamptz NOT NULL DEFAULT now(),
  ip text,
  hash_termo text NOT NULL,
  admin_id uuid,
  admin_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.biometric_consents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth users can read biometric_consents"
  ON public.biometric_consents FOR SELECT
  TO authenticated USING (auth.uid() IS NOT NULL);

CREATE POLICY "Auth users can insert biometric_consents"
  ON public.biometric_consents FOR INSERT
  TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- biometric_consents é imutável após registro
CREATE OR REPLACE FUNCTION public.block_consent_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Consentimentos biométricos são imutáveis (LGPD Art. 11)';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS enforce_consent_immutability ON public.biometric_consents;
CREATE TRIGGER enforce_consent_immutability
  BEFORE DELETE OR UPDATE ON public.biometric_consents
  FOR EACH ROW EXECUTE FUNCTION public.block_consent_modification();

-- 6. Tabela export_logs (rastreabilidade fiscal)
CREATE TABLE IF NOT EXISTS public.export_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL,
  empresa_id uuid REFERENCES public.companies(id),
  periodo_inicio date,
  periodo_fim date,
  usuario_id uuid,
  usuario_email text,
  hash_arquivo text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.export_logs ADD CONSTRAINT export_logs_tipo_check
  CHECK (tipo IN ('AFDT', 'ACJEF', 'ESPELHO_CSV'));

ALTER TABLE public.export_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth users can read export_logs"
  ON public.export_logs FOR SELECT
  TO authenticated USING (auth.uid() IS NOT NULL);

CREATE POLICY "Auth users can insert export_logs"
  ON public.export_logs FOR INSERT
  TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- export_logs é append-only (imutável)
CREATE OR REPLACE FUNCTION public.block_export_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Logs de exportação fiscal são imutáveis (Portaria 671/2021)';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS enforce_export_log_immutability ON public.export_logs;
CREATE TRIGGER enforce_export_log_immutability
  BEFORE DELETE OR UPDATE ON public.export_logs
  FOR EACH ROW EXECUTE FUNCTION public.block_export_log_modification();

-- Índice para consultas por funcionário na tabela biometric_consents
CREATE INDEX IF NOT EXISTS idx_biometric_consents_employee_id ON public.biometric_consents(employee_id);
CREATE INDEX IF NOT EXISTS idx_export_logs_empresa_id ON public.export_logs(empresa_id);
CREATE INDEX IF NOT EXISTS idx_export_logs_created_at ON public.export_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_punches_status ON public.punches(status);
