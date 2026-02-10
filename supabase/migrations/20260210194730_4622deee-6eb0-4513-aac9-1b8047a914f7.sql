
-- ============================================================
-- PontoWeb Pro - Migração Completa do Banco de Dados
-- 14 tabelas com índices, RLS e políticas
-- ============================================================

-- 1. COMPANIES
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo_documento text NOT NULL CHECK (tipo_documento IN ('CNPJ', 'CPF')),
  cnpj text NOT NULL,
  inscricao text NOT NULL DEFAULT '',
  endereco text NOT NULL DEFAULT '',
  bairro text NOT NULL DEFAULT '',
  cidade text NOT NULL DEFAULT '',
  cep text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT '',
  pais text NOT NULL DEFAULT 'Brasil',
  telefone text,
  fax text,
  cei text,
  numero_folha text,
  responsavel_nome text NOT NULL,
  responsavel_cargo text NOT NULL,
  responsavel_email text,
  logotipo_base64 text,
  rep_c boolean NOT NULL DEFAULT false,
  rep_a boolean NOT NULL DEFAULT false,
  rep_p boolean NOT NULL DEFAULT false,
  rep_config jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to companies" ON public.companies FOR ALL USING (true) WITH CHECK (true);

-- 2. DEPARTMENTS
CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo integer NOT NULL,
  descricao text NOT NULL,
  n_folha text DEFAULT '',
  empresa_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to departments" ON public.departments FOR ALL USING (true) WITH CHECK (true);

-- 3. FUNCOES
CREATE TABLE public.funcoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo integer NOT NULL,
  descricao text NOT NULL,
  cbo text DEFAULT '',
  empresa_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.funcoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to funcoes" ON public.funcoes FOR ALL USING (true) WITH CHECK (true);

-- 4. SCHEDULES
CREATE TABLE public.schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL,
  descricao text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('SEMANAL', 'CICLICO', 'MENSAL')),
  empresa_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  desativado boolean NOT NULL DEFAULT false,
  config jsonb NOT NULL,
  horas_extras_config jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to schedules" ON public.schedules FOR ALL USING (true) WITH CHECK (true);

-- 5. EMPLOYEES
CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  cpf text NOT NULL UNIQUE,
  numero_folha text,
  pis_pasep text,
  numero_identificador text,
  foto_base64 text,
  empresa_id uuid NOT NULL REFERENCES public.companies(id),
  horario_id uuid NOT NULL REFERENCES public.schedules(id),
  funcao text,
  departamento text,
  estrutura text,
  data_admissao date,
  data_demissao date,
  motivo_demissao text,
  ctps text,
  observacoes text,
  matricula text NOT NULL UNIQUE,
  facial_enabled boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to employees" ON public.employees FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_employees_empresa ON public.employees(empresa_id);
CREATE INDEX idx_employees_horario ON public.employees(horario_id);
CREATE INDEX idx_employees_ativo ON public.employees(ativo);

-- 6. PUNCHES
CREATE TABLE public.punches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  "timestamp" timestamptz NOT NULL,
  type text NOT NULL CHECK (type IN ('ENTRADA', 'SAIDA', 'INICIO_INTERVALO', 'FIM_INTERVALO')),
  lat double precision,
  lng double precision,
  hash text NOT NULL,
  foto_base64 text,
  synced boolean NOT NULL DEFAULT true,
  device_id text,
  locked boolean NOT NULL DEFAULT false,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.punches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to punches" ON public.punches FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_punches_employee_timestamp ON public.punches(employee_id, "timestamp");
CREATE INDEX idx_punches_locked ON public.punches(locked) WHERE locked = false;

-- 7. HOLIDAYS
CREATE TABLE public.holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data date NOT NULL,
  descricao text NOT NULL,
  empresa_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to holidays" ON public.holidays FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_holidays_data ON public.holidays(data);

-- 8. ESCALAS_MENSAIS
CREATE TABLE public.escalas_mensais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  horario_id uuid NOT NULL REFERENCES public.schedules(id),
  ano integer NOT NULL,
  mes integer NOT NULL CHECK (mes >= 1 AND mes <= 12),
  dias jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(employee_id, horario_id, ano, mes)
);

ALTER TABLE public.escalas_mensais ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to escalas_mensais" ON public.escalas_mensais FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_escalas_employee_mes ON public.escalas_mensais(employee_id, ano, mes);

-- 9. JUSTIFICATIVAS
CREATE TABLE public.justificativas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcionario_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  funcionario text NOT NULL,
  motivo text NOT NULL,
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  status text NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'APROVADO', 'REJEITADO')),
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.justificativas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to justificativas" ON public.justificativas FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_justificativas_func ON public.justificativas(funcionario_id, data_inicio);

-- 10. ABONOS
CREATE TABLE public.abonos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funcionario_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  funcionario text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('ABONO', 'COMPENSACAO')),
  data date NOT NULL,
  horas text NOT NULL,
  motivo text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.abonos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to abonos" ON public.abonos FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_abonos_func ON public.abonos(funcionario_id, data);

-- 11. TIMECARD_EDITS
CREATE TABLE public.timecard_edits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  manual_edits jsonb NOT NULL DEFAULT '[]'::jsonb,
  flag_overrides jsonb NOT NULL DEFAULT '[]'::jsonb,
  justificativas jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(employee_id, year, month)
);

ALTER TABLE public.timecard_edits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to timecard_edits" ON public.timecard_edits FOR ALL USING (true) WITH CHECK (true);

-- 12. ASSINATURAS
CREATE TABLE public.assinaturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  ano integer NOT NULL,
  mes integer NOT NULL CHECK (mes >= 1 AND mes <= 12),
  hash text NOT NULL,
  assinatura_base64 text,
  ip text,
  "timestamp" timestamptz NOT NULL DEFAULT now(),
  UNIQUE(employee_id, ano, mes)
);

ALTER TABLE public.assinaturas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to assinaturas" ON public.assinaturas FOR ALL USING (true) WITH CHECK (true);

-- 13. AUDIT_LOGS
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  user_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  "timestamp" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to audit_logs" ON public.audit_logs FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX idx_audit_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_timestamp ON public.audit_logs("timestamp" DESC);

-- 14. EXTRA_CONFIG
CREATE TABLE public.extra_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  config jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(empresa_id)
);

ALTER TABLE public.extra_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to extra_config" ON public.extra_config FOR ALL USING (true) WITH CHECK (true);

-- TRIGGER: updated_at automático
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_escalas_mensais_updated_at BEFORE UPDATE ON public.escalas_mensais FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_timecard_edits_updated_at BEFORE UPDATE ON public.timecard_edits FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_extra_config_updated_at BEFORE UPDATE ON public.extra_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
