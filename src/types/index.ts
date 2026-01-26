// ============= PontoWeb Pro - Types =============

export interface Employee {
  id: string;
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
  
  // Metadados
  created_at: string;
  updated_at: string;
}

export interface Company {
  id: string;
  // DADOS DE IDENTIFICAÇÃO
  nome: string;
  tipo_documento: 'CNPJ' | 'CPF';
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
}

export type PunchType = 'ENTRADA' | 'SAIDA' | 'INICIO_INTERVALO' | 'FIM_INTERVALO';

export interface Schedule {
  id: string;
  descricao: string;
  tipo: ScheduleType;
  carga_diaria_minutos: number;
  config: ScheduleConfig;
  created_at: string;
}

export type ScheduleType = 'SEMANAL' | 'CICLICO' | 'MENSAL';

export interface ScheduleConfig {
  dias_trabalho?: number[]; // 0-6 (Dom-Sáb)
  ciclo?: { trabalho: number; folga: number }; // ex: 12x36
  horarios?: DaySchedule[];
}

export interface DaySchedule {
  dia: number;
  entrada1: string;
  saida1: string;
  entrada2?: string;
  saida2?: string;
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
}

export interface CalculatedRow extends PointRow {
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
}

export interface ExtraConfig {
  [key: string]: { coluna: string }[];
}

export interface KioskState {
  step: 'IDENTIFY' | 'CAMERA' | 'PROCESSING' | 'SUCCESS' | 'ERROR';
  employee?: Employee;
  errorMessage?: string;
  lastPunch?: Punch;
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
