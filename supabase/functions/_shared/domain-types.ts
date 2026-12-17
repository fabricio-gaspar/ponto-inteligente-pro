// ============= PontoWeb Pro - Types =============

export interface Employee {
  id: string;
  organization_id?: string;
  // DADOS DE IDENTIFICAÇÃO
  nome: string;
  cpf: string;
  numero_folha?: string;
  pis_pasep?: string;
  numero_identificador?: string;
  foto_base64?: string;

  // DADOS GENÉRICOS
  empresa_id: string;
  horario_id: string;
  funcao?: string;
  departamento?: string;
  estrutura?: string;
  data_admissao?: string;
  data_demissao?: string;
  motivo_demissao?: string;
  ctps?: string;
  observacoes?: string;

  // DADOS ADICIONAIS
  matricula: string;
  facial_enabled: boolean;
  ativo: boolean;
  sexo?: string;

  // Metadados
  created_at: string;
  updated_at: string;
}

export interface Company {
  id: string;
  organization_id?: string;
  // DADOS DE IDENTIFICAÇÃO
  nome: string;
  tipo_documento: "CNPJ" | "CPF";
  cnpj: string; // ou CPF dependendo do tipo_documento
  inscricao: string;

  // DADOS GENÉRICOS
  endereco: string;
  bairro: string;
  cidade: string;
  cep: string;
  estado: string;
  pais: string;
  telefone?: string;
  fax?: string;
  email_contato?: string | null;
  cei?: string;
  numero_folha?: string;

  // RESPONSÁVEL
  responsavel_nome: string;
  responsavel_cargo: string;
  responsavel_email?: string;

  // LOGOTIPO
  logotipo_base64?: string;

  // PORTARIA 671
  rep_c: boolean;
  rep_a: boolean;
  rep_p: boolean;

  // CONFIG REP-P (detalhes)
  rep_config?: RepConfig;

  created_at: string;
}

export interface RepConfig {
  permitir_foto: boolean;
  permitir_geolocalizacao: boolean;
  tolerancia_minutos: number;
}

export interface Punch {
  id: string;
  organization_id?: string;
  empresa_id?: string;
  employee_id: string;
  timestamp: string;
  type: PunchType;
  lat?: number;
  lng?: number;
  hash: string;
  foto_base64?: string;
  synced: boolean;
  device_id?: string;
  created_at: string;
  idempotency_key?: string;
  source?: string;
  // Portaria 671 - Imutabilidade
  locked?: boolean;
  locked_at?: string;
}

export type PunchType =
  | "ENTRADA"
  | "SAIDA"
  | "INICIO_INTERVALO"
  | "FIM_INTERVALO";

// ============= TIPOS DE DIA (Sistema Mensal) =============

export interface TipoDia {
  id: string;
  sigla: string; // ex: "T1", "FO", "N1" (max 3 caracteres)
  nome: string; // ex: "Turno Manhã", "Folga"
  cor: string; // hex, ex: "#4CAF50"
  entrada1: string;
  saida1: string;
  entrada2: string;
  saida2: string;
  entrada3: string;
  saida3: string;
  carga: string; // ex: "08:00"
  is_folga: boolean;
  is_extra: boolean;
  // Campos adicionais (Secullum)
  tempo_mais_menos: string; // Ex: "" ou "+00:30"
  tolerancia_extra: number; // Ex: 5 (minutos)
  tolerancia_falta: number; // Ex: 5 (minutos)
  almoco_livre: boolean; // Checkbox
  compensado: boolean; // Checkbox
  neutro: boolean; // Checkbox
  fechamento: string; // Ex: "0"
  somar_t: boolean; // Checkbox
}

export interface ScheduleMonthlyConfig {
  tipos_dia: TipoDia[];
  escala_padrao: string[]; // 31 posições com IDs de TipoDia
  horario_padrao?: ScheduleDayConfig;
}

export interface EscalaMensal {
  id: string;
  employee_id: string;
  horario_id: string;
  ano: number;
  mes: number; // 1-12
  dias: string[]; // 31 posições com IDs de TipoDia
  created_at: string;
  updated_at: string;
}

// ============= SCHEDULES =============

export interface Schedule {
  id: string;
  numero: string;
  descricao: string;
  tipo: ScheduleType;
  empresa_id?: string; // Vincula horário mensal a uma empresa específica
  desativado: boolean;
  config: ScheduleWeekConfig | ScheduleMonthlyConfig;
  horas_extras_config?: HorasExtrasConfig;
  created_at: string;
}

export type ScheduleType = "SEMANAL" | "CICLICO" | "MENSAL";

export interface ScheduleWeekConfig {
  dias: ScheduleDayConfig[];
  data_base?: string;
}

export interface ScheduleDayConfig {
  dia: number; // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sab
  entrada1: string;
  saida1: string;
  entrada2: string;
  saida2: string;
  entrada3: string;
  saida3: string;
  tempo_mais_menos: string;
  tolerancia_extra: number;
  tolerancia_falta: number;
  almoco_livre: boolean;
  compensado: boolean;
  neutro: boolean;
  fechamento: string;
  grupo_extra: string;
  somar_t: boolean;
  carga: string;
  is_extra: boolean; // true = dia de hora extra (sábado/domingo típico)
}

export interface EmployeeScheduleAssignment {
  id: string;
  organization_id: string;
  employee_id: string;
  schedule_id: string;
  valid_from: string;
  valid_to: string | null;
  reason: string;
  status: "active" | "cancelled";
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  schedule?: Pick<Schedule, "id" | "numero" | "descricao" | "tipo">;
}

export interface EmployeeScheduleDayOverride {
  id: string;
  organization_id: string;
  employee_id: string;
  work_date: string;
  schedule_id: string | null;
  is_day_off: boolean;
  reason: string;
  status: "active" | "cancelled";
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  schedule?: Pick<Schedule, "id" | "numero" | "descricao" | "tipo"> | null;
}

// Type guard para verificar se config é mensal
export function isScheduleMonthlyConfig(
  config: ScheduleWeekConfig | ScheduleMonthlyConfig,
): config is ScheduleMonthlyConfig {
  return "tipos_dia" in config && "escala_padrao" in config;
}

// Type guard para verificar se config é semanal
export function isScheduleWeekConfig(
  config: ScheduleWeekConfig | ScheduleMonthlyConfig,
): config is ScheduleWeekConfig {
  return "dias" in config && !("tipos_dia" in config);
}

export interface PointRow {
  dateObj: string; // YYYY-MM-DD
  day: string;
  weekday: string;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3: string;
  s3: string;
  folga: boolean;
  isSpecialDay: boolean;
  specialDayName?: string;
  // Flags de Almoço Livre
  almocoLivre?: boolean;
  intervaloMinimo?: number; // Em minutos (padrão: 60 CLT)
  workedMinutesOverride?: number;
  additionalPunches?: string[];
  punchCount?: number;
}

export interface CalculatedRow extends PointRow {
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
  // Alerta de intervalo insuficiente (< 1h CLT)
  alertaIntervalo?: boolean;
}

export interface ExtraConfig {
  [key: string]: { coluna: string }[];
}

export interface KioskState {
  step: "IDENTIFY" | "CAMERA" | "PROCESSING" | "SUCCESS" | "ERROR";
  employee?: Employee;
  errorMessage?: string;
  lastPunch?: Punch;
  capturedImage?: string;
  matchScore?: number;
  offlineAccepted?: boolean;
}

export interface SyncStatus {
  pending: number;
  lastSync?: string;
  isOnline: boolean;
}

export interface Holiday {
  id: string;
  data: string; // YYYY-MM-DD
  descricao: string;
  empresa_id?: string; // null = nacional
}

export interface AuditLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  user_id?: string;
  details: Record<string, unknown>;
  timestamp: string;
}

// ============= ASSINATURA DIGITAL =============

export interface AssinaturaEspelho {
  id: string;
  employee_id: string;
  ano: number;
  mes: number;
  hash: string;
  assinatura_base64?: string;
  timestamp: string;
  ip?: string;
}

// ============= DSR e BANCO DE HORAS =============

export interface DSRResult {
  valor: number;
  perdido: boolean;
  motivo?: string;
}

export interface WeekSummary {
  semana: number;
  dataInicio: string;
  dataFim: string;
  normais: string;
  extras: string;
  faltas: string;
  dsr: DSRResult;
}

export interface MonthSummary {
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
  totalExtras: string;
  dsrTotal: number;
  dsrPerdido: number;
  bancoHorasSaldo: number;
  bancoHorasSaldoFormatado: string;
}

export interface BancoHorasResult {
  saldo: number;
  creditos: number;
  debitos: number;
  saldoFormatado: string;
}

// ============= HORAS EXTRAS CONFIG =============

export interface FaixaExtra {
  acima_de: number; // Horas (0, 2, 4, etc.)
  coluna: number; // Percentual (50, 70, 100)
}

export interface TipoDiaExtrasConfig {
  controle_horas: "diario" | "semanal" | "mensal";
  numero_faixas: number;
  faixas: FaixaExtra[];
}

export interface HorasExtrasConfigGerais {
  acumular: "independentes" | "diario" | "semanal";
  descontar_faltas_extras: boolean;
  tipo_desconto: "mais_significativas" | "menos_significativas";
  descontar_extras_noturnas: boolean;
  interjornada_menor_que: { ativo: boolean; horas: number };
  calcular_coluna_separada: boolean;
  enviar_banco_horas: boolean;
  separar_noturnas_normais: boolean;
  separar_intervalos: boolean;
  multiplicar_percentual: boolean;
  habilitar_multiplicador_banco: boolean;
  multiplicar_saldo_positivo: boolean;
  agrupar_mesma_porcentagem: boolean;
  usar_grupo_extras: boolean;
}

export interface HorasExtrasConfig {
  gerais: HorasExtrasConfigGerais;
  tipos_dia: {
    dias_uteis: TipoDiaExtrasConfig;
    sabados: TipoDiaExtrasConfig;
    domingos: TipoDiaExtrasConfig;
    feriados: TipoDiaExtrasConfig;
    folgas: TipoDiaExtrasConfig;
    dia_especial: TipoDiaExtrasConfig;
    noturnas_dias_uteis: TipoDiaExtrasConfig;
    noturnas_sabados: TipoDiaExtrasConfig;
    noturnas_domingos: TipoDiaExtrasConfig;
    noturnas_feriados: TipoDiaExtrasConfig;
    noturnas_folgas: TipoDiaExtrasConfig;
    intervalo_dias_uteis: TipoDiaExtrasConfig;
    intervalo_sabados: TipoDiaExtrasConfig;
    intervalo_domingos: TipoDiaExtrasConfig;
    intervalo_feriados: TipoDiaExtrasConfig;
    intervalo_folgas: TipoDiaExtrasConfig;
    extras_autorizadas: TipoDiaExtrasConfig;
    divisoes_noturnas: TipoDiaExtrasConfig;
  };
}

export const defaultTipoDiaExtrasConfig: TipoDiaExtrasConfig = {
  controle_horas: "diario",
  numero_faixas: 2,
  faixas: [
    { acima_de: 0, coluna: 50 },
    { acima_de: 2, coluna: 70 },
  ],
};

export const defaultHorasExtrasConfig: HorasExtrasConfig = {
  gerais: {
    acumular: "independentes",
    descontar_faltas_extras: false,
    tipo_desconto: "mais_significativas",
    descontar_extras_noturnas: false,
    interjornada_menor_que: { ativo: false, horas: 11 },
    calcular_coluna_separada: false,
    enviar_banco_horas: false,
    separar_noturnas_normais: false,
    separar_intervalos: false,
    multiplicar_percentual: false,
    habilitar_multiplicador_banco: false,
    multiplicar_saldo_positivo: false,
    agrupar_mesma_porcentagem: true,
    usar_grupo_extras: false,
  },
  tipos_dia: {
    dias_uteis: { ...defaultTipoDiaExtrasConfig },
    sabados: {
      ...defaultTipoDiaExtrasConfig,
      faixas: [{ acima_de: 0, coluna: 70 }],
    },
    domingos: {
      ...defaultTipoDiaExtrasConfig,
      faixas: [{ acima_de: 0, coluna: 100 }],
    },
    feriados: {
      ...defaultTipoDiaExtrasConfig,
      faixas: [{ acima_de: 0, coluna: 100 }],
    },
    folgas: {
      ...defaultTipoDiaExtrasConfig,
      faixas: [{ acima_de: 0, coluna: 100 }],
    },
    dia_especial: { ...defaultTipoDiaExtrasConfig },
    noturnas_dias_uteis: { ...defaultTipoDiaExtrasConfig },
    noturnas_sabados: { ...defaultTipoDiaExtrasConfig },
    noturnas_domingos: { ...defaultTipoDiaExtrasConfig },
    noturnas_feriados: { ...defaultTipoDiaExtrasConfig },
    noturnas_folgas: { ...defaultTipoDiaExtrasConfig },
    intervalo_dias_uteis: { ...defaultTipoDiaExtrasConfig },
    intervalo_sabados: { ...defaultTipoDiaExtrasConfig },
    intervalo_domingos: { ...defaultTipoDiaExtrasConfig },
    intervalo_feriados: { ...defaultTipoDiaExtrasConfig },
    intervalo_folgas: { ...defaultTipoDiaExtrasConfig },
    extras_autorizadas: { ...defaultTipoDiaExtrasConfig },
    divisoes_noturnas: { ...defaultTipoDiaExtrasConfig },
  },
};

// ============= PERSISTÊNCIA DE EDIÇÕES DO CARTÃO PONTO =============

// Edição manual de horário persistida
export interface PersistedManualEdit {
  dateObj: string;
  field: "e1" | "s1" | "e2" | "s2" | "e3" | "s3";
  value: string;
  editedAt: string;
  editedBy?: string;
}

// Override de flag persistido
export interface PersistedFlagOverride {
  dateObj: string;
  field: "almocoLivre" | "compensado" | "neutro" | "isFolga" | "refeicao";
  value: boolean;
  editedAt: string;
}

// Justificativa por dia persistida
export interface PersistedDayJustificativa {
  dateObj: string;
  tipo: "FOLGA" | "AFASTAMENTO" | "ATESTADO" | "FERIAS" | "LICENCA";
  observacao?: string;
  createdAt: string;
}

// Container para todas as edições de um período
export interface TimecardEdits {
  employee_id: string;
  year: number;
  month: number;
  manualEdits: PersistedManualEdit[];
  flagOverrides: PersistedFlagOverride[];
  justificativas: PersistedDayJustificativa[];
  updatedAt: string;
}

export type JsonValue = string | number | boolean | null | {
  [key: string]: JsonValue | undefined;
} | JsonValue[];
export type AttendanceOccurrenceType =
  | "justification"
  | "absence_credit"
  | "leave"
  | "vacation"
  | "manual_adjustment"
  | "punch_correction";

export type AttendanceOccurrenceStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled";

export interface AttendanceOccurrence {
  id: string;
  organization_id: string;
  employee_id: string;
  occurrence_type: AttendanceOccurrenceType;
  starts_on: string;
  ends_on: string;
  minutes_credit: number;
  reason: string;
  status: AttendanceOccurrenceStatus;
  evidence: JsonValue;
  requested_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}
