-- Schema-only source; no customer rows, credentials or secrets.
-- Target: clean PostgreSQL 17 database. See README.md.

CREATE TYPE public.app_role AS ENUM ('admin', 'gestor', 'operador');
CREATE TYPE public.organization_role AS ENUM ('owner', 'admin', 'manager', 'operator', 'auditor');

CREATE SEQUENCE public.punches_nsr_seq;

CREATE TABLE public.abonos (id uuid DEFAULT gen_random_uuid() NOT NULL,
  funcionario_id uuid NOT NULL,
  funcionario text NOT NULL,
  tipo text NOT NULL,
  data date NOT NULL,
  horas text NOT NULL,
  motivo text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.assinaturas (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  ano integer NOT NULL,
  mes integer NOT NULL,
  hash text NOT NULL,
  assinatura_base64 text,
  ip text,
  "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL,
  period_closure_id uuid,
  signed_payload jsonb,
  auth_method text);

CREATE TABLE public.attendance_occurrences (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  occurrence_type text NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  minutes_credit integer DEFAULT 0 NOT NULL,
  reason text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
  requested_by uuid,
  decided_by uuid,
  decided_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.audit_logs (id uuid DEFAULT gen_random_uuid() NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  user_id uuid,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid);

CREATE TABLE public.biometric_consents (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  versao_termo text DEFAULT '1.0'::text NOT NULL,
  data_aceite timestamp with time zone DEFAULT now() NOT NULL,
  ip text,
  hash_termo text NOT NULL,
  admin_id uuid,
  admin_email text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.biometric_sessions (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  device_id uuid,
  provider text NOT NULL,
  provider_session_id text NOT NULL,
  purpose text DEFAULT 'punch'::text NOT NULL,
  status text DEFAULT 'created'::text NOT NULL,
  confidence numeric(6,5),
  liveness_score numeric(6,5),
  proof_hash text,
  expires_at timestamp with time zone NOT NULL,
  verified_at timestamp with time zone,
  consumed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.biometric_templates (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  provider text NOT NULL,
  provider_subject_id text NOT NULL,
  template_version text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  consent_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  revoked_at timestamp with time zone);

CREATE TABLE public.companies (id uuid DEFAULT gen_random_uuid() NOT NULL,
  nome text NOT NULL,
  tipo_documento text NOT NULL,
  cnpj text NOT NULL,
  inscricao text DEFAULT ''::text NOT NULL,
  endereco text DEFAULT ''::text NOT NULL,
  bairro text DEFAULT ''::text NOT NULL,
  cidade text DEFAULT ''::text NOT NULL,
  cep text DEFAULT ''::text NOT NULL,
  estado text DEFAULT ''::text NOT NULL,
  pais text DEFAULT 'Brasil'::text NOT NULL,
  telefone text,
  fax text,
  email_contato text,
  cei text,
  numero_folha text,
  responsavel_nome text NOT NULL,
  responsavel_cargo text NOT NULL,
  responsavel_email text,
  logotipo_base64 text,
  rep_c boolean DEFAULT false NOT NULL,
  rep_a boolean DEFAULT false NOT NULL,
  rep_p boolean DEFAULT false NOT NULL,
  rep_config jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL,
  ativo boolean DEFAULT true NOT NULL);

CREATE TABLE public.company_punch_sequences (company_id uuid NOT NULL,
  last_nsr integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.cost_centers (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  company_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.customers (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  document text,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.departments (id uuid DEFAULT gen_random_uuid() NOT NULL,
  codigo integer NOT NULL,
  descricao text NOT NULL,
  n_folha text DEFAULT ''::text,
  empresa_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.document_receipts (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  document_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  acknowledged_at timestamp with time zone DEFAULT now() NOT NULL,
  ip text,
  user_agent text);

CREATE TABLE public.employee_assignments (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  cost_center_id uuid,
  project_id uuid,
  work_site_id uuid,
  valid_from date NOT NULL,
  valid_to date,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.employee_documents (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  tipo text NOT NULL,
  titulo text NOT NULL,
  descricao text,
  referencia text,
  file_url text,
  file_name text,
  recebimento_confirmado boolean DEFAULT false NOT NULL,
  recebimento_data timestamp with time zone,
  recebimento_ip text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.employee_leaves (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  tipo text NOT NULL,
  data_inicio date NOT NULL,
  data_fim date,
  motivo text,
  cid text,
  documento_numero text,
  medico_nome text,
  crm text,
  observacoes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.employee_portal_credentials (employee_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  password_hash text NOT NULL,
  password_updated_at timestamp with time zone DEFAULT now() NOT NULL,
  password_updated_by uuid,
  must_change_password boolean DEFAULT true NOT NULL,
  failed_attempts smallint DEFAULT 0 NOT NULL,
  locked_until timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.employee_portal_sessions (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  token_hash text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  revoked_at timestamp with time zone,
  user_agent text,
  ip text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  last_seen_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.employee_schedule_assignments (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  reason text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  cancelled_at timestamp with time zone,
  cancellation_reason text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.employee_schedule_day_overrides (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  work_date date NOT NULL,
  schedule_id uuid,
  is_day_off boolean DEFAULT false NOT NULL,
  reason text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  cancelled_at timestamp with time zone,
  cancellation_reason text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.employees (id uuid DEFAULT gen_random_uuid() NOT NULL,
  nome text NOT NULL,
  cpf text NOT NULL,
  numero_folha text,
  pis_pasep text,
  numero_identificador text,
  foto_base64 text,
  empresa_id uuid NOT NULL,
  horario_id uuid NOT NULL,
  funcao text,
  departamento text,
  estrutura text,
  data_admissao date,
  data_demissao date,
  motivo_demissao text,
  ctps text,
  observacoes text,
  matricula text NOT NULL,
  facial_enabled boolean DEFAULT false NOT NULL,
  ativo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  endereco text,
  bairro text,
  cidade text,
  estado text,
  cep text,
  telefone text,
  celular text,
  email text,
  data_nascimento date,
  sexo text,
  estado_civil text,
  escolaridade text,
  nacionalidade text,
  naturalidade text,
  nome_mae text,
  nome_pai text,
  rg text,
  rg_orgao text,
  titulo_eleitor text,
  reservista text,
  banco text,
  agencia text,
  conta text,
  pix text,
  portal_nivel text DEFAULT 'leitura'::text NOT NULL,
  portal_senha text,
  cor_cabelo text,
  usa_oculos boolean DEFAULT false,
  organization_id uuid NOT NULL);

CREATE TABLE public.escalas_mensais (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  horario_id uuid NOT NULL,
  ano integer NOT NULL,
  mes integer NOT NULL,
  dias jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.export_logs (id uuid DEFAULT gen_random_uuid() NOT NULL,
  tipo text NOT NULL,
  empresa_id uuid,
  periodo_inicio date,
  periodo_fim date,
  usuario_id uuid,
  usuario_email text,
  hash_arquivo text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid);

CREATE TABLE public.extra_config (id uuid DEFAULT gen_random_uuid() NOT NULL,
  empresa_id uuid,
  config jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.funcoes (id uuid DEFAULT gen_random_uuid() NOT NULL,
  codigo integer NOT NULL,
  descricao text NOT NULL,
  cbo text DEFAULT ''::text,
  empresa_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.holidays (id uuid DEFAULT gen_random_uuid() NOT NULL,
  data date NOT NULL,
  descricao text NOT NULL,
  empresa_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.justificativas (id uuid DEFAULT gen_random_uuid() NOT NULL,
  funcionario_id uuid NOT NULL,
  funcionario text NOT NULL,
  motivo text NOT NULL,
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  status text DEFAULT 'PENDENTE'::text NOT NULL,
  observacao text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.kiosk_devices (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  company_id uuid,
  name text NOT NULL,
  public_id uuid DEFAULT gen_random_uuid() NOT NULL,
  secret_hash text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  allowed_origins text[] DEFAULT '{}'::text[] NOT NULL,
  last_seen_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.notification_outbox (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  channel text NOT NULL,
  recipient text NOT NULL,
  template text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
  last_error text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  sent_at timestamp with time zone);

CREATE TABLE public.occurrence_acknowledgments (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  acknowledged_at timestamp with time zone DEFAULT now() NOT NULL,
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  ip text);

CREATE TABLE public.organization_memberships (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role organization_role DEFAULT 'operator'::organization_role NOT NULL,
  ativo boolean DEFAULT true NOT NULL,
  invited_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.organization_subscriptions (organization_id uuid NOT NULL,
  plan text DEFAULT 'trial'::text NOT NULL,
  status text DEFAULT 'trialing'::text NOT NULL,
  employee_limit integer DEFAULT 50 NOT NULL,
  features jsonb DEFAULT '{}'::jsonb NOT NULL,
  trial_ends_at timestamp with time zone,
  current_period_ends_at timestamp with time zone,
  billing_customer_id text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.organizations (id uuid DEFAULT gen_random_uuid() NOT NULL,
  nome text NOT NULL,
  slug text NOT NULL,
  status text DEFAULT 'ATIVA'::text NOT NULL,
  timezone text DEFAULT 'America/Sao_Paulo'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.period_closures (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  company_id uuid,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text DEFAULT 'closed'::text NOT NULL,
  snapshot jsonb NOT NULL,
  snapshot_hash text NOT NULL,
  rules_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
  closed_by uuid NOT NULL,
  closed_at timestamp with time zone DEFAULT now() NOT NULL,
  reopened_by uuid,
  reopened_at timestamp with time zone,
  reopen_reason text);

CREATE TABLE public.platform_administrators (user_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.portal_login_attempts (id uuid DEFAULT gen_random_uuid() NOT NULL,
  identifier_hash text NOT NULL,
  source_ip text,
  attempted_at timestamp with time zone DEFAULT now() NOT NULL,
  succeeded boolean DEFAULT false NOT NULL);

CREATE TABLE public.privacy_requests (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  employee_id uuid,
  request_type text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  due_at timestamp with time zone,
  completed_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.profiles (id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  nome text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  avatar_url text,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.projects (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  company_id uuid,
  customer_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  starts_on date,
  ends_on date,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.punch_cancellations (id uuid DEFAULT gen_random_uuid() NOT NULL,
  punch_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  cancelled_by uuid NOT NULL,
  reason text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.punch_receipts (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  punch_id uuid NOT NULL,
  receipt_number text NOT NULL,
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  server_signature text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.punches (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  "timestamp" timestamp with time zone NOT NULL,
  type text NOT NULL,
  lat double precision,
  lng double precision,
  hash text NOT NULL,
  foto_base64 text,
  synced boolean DEFAULT true NOT NULL,
  device_id text,
  locked boolean DEFAULT false NOT NULL,
  locked_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  nsr integer DEFAULT nextval('punches_nsr_seq'::regclass) NOT NULL,
  status text DEFAULT 'ATIVO'::text NOT NULL,
  cancelado_por uuid,
  cancelado_em timestamp with time zone,
  motivo_cancelamento text,
  hash_anterior text,
  organization_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  source text DEFAULT 'KIOSK'::text NOT NULL,
  idempotency_key text,
  integrity_version smallint DEFAULT 2 NOT NULL,
  outside_operation_window boolean DEFAULT false NOT NULL,
  biometric_proof jsonb);

CREATE TABLE public.schedule_versions (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  timezone text DEFAULT 'America/Sao_Paulo'::text NOT NULL,
  workday_cutoff time without time zone DEFAULT '06:00:00'::time without time zone NOT NULL,
  rules jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL);

CREATE TABLE public.schedules (id uuid DEFAULT gen_random_uuid() NOT NULL,
  numero text NOT NULL,
  descricao text NOT NULL,
  tipo text NOT NULL,
  empresa_id uuid,
  desativado boolean DEFAULT false NOT NULL,
  config jsonb NOT NULL,
  horas_extras_config jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.timecard_edits (id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id uuid NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  manual_edits jsonb DEFAULT '[]'::jsonb NOT NULL,
  flag_overrides jsonb DEFAULT '[]'::jsonb NOT NULL,
  justificativas jsonb DEFAULT '[]'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  organization_id uuid NOT NULL);

CREATE TABLE public.user_roles (id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  role app_role NOT NULL);

CREATE TABLE public.work_sites (id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  company_id uuid,
  name text NOT NULL,
  address text,
  latitude numeric(10,7),
  longitude numeric(10,7),
  radius_meters integer DEFAULT 100 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL);

ALTER SEQUENCE public.punches_nsr_seq OWNED BY public.punches.nsr;

ALTER TABLE public.abonos ADD CONSTRAINT abonos_tipo_check CHECK (tipo = ANY (ARRAY['ABONO'::text, 'COMPENSACAO'::text]));
ALTER TABLE public.abonos ADD CONSTRAINT abonos_pkey PRIMARY KEY (id);
ALTER TABLE public.assinaturas ADD CONSTRAINT assinaturas_mes_check CHECK (mes >= 1 AND mes <= 12);
ALTER TABLE public.assinaturas ADD CONSTRAINT assinaturas_pkey PRIMARY KEY (id);
ALTER TABLE public.assinaturas ADD CONSTRAINT assinaturas_employee_id_ano_mes_key UNIQUE (employee_id, ano, mes);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_check CHECK (ends_on >= starts_on);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_minutes_credit_check CHECK (minutes_credit >= 0);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_occurrence_type_check CHECK (occurrence_type = ANY (ARRAY['justification'::text, 'absence_credit'::text, 'leave'::text, 'vacation'::text, 'manual_adjustment'::text, 'punch_correction'::text]));
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text]));
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_pkey PRIMARY KEY (id);
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);
ALTER TABLE public.biometric_consents ADD CONSTRAINT biometric_consents_pkey PRIMARY KEY (id);
ALTER TABLE public.biometric_sessions ADD CONSTRAINT biometric_sessions_status_check CHECK (status = ANY (ARRAY['created'::text, 'passed'::text, 'failed'::text, 'expired'::text, 'consumed'::text]));
ALTER TABLE public.biometric_sessions ADD CONSTRAINT biometric_sessions_pkey PRIMARY KEY (id);
ALTER TABLE public.biometric_sessions ADD CONSTRAINT biometric_sessions_provider_session_id_key UNIQUE (provider_session_id);
ALTER TABLE public.biometric_templates ADD CONSTRAINT biometric_templates_status_check CHECK (status = ANY (ARRAY['active'::text, 'revoked'::text, 'pending_deletion'::text]));
ALTER TABLE public.biometric_templates ADD CONSTRAINT biometric_templates_pkey PRIMARY KEY (id);
ALTER TABLE public.biometric_templates ADD CONSTRAINT biometric_templates_organization_id_employee_id_provider_te_key UNIQUE (organization_id, employee_id, provider, template_version);
ALTER TABLE public.companies ADD CONSTRAINT companies_tipo_documento_check CHECK (tipo_documento = ANY (ARRAY['CNPJ'::text, 'CPF'::text]));
ALTER TABLE public.companies ADD CONSTRAINT companies_pkey PRIMARY KEY (id);
ALTER TABLE public.company_punch_sequences ADD CONSTRAINT company_punch_sequences_last_nsr_check CHECK (last_nsr >= 0);
ALTER TABLE public.company_punch_sequences ADD CONSTRAINT company_punch_sequences_pkey PRIMARY KEY (company_id);
ALTER TABLE public.cost_centers ADD CONSTRAINT cost_centers_pkey PRIMARY KEY (id);
ALTER TABLE public.cost_centers ADD CONSTRAINT cost_centers_organization_id_code_key UNIQUE (organization_id, code);
ALTER TABLE public.cost_centers ADD CONSTRAINT cost_centers_organization_id_id_key UNIQUE (organization_id, id);
ALTER TABLE public.customers ADD CONSTRAINT customers_pkey PRIMARY KEY (id);
ALTER TABLE public.customers ADD CONSTRAINT customers_organization_id_code_key UNIQUE (organization_id, code);
ALTER TABLE public.customers ADD CONSTRAINT customers_organization_id_id_key UNIQUE (organization_id, id);
ALTER TABLE public.departments ADD CONSTRAINT departments_pkey PRIMARY KEY (id);
ALTER TABLE public.document_receipts ADD CONSTRAINT document_receipts_pkey PRIMARY KEY (id);
ALTER TABLE public.document_receipts ADD CONSTRAINT document_receipts_organization_id_document_id_employee_id_key UNIQUE (organization_id, document_id, employee_id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_check CHECK (valid_to IS NULL OR valid_to >= valid_from);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_organization_id_employee_id_valid_from_key UNIQUE (organization_id, employee_id, valid_from);
ALTER TABLE public.employee_documents ADD CONSTRAINT employee_documents_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_leaves ADD CONSTRAINT employee_leaves_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_portal_credentials ADD CONSTRAINT employee_portal_credentials_password_hash_check CHECK (password_hash ~~ '$2%'::text);
ALTER TABLE public.employee_portal_credentials ADD CONSTRAINT employee_portal_credentials_pkey PRIMARY KEY (employee_id);
ALTER TABLE public.employee_portal_sessions ADD CONSTRAINT employee_portal_sessions_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_portal_sessions ADD CONSTRAINT employee_portal_sessions_token_hash_key UNIQUE (token_hash);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_check CHECK (valid_to IS NULL OR valid_to >= valid_from);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_check1 CHECK (status = 'active'::text AND cancelled_at IS NULL OR status = 'cancelled'::text AND cancelled_at IS NOT NULL AND length(TRIM(BOTH FROM cancellation_reason)) >= 10);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_reason_check CHECK (length(TRIM(BOTH FROM reason)) >= 3);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_status_check CHECK (status = ANY (ARRAY['active'::text, 'cancelled'::text]));
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_organization_id_id_key UNIQUE (organization_id, id);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_check CHECK (schedule_id IS NOT NULL OR is_day_off);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_check1 CHECK (NOT is_day_off OR schedule_id IS NULL);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_check2 CHECK (status = 'active'::text AND cancelled_at IS NULL OR status = 'cancelled'::text AND cancelled_at IS NOT NULL AND length(TRIM(BOTH FROM cancellation_reason)) >= 10);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_reason_check CHECK (length(TRIM(BOTH FROM reason)) >= 3);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_status_check CHECK (status = ANY (ARRAY['active'::text, 'cancelled'::text]));
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_pkey PRIMARY KEY (id);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrid_organization_id_employee_id_w_key UNIQUE (organization_id, employee_id, work_date);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_organization_id_id_key UNIQUE (organization_id, id);
ALTER TABLE public.employees ADD CONSTRAINT employees_pkey PRIMARY KEY (id);
ALTER TABLE public.escalas_mensais ADD CONSTRAINT escalas_mensais_mes_check CHECK (mes >= 1 AND mes <= 12);
ALTER TABLE public.escalas_mensais ADD CONSTRAINT escalas_mensais_pkey PRIMARY KEY (id);
ALTER TABLE public.escalas_mensais ADD CONSTRAINT escalas_mensais_employee_id_horario_id_ano_mes_key UNIQUE (employee_id, horario_id, ano, mes);
ALTER TABLE public.export_logs ADD CONSTRAINT export_logs_tipo_check CHECK (tipo = ANY (ARRAY['AFDT'::text, 'ACJEF'::text, 'ESPELHO_CSV'::text]));
ALTER TABLE public.export_logs ADD CONSTRAINT export_logs_pkey PRIMARY KEY (id);
ALTER TABLE public.extra_config ADD CONSTRAINT extra_config_pkey PRIMARY KEY (id);
ALTER TABLE public.extra_config ADD CONSTRAINT extra_config_empresa_id_key UNIQUE (empresa_id);
ALTER TABLE public.funcoes ADD CONSTRAINT funcoes_pkey PRIMARY KEY (id);
ALTER TABLE public.holidays ADD CONSTRAINT holidays_pkey PRIMARY KEY (id);
ALTER TABLE public.justificativas ADD CONSTRAINT justificativas_status_check CHECK (status = ANY (ARRAY['PENDENTE'::text, 'APROVADO'::text, 'REJEITADO'::text]));
ALTER TABLE public.justificativas ADD CONSTRAINT justificativas_pkey PRIMARY KEY (id);
ALTER TABLE public.kiosk_devices ADD CONSTRAINT kiosk_devices_status_check CHECK (status = ANY (ARRAY['pending'::text, 'active'::text, 'blocked'::text, 'revoked'::text]));
ALTER TABLE public.kiosk_devices ADD CONSTRAINT kiosk_devices_pkey PRIMARY KEY (id);
ALTER TABLE public.kiosk_devices ADD CONSTRAINT kiosk_devices_public_id_key UNIQUE (public_id);
ALTER TABLE public.notification_outbox ADD CONSTRAINT notification_outbox_channel_check CHECK (channel = ANY (ARRAY['email'::text, 'whatsapp'::text, 'webhook'::text, 'in_app'::text]));
ALTER TABLE public.notification_outbox ADD CONSTRAINT notification_outbox_status_check CHECK (status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text, 'cancelled'::text]));
ALTER TABLE public.notification_outbox ADD CONSTRAINT notification_outbox_pkey PRIMARY KEY (id);
ALTER TABLE public.occurrence_acknowledgments ADD CONSTRAINT occurrence_acknowledgments_pkey PRIMARY KEY (id);
ALTER TABLE public.occurrence_acknowledgments ADD CONSTRAINT occurrence_acknowledgments_occurrence_id_employee_id_key UNIQUE (occurrence_id, employee_id);
ALTER TABLE public.organization_memberships ADD CONSTRAINT organization_memberships_pkey PRIMARY KEY (id);
ALTER TABLE public.organization_memberships ADD CONSTRAINT organization_memberships_organization_id_user_id_key UNIQUE (organization_id, user_id);
ALTER TABLE public.organization_subscriptions ADD CONSTRAINT organization_subscriptions_employee_limit_check CHECK (employee_limit > 0);
ALTER TABLE public.organization_subscriptions ADD CONSTRAINT organization_subscriptions_plan_check CHECK (plan = ANY (ARRAY['trial'::text, 'pro'::text, 'enterprise'::text]));
ALTER TABLE public.organization_subscriptions ADD CONSTRAINT organization_subscriptions_status_check CHECK (status = ANY (ARRAY['trialing'::text, 'active'::text, 'past_due'::text, 'suspended'::text, 'cancelled'::text]));
ALTER TABLE public.organization_subscriptions ADD CONSTRAINT organization_subscriptions_pkey PRIMARY KEY (organization_id);
ALTER TABLE public.organizations ADD CONSTRAINT organizations_status_check CHECK (status = ANY (ARRAY['ATIVA'::text, 'SUSPENSA'::text, 'CANCELADA'::text]));
ALTER TABLE public.organizations ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);
ALTER TABLE public.organizations ADD CONSTRAINT organizations_slug_key UNIQUE (slug);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_check CHECK (ends_on >= starts_on);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_status_check CHECK (status = ANY (ARRAY['closed'::text, 'reopened'::text]));
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_pkey PRIMARY KEY (id);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_organization_id_company_id_starts_on_ends_o_key UNIQUE (organization_id, company_id, starts_on, ends_on);
ALTER TABLE public.platform_administrators ADD CONSTRAINT platform_administrators_pkey PRIMARY KEY (user_id);
ALTER TABLE public.portal_login_attempts ADD CONSTRAINT portal_login_attempts_pkey PRIMARY KEY (id);
ALTER TABLE public.privacy_requests ADD CONSTRAINT privacy_requests_request_type_check CHECK (request_type = ANY (ARRAY['access'::text, 'correction'::text, 'portability'::text, 'deletion'::text, 'revoke_consent'::text]));
ALTER TABLE public.privacy_requests ADD CONSTRAINT privacy_requests_status_check CHECK (status = ANY (ARRAY['open'::text, 'in_review'::text, 'completed'::text, 'rejected'::text]));
ALTER TABLE public.privacy_requests ADD CONSTRAINT privacy_requests_pkey PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);
ALTER TABLE public.projects ADD CONSTRAINT projects_check CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on);
ALTER TABLE public.projects ADD CONSTRAINT projects_pkey PRIMARY KEY (id);
ALTER TABLE public.projects ADD CONSTRAINT projects_organization_id_code_key UNIQUE (organization_id, code);
ALTER TABLE public.projects ADD CONSTRAINT projects_organization_id_id_key UNIQUE (organization_id, id);
ALTER TABLE public.punch_cancellations ADD CONSTRAINT punch_cancellations_reason_check CHECK (length(TRIM(BOTH FROM reason)) >= 10);
ALTER TABLE public.punch_cancellations ADD CONSTRAINT punch_cancellations_pkey PRIMARY KEY (id);
ALTER TABLE public.punch_cancellations ADD CONSTRAINT punch_cancellations_punch_id_key UNIQUE (punch_id);
ALTER TABLE public.punch_receipts ADD CONSTRAINT punch_receipts_pkey PRIMARY KEY (id);
ALTER TABLE public.punch_receipts ADD CONSTRAINT punch_receipts_punch_id_key UNIQUE (punch_id);
ALTER TABLE public.punch_receipts ADD CONSTRAINT punch_receipts_receipt_number_key UNIQUE (receipt_number);
ALTER TABLE public.punches ADD CONSTRAINT punches_source_check CHECK (source = ANY (ARRAY['KIOSK'::text, 'WEB'::text, 'MOBILE'::text, 'OFFLINE_SYNC'::text, 'API'::text, 'kiosk'::text, 'web'::text, 'offline'::text]));
ALTER TABLE public.punches ADD CONSTRAINT punches_status_check CHECK (status = ANY (ARRAY['ATIVO'::text, 'CANCELADO'::text]));
ALTER TABLE public.punches ADD CONSTRAINT punches_type_check CHECK (type = ANY (ARRAY['ENTRADA'::text, 'SAIDA'::text, 'INICIO_INTERVALO'::text, 'FIM_INTERVALO'::text]));
ALTER TABLE public.punches ADD CONSTRAINT punches_pkey PRIMARY KEY (id);
ALTER TABLE public.punches ADD CONSTRAINT uniq_punch_hash UNIQUE (hash);
ALTER TABLE public.schedule_versions ADD CONSTRAINT schedule_versions_check CHECK (valid_to IS NULL OR valid_to >= valid_from);
ALTER TABLE public.schedule_versions ADD CONSTRAINT schedule_versions_pkey PRIMARY KEY (id);
ALTER TABLE public.schedule_versions ADD CONSTRAINT schedule_versions_schedule_id_valid_from_key UNIQUE (schedule_id, valid_from);
ALTER TABLE public.schedules ADD CONSTRAINT schedules_tipo_check CHECK (tipo = ANY (ARRAY['SEMANAL'::text, 'CICLICO'::text, 'MENSAL'::text]));
ALTER TABLE public.schedules ADD CONSTRAINT schedules_pkey PRIMARY KEY (id);
ALTER TABLE public.timecard_edits ADD CONSTRAINT timecard_edits_month_check CHECK (month >= 1 AND month <= 12);
ALTER TABLE public.timecard_edits ADD CONSTRAINT timecard_edits_pkey PRIMARY KEY (id);
ALTER TABLE public.timecard_edits ADD CONSTRAINT timecard_edits_employee_id_year_month_key UNIQUE (employee_id, year, month);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
ALTER TABLE public.work_sites ADD CONSTRAINT work_sites_radius_meters_check CHECK (radius_meters >= 10 AND radius_meters <= 50000);
ALTER TABLE public.work_sites ADD CONSTRAINT work_sites_pkey PRIMARY KEY (id);
ALTER TABLE public.work_sites ADD CONSTRAINT work_sites_organization_id_id_key UNIQUE (organization_id, id);


CREATE INDEX idx_abonos_func ON public.abonos USING btree (funcionario_id, data);
CREATE INDEX idx_attendance_occurrences_organization_id ON public.attendance_occurrences USING btree (organization_id);
CREATE INDEX idx_occurrences_employee_dates ON public.attendance_occurrences USING btree (organization_id, employee_id, starts_on, ends_on);
CREATE INDEX idx_audit_entity ON public.audit_logs USING btree (entity_type, entity_id);
CREATE INDEX idx_audit_logs_organization_timestamp ON public.audit_logs USING btree (organization_id, "timestamp" DESC);
CREATE INDEX idx_audit_timestamp ON public.audit_logs USING btree ("timestamp" DESC);
CREATE INDEX idx_biometric_consents_employee_id ON public.biometric_consents USING btree (employee_id);
CREATE INDEX idx_biometric_sessions_expiry ON public.biometric_sessions USING btree (expires_at) WHERE (status = ANY (ARRAY['created'::text, 'passed'::text]));
CREATE INDEX idx_biometric_sessions_organization_id ON public.biometric_sessions USING btree (organization_id);
CREATE INDEX idx_biometric_templates_organization_id ON public.biometric_templates USING btree (organization_id);
CREATE INDEX idx_companies_organization ON public.companies USING btree (organization_id);
CREATE UNIQUE INDEX idx_companies_organization_id_id ON public.companies USING btree (organization_id, id);
CREATE UNIQUE INDEX uq_departments_organization_code ON public.departments USING btree (organization_id, codigo);
CREATE INDEX idx_document_receipts_employee ON public.document_receipts USING btree (organization_id, employee_id, acknowledged_at);
CREATE INDEX idx_assignments_employee_dates ON public.employee_assignments USING btree (organization_id, employee_id, valid_from, valid_to);
CREATE INDEX idx_employee_documents_employee_id ON public.employee_documents USING btree (employee_id);
CREATE INDEX idx_employee_documents_organization ON public.employee_documents USING btree (organization_id);
CREATE INDEX idx_employee_leaves_employee_id ON public.employee_leaves USING btree (employee_id);
CREATE INDEX idx_employee_portal_credentials_organization ON public.employee_portal_credentials USING btree (organization_id);
CREATE INDEX idx_employee_portal_sessions_active ON public.employee_portal_sessions USING btree (token_hash, expires_at) WHERE (revoked_at IS NULL);
CREATE INDEX idx_employee_schedule_assignment_dates ON public.employee_schedule_assignments USING btree (organization_id, employee_id, valid_from, valid_to) WHERE (status = 'active'::text);
CREATE INDEX idx_employee_schedule_override_dates ON public.employee_schedule_day_overrides USING btree (organization_id, employee_id, work_date) WHERE (status = 'active'::text);
CREATE INDEX idx_employees_ativo ON public.employees USING btree (ativo);
CREATE INDEX idx_employees_cpf ON public.employees USING btree (cpf);
CREATE INDEX idx_employees_empresa ON public.employees USING btree (empresa_id);
CREATE INDEX idx_employees_horario ON public.employees USING btree (horario_id);
CREATE INDEX idx_employees_matricula ON public.employees USING btree (matricula);
CREATE INDEX idx_employees_organization ON public.employees USING btree (organization_id);
CREATE UNIQUE INDEX idx_employees_organization_id_id ON public.employees USING btree (organization_id, id);
CREATE UNIQUE INDEX uq_employees_organization_cpf ON public.employees USING btree (organization_id, cpf);
CREATE UNIQUE INDEX uq_employees_organization_identifier ON public.employees USING btree (organization_id, numero_identificador) WHERE (numero_identificador IS NOT NULL);
CREATE UNIQUE INDEX uq_employees_organization_matricula ON public.employees USING btree (organization_id, matricula);
CREATE INDEX idx_escalas_employee_mes ON public.escalas_mensais USING btree (employee_id, ano, mes);
CREATE INDEX idx_escalas_employee_period ON public.escalas_mensais USING btree (employee_id, ano, mes);
CREATE INDEX idx_export_logs_created_at ON public.export_logs USING btree (created_at DESC);
CREATE INDEX idx_export_logs_empresa_id ON public.export_logs USING btree (empresa_id);
CREATE UNIQUE INDEX uq_extra_config_organization ON public.extra_config USING btree (organization_id);
CREATE UNIQUE INDEX uq_funcoes_organization_code ON public.funcoes USING btree (organization_id, codigo);
CREATE INDEX idx_holidays_data ON public.holidays USING btree (data);
CREATE INDEX idx_justificativas_func ON public.justificativas USING btree (funcionario_id, data_inicio);
CREATE INDEX idx_kiosk_devices_organization_id ON public.kiosk_devices USING btree (organization_id);
CREATE INDEX idx_notification_outbox_organization_id ON public.notification_outbox USING btree (organization_id);
CREATE INDEX occurrence_acknowledgments_employee_idx ON public.occurrence_acknowledgments USING btree (employee_id);
CREATE INDEX occurrence_acknowledgments_org_idx ON public.occurrence_acknowledgments USING btree (organization_id);
CREATE INDEX idx_organization_memberships_organization ON public.organization_memberships USING btree (organization_id) WHERE (ativo = true);
CREATE INDEX idx_organization_memberships_user ON public.organization_memberships USING btree (user_id) WHERE (ativo = true);
CREATE INDEX idx_closures_dates ON public.period_closures USING btree (organization_id, starts_on, ends_on) WHERE (status = 'closed'::text);
CREATE INDEX idx_period_closures_organization_id ON public.period_closures USING btree (organization_id);
CREATE INDEX idx_portal_login_attempts_identifier_time ON public.portal_login_attempts USING btree (identifier_hash, attempted_at DESC);
CREATE INDEX idx_privacy_requests_organization_id ON public.privacy_requests USING btree (organization_id);
CREATE INDEX idx_projects_customer ON public.projects USING btree (organization_id, customer_id);
CREATE INDEX idx_punch_receipts_organization_id ON public.punch_receipts USING btree (organization_id);
CREATE INDEX idx_punches_company_nsr ON public.punches USING btree (empresa_id, nsr);
CREATE INDEX idx_punches_employee_timestamp ON public.punches USING btree (employee_id, "timestamp");
CREATE INDEX idx_punches_locked ON public.punches USING btree (locked) WHERE (locked = false);
CREATE INDEX idx_punches_nsr ON public.punches USING btree (nsr);
CREATE INDEX idx_punches_organization_timestamp ON public.punches USING btree (organization_id, "timestamp" DESC);
CREATE INDEX idx_punches_status ON public.punches USING btree (status);
CREATE UNIQUE INDEX uq_punches_company_nsr ON public.punches USING btree (empresa_id, nsr);
CREATE UNIQUE INDEX uq_punches_organization_idempotency ON public.punches USING btree (organization_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);
CREATE INDEX idx_schedule_versions_organization_id ON public.schedule_versions USING btree (organization_id);
CREATE UNIQUE INDEX idx_schedules_organization_id_id ON public.schedules USING btree (organization_id, id);
CREATE UNIQUE INDEX uq_schedules_organization_number ON public.schedules USING btree (organization_id, numero);

ALTER TABLE public.abonos ADD CONSTRAINT abonos_funcionario_id_fkey FOREIGN KEY (funcionario_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.abonos ADD CONSTRAINT abonos_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.assinaturas ADD CONSTRAINT assinaturas_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.assinaturas ADD CONSTRAINT assinaturas_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.assinaturas ADD CONSTRAINT assinaturas_period_closure_id_fkey FOREIGN KEY (period_closure_id) REFERENCES period_closures(id);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES auth.users(id);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.attendance_occurrences ADD CONSTRAINT attendance_occurrences_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES auth.users(id);
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.biometric_consents ADD CONSTRAINT biometric_consents_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.biometric_consents ADD CONSTRAINT biometric_consents_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.biometric_sessions ADD CONSTRAINT biometric_sessions_device_id_fkey FOREIGN KEY (device_id) REFERENCES kiosk_devices(id);
ALTER TABLE public.biometric_sessions ADD CONSTRAINT biometric_sessions_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.biometric_sessions ADD CONSTRAINT biometric_sessions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.biometric_templates ADD CONSTRAINT biometric_templates_consent_id_fkey FOREIGN KEY (consent_id) REFERENCES biometric_consents(id);
ALTER TABLE public.biometric_templates ADD CONSTRAINT biometric_templates_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.biometric_templates ADD CONSTRAINT biometric_templates_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.companies ADD CONSTRAINT companies_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.company_punch_sequences ADD CONSTRAINT company_punch_sequences_company_id_fkey FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT;
ALTER TABLE public.cost_centers ADD CONSTRAINT cost_centers_organization_id_company_id_fkey FOREIGN KEY (organization_id, company_id) REFERENCES companies(organization_id, id);
ALTER TABLE public.cost_centers ADD CONSTRAINT cost_centers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.customers ADD CONSTRAINT customers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.departments ADD CONSTRAINT departments_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE public.departments ADD CONSTRAINT departments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.document_receipts ADD CONSTRAINT document_receipts_document_id_fkey FOREIGN KEY (document_id) REFERENCES employee_documents(id);
ALTER TABLE public.document_receipts ADD CONSTRAINT document_receipts_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.document_receipts ADD CONSTRAINT document_receipts_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_organization_id_cost_center_id_fkey FOREIGN KEY (organization_id, cost_center_id) REFERENCES cost_centers(organization_id, id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_organization_id_employee_id_fkey FOREIGN KEY (organization_id, employee_id) REFERENCES employees(organization_id, id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_organization_id_project_id_fkey FOREIGN KEY (organization_id, project_id) REFERENCES projects(organization_id, id);
ALTER TABLE public.employee_assignments ADD CONSTRAINT employee_assignments_organization_id_work_site_id_fkey FOREIGN KEY (organization_id, work_site_id) REFERENCES work_sites(organization_id, id);
ALTER TABLE public.employee_documents ADD CONSTRAINT employee_documents_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.employee_documents ADD CONSTRAINT employee_documents_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.employee_leaves ADD CONSTRAINT employee_leaves_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.employee_leaves ADD CONSTRAINT employee_leaves_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.employee_portal_credentials ADD CONSTRAINT employee_portal_credentials_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT;
ALTER TABLE public.employee_portal_credentials ADD CONSTRAINT employee_portal_credentials_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.employee_portal_credentials ADD CONSTRAINT employee_portal_credentials_password_updated_by_fkey FOREIGN KEY (password_updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.employee_portal_sessions ADD CONSTRAINT employee_portal_sessions_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT;
ALTER TABLE public.employee_portal_sessions ADD CONSTRAINT employee_portal_sessions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_organization_id_employee_id_fkey FOREIGN KEY (organization_id, employee_id) REFERENCES employees(organization_id, id);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.employee_schedule_assignments ADD CONSTRAINT employee_schedule_assignments_organization_id_schedule_id_fkey FOREIGN KEY (organization_id, schedule_id) REFERENCES schedules(organization_id, id);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_override_organization_id_employee_id_fkey FOREIGN KEY (organization_id, employee_id) REFERENCES employees(organization_id, id);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_override_organization_id_schedule_id_fkey FOREIGN KEY (organization_id, schedule_id) REFERENCES schedules(organization_id, id);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.employee_schedule_day_overrides ADD CONSTRAINT employee_schedule_day_overrides_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.employees ADD CONSTRAINT employees_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id);
ALTER TABLE public.employees ADD CONSTRAINT employees_horario_id_fkey FOREIGN KEY (horario_id) REFERENCES schedules(id);
ALTER TABLE public.employees ADD CONSTRAINT employees_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.escalas_mensais ADD CONSTRAINT escalas_mensais_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.escalas_mensais ADD CONSTRAINT escalas_mensais_horario_id_fkey FOREIGN KEY (horario_id) REFERENCES schedules(id);
ALTER TABLE public.escalas_mensais ADD CONSTRAINT escalas_mensais_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.export_logs ADD CONSTRAINT export_logs_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id);
ALTER TABLE public.export_logs ADD CONSTRAINT export_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.extra_config ADD CONSTRAINT extra_config_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE public.extra_config ADD CONSTRAINT extra_config_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.funcoes ADD CONSTRAINT funcoes_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE public.funcoes ADD CONSTRAINT funcoes_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.holidays ADD CONSTRAINT holidays_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE public.holidays ADD CONSTRAINT holidays_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.justificativas ADD CONSTRAINT justificativas_funcionario_id_fkey FOREIGN KEY (funcionario_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.justificativas ADD CONSTRAINT justificativas_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.kiosk_devices ADD CONSTRAINT kiosk_devices_company_id_fkey FOREIGN KEY (company_id) REFERENCES companies(id);
ALTER TABLE public.kiosk_devices ADD CONSTRAINT kiosk_devices_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.kiosk_devices ADD CONSTRAINT kiosk_devices_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.notification_outbox ADD CONSTRAINT notification_outbox_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.occurrence_acknowledgments ADD CONSTRAINT occurrence_acknowledgments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.occurrence_acknowledgments ADD CONSTRAINT occurrence_acknowledgments_occurrence_id_fkey FOREIGN KEY (occurrence_id) REFERENCES attendance_occurrences(id);
ALTER TABLE public.occurrence_acknowledgments ADD CONSTRAINT occurrence_acknowledgments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.organization_memberships ADD CONSTRAINT organization_memberships_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.organization_memberships ADD CONSTRAINT organization_memberships_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.organization_memberships ADD CONSTRAINT organization_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.organization_subscriptions ADD CONSTRAINT organization_subscriptions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES auth.users(id);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_company_id_fkey FOREIGN KEY (company_id) REFERENCES companies(id);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.period_closures ADD CONSTRAINT period_closures_reopened_by_fkey FOREIGN KEY (reopened_by) REFERENCES auth.users(id);
ALTER TABLE public.platform_administrators ADD CONSTRAINT platform_administrators_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.privacy_requests ADD CONSTRAINT privacy_requests_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.privacy_requests ADD CONSTRAINT privacy_requests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE public.privacy_requests ADD CONSTRAINT privacy_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.projects ADD CONSTRAINT projects_organization_id_company_id_fkey FOREIGN KEY (organization_id, company_id) REFERENCES companies(organization_id, id);
ALTER TABLE public.projects ADD CONSTRAINT projects_organization_id_customer_id_fkey FOREIGN KEY (organization_id, customer_id) REFERENCES customers(organization_id, id);
ALTER TABLE public.projects ADD CONSTRAINT projects_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.punch_cancellations ADD CONSTRAINT punch_cancellations_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE public.punch_cancellations ADD CONSTRAINT punch_cancellations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT;
ALTER TABLE public.punch_cancellations ADD CONSTRAINT punch_cancellations_punch_id_fkey FOREIGN KEY (punch_id) REFERENCES punches(id) ON DELETE RESTRICT;
ALTER TABLE public.punch_receipts ADD CONSTRAINT punch_receipts_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.punch_receipts ADD CONSTRAINT punch_receipts_punch_id_fkey FOREIGN KEY (punch_id) REFERENCES punches(id);
ALTER TABLE public.punches ADD CONSTRAINT punches_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.punches ADD CONSTRAINT punches_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id);
ALTER TABLE public.punches ADD CONSTRAINT punches_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.schedule_versions ADD CONSTRAINT schedule_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.schedule_versions ADD CONSTRAINT schedule_versions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.schedule_versions ADD CONSTRAINT schedule_versions_schedule_id_fkey FOREIGN KEY (schedule_id) REFERENCES schedules(id);
ALTER TABLE public.schedules ADD CONSTRAINT schedules_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE public.schedules ADD CONSTRAINT schedules_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.timecard_edits ADD CONSTRAINT timecard_edits_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
ALTER TABLE public.timecard_edits ADD CONSTRAINT timecard_edits_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.work_sites ADD CONSTRAINT work_sites_organization_id_company_id_fkey FOREIGN KEY (organization_id, company_id) REFERENCES companies(organization_id, id);
ALTER TABLE public.work_sites ADD CONSTRAINT work_sites_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
