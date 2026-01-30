import { Employee, Company, Schedule, Punch, Holiday, ExtraConfig, EscalaMensal, AuditLog, AssinaturaEspelho, isScheduleMonthlyConfig, TipoDia, ScheduleMonthlyConfig, TimecardEdits } from '../types';
import { generatePunchHash, defaultExtraConfig } from './calculationEngine';

// Simulação de banco de dados com LocalStorage
const STORAGE_KEYS = {
  EMPLOYEES: 'pontoweb_employees',
  COMPANIES: 'pontoweb_companies',
  SCHEDULES: 'pontoweb_schedules',
  PUNCHES: 'pontoweb_punches',
  HOLIDAYS: 'pontoweb_holidays',
  EXTRA_CONFIG: 'pontoweb_extra_config',
  ESCALAS_MENSAIS: 'pontoweb_escalas_mensais',
  AUDIT_LOGS: 'pontoweb_audit_logs',
  ASSINATURAS: 'pontoweb_assinaturas',
  TIMECARD_EDITS: 'pontoweb_timecard_edits',
};

// Helpers
const getStorage = <T>(key: string): T[] => {
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : [];
};

const setStorage = <T>(key: string, data: T[]): void => {
  localStorage.setItem(key, JSON.stringify(data));
};

const generateId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

// ============= AUDIT LOGS (Portaria 671) =============

export const createAuditLog = (log: Omit<AuditLog, 'id' | 'timestamp'>): AuditLog => {
  const logs = getStorage<AuditLog>(STORAGE_KEYS.AUDIT_LOGS);
  const newLog: AuditLog = {
    ...log,
    id: generateId(),
    timestamp: new Date().toISOString(),
  };
  logs.push(newLog);
  setStorage(STORAGE_KEYS.AUDIT_LOGS, logs);
  return newLog;
};

export const getAuditLogs = (entityType?: string, entityId?: string): AuditLog[] => {
  let logs = getStorage<AuditLog>(STORAGE_KEYS.AUDIT_LOGS);
  if (entityType) {
    logs = logs.filter(l => l.entity_type === entityType);
  }
  if (entityId) {
    logs = logs.filter(l => l.entity_id === entityId);
  }
  return logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
};

// ============= EMPLOYEES =============

export const getEmployees = (): Employee[] => {
  return getStorage<Employee>(STORAGE_KEYS.EMPLOYEES);
};

export const getEmployeeById = (id: string): Employee | undefined => {
  return getEmployees().find(e => e.id === id);
};

export const getEmployeeByMatricula = (matricula: string): Employee | undefined => {
  return getEmployees().find(e => e.matricula === matricula);
};

export const getEmployeeByCPF = (cpf: string): Employee | undefined => {
  const cleanCPF = cpf.replace(/\D/g, '');
  return getEmployees().find(e => e.cpf.replace(/\D/g, '') === cleanCPF);
};

export const createEmployee = (data: Omit<Employee, 'id' | 'created_at' | 'updated_at'>): Employee => {
  const employees = getEmployees();
  const newEmployee: Employee = {
    ...data,
    id: generateId(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  employees.push(newEmployee);
  setStorage(STORAGE_KEYS.EMPLOYEES, employees);
  return newEmployee;
};

export const updateEmployee = (id: string, data: Partial<Employee>): Employee | null => {
  const employees = getEmployees();
  const index = employees.findIndex(e => e.id === id);
  if (index === -1) return null;
  
  employees[index] = {
    ...employees[index],
    ...data,
    updated_at: new Date().toISOString()
  };
  setStorage(STORAGE_KEYS.EMPLOYEES, employees);
  return employees[index];
};

export const deleteEmployee = (id: string): boolean => {
  const employees = getEmployees();
  const filtered = employees.filter(e => e.id !== id);
  if (filtered.length === employees.length) return false;
  setStorage(STORAGE_KEYS.EMPLOYEES, filtered);
  return true;
};

// ============= COMPANIES =============

export const getCompanies = (): Company[] => {
  return getStorage<Company>(STORAGE_KEYS.COMPANIES);
};

export const getCompanyById = (id: string): Company | undefined => {
  return getCompanies().find(c => c.id === id);
};

export const createCompany = (data: Omit<Company, 'id' | 'created_at'>): Company => {
  const companies = getCompanies();
  const newCompany: Company = {
    ...data,
    id: generateId(),
    created_at: new Date().toISOString()
  };
  companies.push(newCompany);
  setStorage(STORAGE_KEYS.COMPANIES, companies);
  return newCompany;
};

export const updateCompany = (id: string, data: Partial<Company>): Company | null => {
  const companies = getCompanies();
  const index = companies.findIndex(c => c.id === id);
  if (index === -1) return null;
  
  companies[index] = {
    ...companies[index],
    ...data
  };
  setStorage(STORAGE_KEYS.COMPANIES, companies);
  return companies[index];
};

export const deleteCompany = (id: string): boolean => {
  const companies = getCompanies();
  const filtered = companies.filter(c => c.id !== id);
  if (filtered.length === companies.length) return false;
  setStorage(STORAGE_KEYS.COMPANIES, filtered);
  return true;
};

// ============= SCHEDULES =============

export const getSchedules = (): Schedule[] => {
  return getStorage<Schedule>(STORAGE_KEYS.SCHEDULES);
};

// ============= DEPARTAMENTOS =============

const DEPARTAMENTOS_KEY = 'pontoweb_departamentos';
const FUNCOES_KEY = 'pontoweb_funcoes';

export const getDepartamentos = (): string[] => {
  // Primeiro, lê do localStorage dos departamentos cadastrados
  const stored = localStorage.getItem(DEPARTAMENTOS_KEY);
  if (stored) {
    const depts = JSON.parse(stored) as { descricao: string }[];
    return depts.map(d => d.descricao).sort();
  }
  
  // Fallback: lê dos funcionários + padrões
  const employees = getEmployees();
  const deptSet = new Set<string>();
  employees.forEach(e => {
    if (e.departamento) deptSet.add(e.departamento);
  });
  ['ADMINISTRATIVO', 'INDUSTRIAL', 'COMERCIAL', 'RECURSOS HUMANOS', 'FINANCEIRO', 'RESIDENCIAL'].forEach(d => deptSet.add(d));
  return Array.from(deptSet).sort();
};

// ============= FUNÇÕES =============

export const getFuncoes = (): string[] => {
  // Primeiro, lê do localStorage das funções cadastradas
  const stored = localStorage.getItem(FUNCOES_KEY);
  if (stored) {
    const funcoes = JSON.parse(stored) as { descricao: string }[];
    return funcoes.map(f => f.descricao).sort();
  }
  
  // Fallback: lê dos funcionários + padrões
  const employees = getEmployees();
  const funcSet = new Set<string>();
  employees.forEach(e => {
    if (e.funcao) funcSet.add(e.funcao);
  });
  [
    'ALIMENTADOR DE LINHA PRODUÇÃO',
    'ATENDENTE DE LAVANDERIA',
    'AUXILIAR DE LAVANDERIA',
    'ENCARREGADO GERAL LAVANDERIA',
    'GERENTE DE PRODUÇÃO',
    'GERENTE GERAL',
    'MOTORISTA',
    'OPERADOR DE CALDEIRA',
    'OPERADOR DE LAVANDERIA',
    'PASSADOR(EIRA)',
  ].forEach(f => funcSet.add(f));
  return Array.from(funcSet).sort();
};

export const getScheduleById = (id: string): Schedule | undefined => {
  return getSchedules().find(s => s.id === id);
};

export const createSchedule = (data: Omit<Schedule, 'id' | 'created_at'>): Schedule => {
  const schedules = getSchedules();
  const newSchedule: Schedule = {
    ...data,
    id: generateId(),
    created_at: new Date().toISOString()
  };
  schedules.push(newSchedule);
  setStorage(STORAGE_KEYS.SCHEDULES, schedules);
  return newSchedule;
};

/**
 * Retorna ou cria um horário mensal padrão para uso na Escala Mensal.
 * Necessário para salvar tipos de dia quando não existe nenhum horário MENSAL cadastrado.
 * @deprecated Use getOrCreateMonthlyScheduleForCompany para suportar múltiplas empresas
 */
export const getOrCreateMonthlySchedule = (): Schedule => {
  const schedules = getSchedules();
  const monthly = schedules.find(s => s.tipo === 'MENSAL');
  
  if (monthly) return monthly;
  
  // Encontrar o próximo número disponível
  const maxNumero = schedules.reduce((max, s) => {
    const num = typeof s.numero === 'string' ? parseInt(s.numero, 10) : s.numero;
    return Math.max(max, isNaN(num) ? 0 : num);
  }, 0);
  
  // Criar novo horário mensal padrão
  return createSchedule({
    numero: String(maxNumero + 1),
    descricao: 'ESCALA MENSAL PADRÃO',
    tipo: 'MENSAL',
    desativado: false,
    config: {
      tipos_dia: [],
      escala_padrao: Array(31).fill(''),
    },
  });
};

/**
 * Retorna ou cria um horário mensal para uma empresa específica.
 * Cada empresa pode ter múltiplas escalas mensais independentes.
 */
export const getOrCreateMonthlyScheduleForCompany = (empresaId: string, nome?: string): Schedule => {
  const schedules = getSchedules();
  
  // Buscar horário mensal existente para esta empresa
  const existing = schedules.find(s => 
    s.tipo === 'MENSAL' && s.empresa_id === empresaId
  );
  
  if (existing) return existing;
  
  // Buscar o nome da empresa
  const company = getCompanyById(empresaId);
  const descricao = nome || `ESCALA MENSAL - ${company?.nome || 'EMPRESA'}`;
  
  // Encontrar o próximo número disponível
  const maxNumero = schedules.reduce((max, s) => {
    const num = typeof s.numero === 'string' ? parseInt(s.numero, 10) : s.numero;
    return Math.max(max, isNaN(num) ? 0 : num);
  }, 0);
  
  // Criar novo horário mensal para esta empresa
  return createSchedule({
    numero: String(maxNumero + 1),
    descricao,
    tipo: 'MENSAL',
    empresa_id: empresaId,
    desativado: false,
    config: {
      tipos_dia: [],
      escala_padrao: Array(31).fill(''),
    },
  });
};

/**
 * Retorna todos os horários mensais de uma empresa específica.
 */
export const getMonthlySchedulesForCompany = (empresaId: string): Schedule[] => {
  return getSchedules().filter(s => 
    s.tipo === 'MENSAL' && s.empresa_id === empresaId
  );
};

/**
 * Cria uma nova escala mensal adicional para uma empresa.
 */
export const createMonthlyScheduleForCompany = (empresaId: string, nome: string): Schedule => {
  const schedules = getSchedules();
  const company = getCompanyById(empresaId);
  
  // Encontrar o próximo número disponível
  const maxNumero = schedules.reduce((max, s) => {
    const num = typeof s.numero === 'string' ? parseInt(s.numero, 10) : s.numero;
    return Math.max(max, isNaN(num) ? 0 : num);
  }, 0);
  
  return createSchedule({
    numero: String(maxNumero + 1),
    descricao: nome || `ESCALA MENSAL - ${company?.nome || 'EMPRESA'}`,
    tipo: 'MENSAL',
    empresa_id: empresaId,
    desativado: false,
    config: {
      tipos_dia: [],
      escala_padrao: Array(31).fill(''),
    },
  });
};

export const updateSchedule = (id: string, data: Partial<Schedule>): Schedule | null => {
  const schedules = getSchedules();
  const index = schedules.findIndex(s => s.id === id);
  if (index === -1) return null;
  
  schedules[index] = {
    ...schedules[index],
    ...data
  };
  setStorage(STORAGE_KEYS.SCHEDULES, schedules);
  return schedules[index];
};

export const deleteSchedule = (id: string): boolean => {
  const schedules = getSchedules();
  const filtered = schedules.filter(s => s.id !== id);
  if (filtered.length === schedules.length) return false;
  setStorage(STORAGE_KEYS.SCHEDULES, filtered);
  return true;
};

// ============= PUNCHES =============

export const getPunches = (): Punch[] => {
  return getStorage<Punch>(STORAGE_KEYS.PUNCHES);
};

export const getPunchesByEmployee = (employeeId: string, startDate?: string, endDate?: string): Punch[] => {
  let punches = getPunches().filter(p => p.employee_id === employeeId);
  
  if (startDate) {
    punches = punches.filter(p => p.timestamp >= startDate);
  }
  if (endDate) {
    punches = punches.filter(p => p.timestamp <= endDate);
  }
  
  return punches.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
};

export const getTodayPunchesByEmployee = (employeeId: string): Punch[] => {
  const today = new Date().toISOString().split('T')[0];
  return getPunchesByEmployee(employeeId).filter(p => 
    p.timestamp.startsWith(today)
  );
};

export const createPunch = async (data: {
  employee_id: string;
  type: Punch['type'];
  lat?: number;
  lng?: number;
  foto_base64?: string;
  device_id?: string;
}): Promise<Punch> => {
  const punches = getPunches();
  const timestamp = new Date().toISOString();
  
  // Gera hash de integridade
  const hashData = `${data.employee_id}|${timestamp}|${data.type}|${data.lat || ''}|${data.lng || ''}`;
  const hash = await generatePunchHash(hashData);
  
  const newPunch: Punch = {
    id: generateId(),
    employee_id: data.employee_id,
    timestamp,
    type: data.type,
    lat: data.lat,
    lng: data.lng,
    hash,
    foto_base64: data.foto_base64,
    synced: true, // No modo local, já está "sincronizado"
    device_id: data.device_id,
    created_at: timestamp
  };
  
  punches.push(newPunch);
  setStorage(STORAGE_KEYS.PUNCHES, punches);
  return newPunch;
};

// ============= HOLIDAYS =============

export const getHolidays = (year?: number): Holiday[] => {
  const holidays = getStorage<Holiday>(STORAGE_KEYS.HOLIDAYS);
  if (!year) return holidays;
  return holidays.filter(h => h.data.startsWith(year.toString()));
};

export const isHoliday = (date: string, empresaId?: string): Holiday | undefined => {
  const holidays = getHolidays();
  return holidays.find(h => 
    h.data === date && (!h.empresa_id || h.empresa_id === empresaId)
  );
};

export const createHoliday = (data: Omit<Holiday, 'id'>): Holiday => {
  const holidays = getHolidays();
  const newHoliday: Holiday = {
    ...data,
    id: generateId()
  };
  holidays.push(newHoliday);
  setStorage(STORAGE_KEYS.HOLIDAYS, holidays);
  return newHoliday;
};

export const updateHoliday = (id: string, data: Partial<Holiday>): Holiday | null => {
  const holidays = getHolidays();
  const index = holidays.findIndex(h => h.id === id);
  if (index === -1) return null;
  
  holidays[index] = { ...holidays[index], ...data };
  setStorage(STORAGE_KEYS.HOLIDAYS, holidays);
  return holidays[index];
};

export const deleteHoliday = (id: string): boolean => {
  const holidays = getHolidays();
  const filtered = holidays.filter(h => h.id !== id);
  if (filtered.length === holidays.length) return false;
  setStorage(STORAGE_KEYS.HOLIDAYS, filtered);
  return true;
};

// ============= EXTRA CONFIG =============

export const getExtraConfig = (): ExtraConfig => {
  const config = localStorage.getItem(STORAGE_KEYS.EXTRA_CONFIG);
  return config ? JSON.parse(config) : defaultExtraConfig;
};

export const saveExtraConfig = (config: ExtraConfig): void => {
  localStorage.setItem(STORAGE_KEYS.EXTRA_CONFIG, JSON.stringify(config));
};

// ============= ESCALAS MENSAIS =============

export const getEscalasMensais = (ano?: number, mes?: number): EscalaMensal[] => {
  let escalas = getStorage<EscalaMensal>(STORAGE_KEYS.ESCALAS_MENSAIS);
  if (ano) {
    escalas = escalas.filter(e => e.ano === ano);
  }
  if (mes) {
    escalas = escalas.filter(e => e.mes === mes);
  }
  return escalas;
};

export const getEscalaMensal = (employeeId: string, ano: number, mes: number): EscalaMensal | undefined => {
  return getEscalasMensais(ano, mes).find(e => e.employee_id === employeeId);
};

export const createEscalaMensal = (data: Omit<EscalaMensal, 'id' | 'created_at' | 'updated_at'>): EscalaMensal => {
  const escalas = getEscalasMensais();
  const newEscala: EscalaMensal = {
    ...data,
    id: generateId(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  escalas.push(newEscala);
  setStorage(STORAGE_KEYS.ESCALAS_MENSAIS, escalas);
  return newEscala;
};

export const updateEscalaMensal = (id: string, data: Partial<EscalaMensal>): EscalaMensal | null => {
  const escalas = getEscalasMensais();
  const index = escalas.findIndex(e => e.id === id);
  if (index === -1) return null;
  
  escalas[index] = {
    ...escalas[index],
    ...data,
    updated_at: new Date().toISOString(),
  };
  setStorage(STORAGE_KEYS.ESCALAS_MENSAIS, escalas);
  return escalas[index];
};

export const gerarEscalaMensalFromPadrao = (
  employeeId: string, 
  horarioId: string, 
  ano: number, 
  mes: number
): EscalaMensal | null => {
  const schedule = getScheduleById(horarioId);
  if (!schedule || !isScheduleMonthlyConfig(schedule.config)) return null;
  
  // Verifica se já existe
  const existente = getEscalaMensal(employeeId, ano, mes);
  if (existente) return existente;
  
  return createEscalaMensal({
    employee_id: employeeId,
    horario_id: horarioId,
    ano,
    mes,
    dias: [...schedule.config.escala_padrao],
  });
};

// ============= LOCK PUNCH (Portaria 671 - Imutabilidade) =============

/**
 * Marca uma batida como imutável (período fechado)
 * Conforme Portaria 671 - registros não podem ser alterados após fechamento
 */
export const lockPunch = (id: string): boolean => {
  const punches = getPunches();
  const index = punches.findIndex(p => p.id === id);
  if (index === -1) return false;
  
  const punch = punches[index];
  if (punch.locked) return true; // Já está travado
  
  punches[index] = {
    ...punch,
    locked: true,
    locked_at: new Date().toISOString(),
  };
  
  setStorage(STORAGE_KEYS.PUNCHES, punches);
  
  createAuditLog({
    action: 'LOCK_PUNCH',
    entity_type: 'punch',
    entity_id: id,
    details: { reason: 'Período fechado', timestamp: punch.timestamp },
  });
  
  return true;
};

/**
 * Trava todas as batidas de um período
 */
export const lockPunchesForPeriod = (
  employeeId: string,
  startDate: string,
  endDate: string
): number => {
  const punches = getPunches().filter(p => 
    p.employee_id === employeeId &&
    p.timestamp >= startDate &&
    p.timestamp <= endDate &&
    !p.locked
  );
  
  let locked = 0;
  punches.forEach(p => {
    if (lockPunch(p.id)) locked++;
  });
  
  return locked;
};

// ============= TIMECARD EDITS (Persistência de Edições Manuais) =============

/**
 * Obtém as edições manuais de um cartão ponto específico
 */
export const getTimecardEdits = (
  employeeId: string,
  year: number,
  month: number
): TimecardEdits | null => {
  const allEdits = getStorage<TimecardEdits>(STORAGE_KEYS.TIMECARD_EDITS);
  return allEdits.find(e => 
    e.employee_id === employeeId && 
    e.year === year && 
    e.month === month
  ) || null;
};

/**
 * Salva as edições manuais de um cartão ponto
 * Propaga automaticamente para timecardService e relatórios
 */
export const saveTimecardEdits = (edits: TimecardEdits): void => {
  const allEdits = getStorage<TimecardEdits>(STORAGE_KEYS.TIMECARD_EDITS);
  const index = allEdits.findIndex(e => 
    e.employee_id === edits.employee_id && 
    e.year === edits.year && 
    e.month === edits.month
  );
  
  const updatedEdits = { ...edits, updatedAt: new Date().toISOString() };
  
  if (index >= 0) {
    allEdits[index] = updatedEdits;
  } else {
    allEdits.push(updatedEdits);
  }
  
  setStorage(STORAGE_KEYS.TIMECARD_EDITS, allEdits);
  
  // Criar log de auditoria
  createAuditLog({
    action: index >= 0 ? 'UPDATE_TIMECARD_EDIT' : 'CREATE_TIMECARD_EDIT',
    entity_type: 'timecard_edit',
    entity_id: `${edits.employee_id}_${edits.year}_${edits.month}`,
    details: { 
      manualEditsCount: edits.manualEdits.length,
      flagOverridesCount: edits.flagOverrides.length,
      justificativasCount: edits.justificativas.length,
    },
  });
};

/**
 * Remove todas as edições manuais de um cartão ponto
 */
export const deleteTimecardEdits = (
  employeeId: string,
  year: number,
  month: number
): boolean => {
  const allEdits = getStorage<TimecardEdits>(STORAGE_KEYS.TIMECARD_EDITS);
  const filtered = allEdits.filter(e => 
    !(e.employee_id === employeeId && e.year === year && e.month === month)
  );
  
  if (filtered.length === allEdits.length) return false;
  
  setStorage(STORAGE_KEYS.TIMECARD_EDITS, filtered);
  
  createAuditLog({
    action: 'DELETE_TIMECARD_EDIT',
    entity_type: 'timecard_edit',
    entity_id: `${employeeId}_${year}_${month}`,
    details: {},
  });
  
  return true;
};

// ============= ASSINATURAS DIGITAIS =============

export const getAssinaturas = (): AssinaturaEspelho[] => {
  return getStorage<AssinaturaEspelho>(STORAGE_KEYS.ASSINATURAS);
};

export const getAssinatura = (
  employeeId: string,
  ano: number,
  mes: number
): AssinaturaEspelho | undefined => {
  return getAssinaturas().find(a => 
    a.employee_id === employeeId && a.ano === ano && a.mes === mes
  );
};

export const createAssinatura = (data: {
  employee_id: string;
  ano: number;
  mes: number;
  hash: string;
  assinatura_base64?: string;
  ip?: string;
}): AssinaturaEspelho => {
  const assinaturas = getAssinaturas();
  
  // Remove assinatura anterior se existir
  const filtered = assinaturas.filter(a => 
    !(a.employee_id === data.employee_id && a.ano === data.ano && a.mes === data.mes)
  );
  
  const newAssinatura: AssinaturaEspelho = {
    id: generateId(),
    employee_id: data.employee_id,
    ano: data.ano,
    mes: data.mes,
    hash: data.hash,
    assinatura_base64: data.assinatura_base64,
    timestamp: new Date().toISOString(),
    ip: data.ip,
  };
  
  filtered.push(newAssinatura);
  setStorage(STORAGE_KEYS.ASSINATURAS, filtered);
  
  // Travar batidas do período
  const startDate = `${data.ano}-${String(data.mes).padStart(2, '0')}-01`;
  const endDate = `${data.ano}-${String(data.mes).padStart(2, '0')}-31`;
  lockPunchesForPeriod(data.employee_id, startDate, endDate);
  
  createAuditLog({
    action: 'SIGN_TIMECARD',
    entity_type: 'assinatura',
    entity_id: newAssinatura.id,
    details: { 
      employee_id: data.employee_id,
      periodo: `${data.mes}/${data.ano}`,
      hash: data.hash,
    },
  });
  
  return newAssinatura;
};

// ============= SEED DATA =============

export const seedDemoData = (): void => {
  // Verifica se já tem dados
  if (getEmployees().length > 0) return;
  
  // Cria empresa demo completa (conforme Secullum)
  const company = createCompany({
    nome: 'Empresa Demonstração LTDA',
    tipo_documento: 'CNPJ',
    cnpj: '12.345.678/0001-90',
    inscricao: 'ISENTO',
    endereco: 'Rua das Flores, 123',
    bairro: 'Centro',
    cidade: 'São Paulo',
    cep: '01234-567',
    estado: 'SP',
    pais: 'Brasil',
    telefone: '(11) 3456-7890',
    responsavel_nome: 'João da Silva',
    responsavel_cargo: 'Diretor Administrativo',
    responsavel_email: 'joao@empresa.com.br',
    rep_c: false,
    rep_a: false,
    rep_p: true,
    rep_config: {
      permitir_foto: true,
      permitir_geolocalizacao: true,
      tolerancia_minutos: 10
    }
  });
  
  // Cria horário padrão
  const schedule = createSchedule({
    numero: '1',
    descricao: 'HORARIO - 08:00 as 18:00',
    tipo: 'SEMANAL',
    desativado: false,
    config: {
      dias: [
        { dia: 1, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
        { dia: 2, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
        { dia: 3, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
        { dia: 4, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
        { dia: 5, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '17:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '08:00', is_extra: false },
        { dia: 6, entrada1: '', saida1: '', entrada2: '', saida2: '', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: false, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '00:00', is_extra: true },
        { dia: 0, entrada1: '', saida1: '', entrada2: '', saida2: '', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: false, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '00:00', is_extra: true },
      ]
    }
  });
  
  // Cria funcionários demo
  createEmployee({
    nome: 'João Silva',
    cpf: '123.456.789-00',
    matricula: '001',
    empresa_id: company.id,
    horario_id: schedule.id,
    departamento: 'Administrativo',
    facial_enabled: true,
    ativo: true
  });
  
  createEmployee({
    nome: 'Maria Santos',
    cpf: '987.654.321-00',
    matricula: '002',
    empresa_id: company.id,
    horario_id: schedule.id,
    departamento: 'Financeiro',
    facial_enabled: true,
    ativo: true
  });
  
  createEmployee({
    nome: 'Pedro Oliveira',
    cpf: '456.789.123-00',
    matricula: '003',
    empresa_id: company.id,
    horario_id: schedule.id,
    departamento: 'Operacional',
    facial_enabled: false,
    ativo: true
  });
  
  // Cria feriados nacionais
  const year = new Date().getFullYear();
  const feriados = [
    { data: `${year}-01-01`, descricao: 'Confraternização Universal' },
    { data: `${year}-04-21`, descricao: 'Tiradentes' },
    { data: `${year}-05-01`, descricao: 'Dia do Trabalho' },
    { data: `${year}-09-07`, descricao: 'Independência do Brasil' },
    { data: `${year}-10-12`, descricao: 'Nossa Senhora Aparecida' },
    { data: `${year}-11-02`, descricao: 'Finados' },
    { data: `${year}-11-15`, descricao: 'Proclamação da República' },
    { data: `${year}-12-25`, descricao: 'Natal' }
  ];
  
  feriados.forEach(f => createHoliday(f));
  
  console.log('📦 Dados de demonstração criados com sucesso!');
};

/**
 * Cadastra os funcionários fornecidos pelo usuário
 */
export const seedFuncionariosCliente = (): { created: number; skipped: number } => {
  // Buscar ou criar empresa e horário
  let companies = getCompanies();
  let schedules = getSchedules();
  
  // Se não tem empresa, criar uma
  if (companies.length === 0) {
    const company = createCompany({
      nome: 'Minha Empresa LTDA',
      tipo_documento: 'CNPJ',
      cnpj: '00.000.000/0001-00',
      inscricao: 'ISENTO',
      endereco: 'Endereço a definir',
      bairro: 'Centro',
      cidade: 'Cidade',
      cep: '00000-000',
      estado: 'SP',
      pais: 'Brasil',
      responsavel_nome: 'Responsável',
      responsavel_cargo: 'Diretor',
      rep_c: false,
      rep_a: false,
      rep_p: true,
      rep_config: {
        permitir_foto: true,
        permitir_geolocalizacao: true,
        tolerancia_minutos: 10
      }
    });
    companies = [company];
  }
  
  // Se não tem horário, criar um
  if (schedules.length === 0) {
    const schedule = createSchedule({
      numero: '1',
      descricao: 'HORARIO PADRÃO',
      tipo: 'SEMANAL',
      desativado: false,
      config: {
        dias: [
          { dia: 1, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
          { dia: 2, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
          { dia: 3, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
          { dia: 4, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '18:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '09:00', is_extra: false },
          { dia: 5, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '17:00', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: true, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '08:00', is_extra: false },
          { dia: 6, entrada1: '', saida1: '', entrada2: '', saida2: '', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: false, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '00:00', is_extra: true },
          { dia: 0, entrada1: '', saida1: '', entrada2: '', saida2: '', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: false, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '00:00', is_extra: true },
        ]
      }
    });
    schedules = [schedule];
  }
  
  const empresa = companies[0];
  const horario = schedules[0];
  
  // Lista de funcionários fornecidos
  const funcionarios = [
    { nome: 'ADEMIR APARECIDO DOS SANTOS', numero_folha: '72', numero_identificador: '72', cpf: '290.683.778-41', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ADJANIA ALVES CARVALHO', numero_folha: '136', numero_identificador: '136', cpf: '304.701.798-05', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ADRIANA DE JESUS SOARES DOS SANTOS', numero_folha: '20', numero_identificador: '20', cpf: '456.423.608-33', pis_pasep: '', departamento: 'RESIDENCIAL' },
    { nome: 'ADRIANA PAULA DA SILVA', numero_folha: '1000', numero_identificador: '1000', cpf: '184.017.108-12', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ALESSANDRA R.SANTOS ZANON', numero_folha: '106', numero_identificador: '106', cpf: '330.162.658-00', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ANA FLAVIA DE ARRUDA ROSA', numero_folha: '12', numero_identificador: '12', cpf: '144.847.668-25', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ANDRÉIA DA SILVA BATISTA', numero_folha: '5', numero_identificador: '5', cpf: '278.760.418-84', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'DAIANE PLACEDINO DE OLIVEIRA DUARTE', numero_folha: '130', numero_identificador: '130', cpf: '386.721.018-71', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'DANIELA GONCALVES VIEIRA', numero_folha: '99', numero_identificador: '99', cpf: '536.400.188-18', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'DAVI DE MORAES', numero_folha: '61', numero_identificador: '61', cpf: '144.942.318-35', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'EDILEIA IVONETE DE OLIVEIRA', numero_folha: '22', numero_identificador: '22', cpf: '197.361.788-97', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ELISANGELA DA C. VICENCOTTO', numero_folha: '109', numero_identificador: '109', cpf: '360.318.328-28', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ELISANGELA DA SILVA EPIFÂNIO', numero_folha: '114', numero_identificador: '114', cpf: '149.694.018-02', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ELIZABETE DA CONCEIÇÃO GOMES', numero_folha: '138', numero_identificador: '138', cpf: '377.646.258-25', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'ELLIENAY DOS SANTOS TAVARES', numero_folha: '112', numero_identificador: '112', cpf: '423.256.808-51', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'FERNANDA DA SILVA SANTOS', numero_folha: '104', numero_identificador: '104', cpf: '505.855.448-83', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'FLAVIA ALMEIDA SILVA', numero_folha: '78', numero_identificador: '78', cpf: '563.829.758-85', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'IRENE SOUZA BARBOSA', numero_folha: '74', numero_identificador: '74', cpf: '008.888.975-02', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'JENIFFER THAIS URBANSKI RIBEIRO', numero_folha: '3000', numero_identificador: '3000', cpf: '451.681.298-38', pis_pasep: '', departamento: 'RESIDENCIAL' },
    { nome: 'JESSICA CAROLINA GOMES DOS SANTOS', numero_folha: '131', numero_identificador: '131', cpf: '419.900.608-70', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'JESSICA SILVA DE MENEZES', numero_folha: '10', numero_identificador: '10', cpf: '234.396.818-74', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'JULIA VIANA DOS SANTOS', numero_folha: '16', numero_identificador: '16', cpf: '325.571.998-42', pis_pasep: '', departamento: 'RESIDENCIAL' },
    { nome: 'JUSSARA VIANA RAMOS DE ASSUNÇÃO', numero_folha: '91', numero_identificador: '91', cpf: '330.625.738-99', pis_pasep: '', departamento: 'RESIDENCIAL' },
    { nome: 'KELLY CRISTINA DA SILVA GOMES', numero_folha: '125', numero_identificador: '125', cpf: '464.418.208-70', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'LUZIANE DA CRUZ FRANCA', numero_folha: '123', numero_identificador: '123', cpf: '921.435.205-49', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'MARCIA APARECIDA BENEDITO', numero_folha: '8', numero_identificador: '8', cpf: '198.207.818-92', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'MARIA DAS GRAÇAS GADELHA SOARES', numero_folha: '80', numero_identificador: '80', cpf: '316.120.018-74', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'MARIA DE FATIMA DOS SANTOS', numero_folha: '77', numero_identificador: '77', cpf: '422.161.248-77', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'MARIA DE FATIMA S.RIGOLINO', numero_folha: '120', numero_identificador: '120', cpf: '280.491.498-46', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'RAQUEL VIEIRA SILVA', numero_folha: '52', numero_identificador: '52', cpf: '393.837.948-01', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'RENATA DOS SANTOS SAVIOLI', numero_folha: '113', numero_identificador: '113', cpf: '236.966.518-18', pis_pasep: '', departamento: 'INDUSTRIAL' },
    { nome: 'TALISSA LUISA HERNANDES LOMBARDI', numero_folha: '2000', numero_identificador: '2000', cpf: '492.155.858-26', pis_pasep: '', departamento: 'RESIDENCIAL' },
  ];
  
  let created = 0;
  let skipped = 0;
  
  // Verificar CPFs existentes para evitar duplicatas
  const existingEmployees = getEmployees();
  const existingCPFs = new Set(existingEmployees.map(e => e.cpf.replace(/\D/g, '')));
  
  funcionarios.forEach((func, index) => {
    const cpfClean = func.cpf.replace(/\D/g, '');
    
    if (existingCPFs.has(cpfClean)) {
      skipped++;
      return;
    }
    
    createEmployee({
      nome: func.nome,
      cpf: func.cpf,
      numero_folha: func.numero_folha,
      numero_identificador: func.numero_identificador,
      pis_pasep: func.pis_pasep,
      matricula: func.numero_folha,
      empresa_id: empresa.id,
      horario_id: horario.id,
      departamento: func.departamento,
      facial_enabled: false,
      ativo: true
    });
    
    created++;
    existingCPFs.add(cpfClean);
  });
  
  console.log(`✅ Funcionários cadastrados: ${created} | Ignorados (duplicatas): ${skipped}`);
  return { created, skipped };
};

// ============= SEED PUNCHES FOR ADEMIR (TEST DATA) =============

/**
 * Popula batidas de teste para o funcionário Ademir em janeiro/2026
 * Simula diversos cenários: normal, extra, atraso, falta, sábado/domingo
 */
export const seedPunchesForAdemir = (): number => {
  // Buscar Ademir pelo CPF
  const ademir = getEmployeeByCPF('290.683.778-41');
  if (!ademir) {
    console.error('❌ Funcionário Ademir não encontrado');
    return 0;
  }
  
  const punches = getPunches();
  const year = 2026;
  const month = 1; // Janeiro
  
  // Limpar batidas anteriores do Ademir em janeiro/2026
  const filtered = punches.filter(p => 
    !(p.employee_id === ademir.id && 
      p.timestamp.startsWith(`${year}-${String(month).padStart(2, '0')}`))
  );
  
  // Definir batidas de teste ALINHADAS com a escala mensal do Ademir:
  // Folga: 01, 02, 09, 10, 11, 18, 19, 26, 27, 28
  // Trabalho: 03, 04, 05, 06, 07, 08, 12, 13, 14, 15, 16, 17, 20, 21, 22, 23, 24, 25, 29, 30, 31
  const testPunches: { day: string; times: string[]; comment?: string }[] = [
    // === Dias de TRABALHO (D) conforme escala ===
    // 03/01 (Sex) - Normal
    { day: '03', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 04/01 (Sáb) - Trabalho conforme escala
    { day: '04', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 05/01 (Dom) - Trabalho conforme escala
    { day: '05', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 06/01 (Seg) - Atraso 30min
    { day: '06', times: ['08:30', '12:00', '13:00', '17:48'], comment: 'Atraso 30min' },
    // 07/01 (Ter) - Saída antecipada
    { day: '07', times: ['08:00', '12:00', '13:00', '16:30'], comment: 'Saída antecipada' },
    // 08/01 (Qua) - Normal com hora extra
    { day: '08', times: ['07:00', '12:00', '13:00', '20:00'], comment: 'Hora extra' },
    // 09-11 são FOLGA - sem batidas
    // 12/01 (Dom) - Trabalho conforme escala
    { day: '12', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 13/01 (Seg) - Normal
    { day: '13', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 14/01 (Ter) - Falta Total (sem batidas para simular falta)
    // 15/01 (Qua) - Hora Extra grande
    { day: '15', times: ['06:00', '12:00', '13:00', '21:00'], comment: 'Extra grande' },
    // 16/01 (Qui) - Normal
    { day: '16', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 17/01 (Sex) - Normal
    { day: '17', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 18-19 são FOLGA - sem batidas
    // 20/01 (Seg) - Normal
    { day: '20', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 21/01 (Ter) - Hora Extra
    { day: '21', times: ['07:00', '12:00', '13:00', '19:30'], comment: 'Hora extra' },
    // 22/01 (Qua) - Normal
    { day: '22', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 23/01 (Qui) - Normal
    { day: '23', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 24/01 (Sex) - Normal
    { day: '24', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 25/01 (Sáb) - Trabalho conforme escala
    { day: '25', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
    // 26-28 são FOLGA - sem batidas
    // 29/01 (Qua) - Normal (data atual do sistema)
    { day: '29', times: ['08:00', '12:00', '13:00', '17:48'], comment: 'Dia de trabalho' },
  ];
  
  let count = 0;
  testPunches.forEach(({ day, times }) => {
    times.forEach((time, idx) => {
      const timestamp = `${year}-${String(month).padStart(2, '0')}-${day}T${time}:00`;
      const type = idx % 2 === 0 ? 'ENTRADA' : 'SAIDA';
      
      filtered.push({
        id: `test-${ademir.id}-${day}-${idx}`,
        employee_id: ademir.id,
        timestamp,
        type,
        hash: `hash-${day}-${time.replace(':', '')}`,
        synced: true,
        created_at: timestamp
      });
      count++;
    });
  });
  
  setStorage(STORAGE_KEYS.PUNCHES, filtered);
  console.log(`✅ ${count} batidas criadas para Ademir (CPF: 290.683.778-41) em janeiro/2026`);
  console.log('📋 Cenários: Normal, Extra, Atraso, Falta, Sábado/Domingo');
  return count;
};

// ============= ENSURE DEFAULT TIPOS DIA =============

/**
 * Garante que os tipos de dia padrão D (Trabalho) e F (Folga) existam no schedule mensal
 */
export const ensureDefaultTiposDia = (scheduleId: string): { tipoD: TipoDia; tipoF: TipoDia } | null => {
  const schedule = getScheduleById(scheduleId);
  if (!schedule || !isScheduleMonthlyConfig(schedule.config)) {
    console.error('Schedule not found or not monthly');
    return null;
  }

  const config = schedule.config as ScheduleMonthlyConfig;
  let modified = false;
  
  // Verificar se tipo D existe
  let tipoD = config.tipos_dia.find(t => t.sigla === 'D');
  if (!tipoD) {
    tipoD = {
      id: `tipo-d-${Date.now()}`,
      sigla: 'D',
      nome: 'Dia de Trabalho',
      cor: '#4CAF50',
      entrada1: '08:00', saida1: '12:00',
      entrada2: '13:00', saida2: '17:48',
      entrada3: '', saida3: '',
      carga: '08:48',
      is_folga: false,
      is_extra: false,
      tempo_mais_menos: '',
      tolerancia_extra: 5,
      tolerancia_falta: 5,
      almoco_livre: false,
      compensado: false,
      neutro: false,
      fechamento: '0',
      somar_t: false,
    };
    config.tipos_dia.push(tipoD);
    modified = true;
  }

  // Verificar se tipo F existe
  let tipoF = config.tipos_dia.find(t => t.sigla === 'F');
  if (!tipoF) {
    tipoF = {
      id: `tipo-f-${Date.now() + 1}`,
      sigla: 'F',
      nome: 'Folga',
      cor: '#ef4444',
      entrada1: '', saida1: '',
      entrada2: '', saida2: '',
      entrada3: '', saida3: '',
      carga: '00:00',
      is_folga: true,
      is_extra: false,
      tempo_mais_menos: '',
      tolerancia_extra: 0,
      tolerancia_falta: 0,
      almoco_livre: false,
      compensado: false,
      neutro: false,
      fechamento: '0',
      somar_t: false,
    };
    config.tipos_dia.push(tipoF);
    modified = true;
  }

  if (modified) {
    updateSchedule(scheduleId, { config });
  }
  
  return { tipoD, tipoF };
};

// ============= SEED ESCALA MENSAL FOR ADEMIR =============

/**
 * Configura a escala mensal do Ademir para janeiro/2026
 * Padrão conforme imagem: F, F, D, D, D, D, D, D, F, F, F, D, D, D, D, D, D, F, F, ...
 */
export const seedEscalaMensalForAdemir = (): boolean => {
  // Buscar Ademir
  const ademir = getEmployeeByCPF('290.683.778-41');
  if (!ademir) {
    console.log('❌ Ademir não encontrado para configurar escala mensal');
    return false;
  }

  // Buscar schedule do Ademir
  let schedule = getScheduleById(ademir.horario_id);
  
  // Se não é mensal, criar um novo horário mensal para ele
  if (!schedule || schedule.tipo !== 'MENSAL') {
    console.log('📅 Criando horário MENSAL para Ademir...');
    
    const schedules = getSchedules();
    const maxNumero = schedules.reduce((max, s) => {
      const num = typeof s.numero === 'string' ? parseInt(s.numero, 10) : s.numero;
      return Math.max(max, isNaN(num) ? 0 : num);
    }, 0);
    
    schedule = createSchedule({
      numero: String(maxNumero + 1),
      descricao: 'ESCALA MENSAL - ADEMIR',
      tipo: 'MENSAL',
      desativado: false,
      config: {
        tipos_dia: [],
        escala_padrao: Array(31).fill(''),
      } as ScheduleMonthlyConfig,
    });
    
    // Atualizar funcionário com o novo horário
    updateEmployee(ademir.id, { horario_id: schedule.id });
    console.log(`✅ Horário MENSAL ${schedule.numero} criado e vinculado ao Ademir`);
  }

  // Garantir tipos de dia D e F
  const tipos = ensureDefaultTiposDia(schedule.id);
  if (!tipos) {
    console.error('❌ Falha ao criar tipos de dia');
    return false;
  }
  
  const { tipoD, tipoF } = tipos;

  // Padrão exato da imagem fornecida pelo usuário para janeiro/2026:
  // 01/jan (Qua) = F, 02/jan (Qui) = F
  // 03-08 = D (trabalho), 09-11 = F (folga), 12-17 = D, 18-19 = F, 20-25 = D, 26-28 = F, 29-31 = D
  
  const escalaPadrao = [
    tipoF.id, tipoF.id,                                           // 01, 02 = Folga
    tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id,   // 03-08 = Trabalho
    tipoF.id, tipoF.id, tipoF.id,                                 // 09-11 = Folga
    tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id,   // 12-17 = Trabalho
    tipoF.id, tipoF.id,                                           // 18-19 = Folga
    tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id,   // 20-25 = Trabalho
    tipoF.id, tipoF.id, tipoF.id,                                 // 26-28 = Folga
    tipoD.id, tipoD.id, tipoD.id,                                 // 29-31 = Trabalho
  ];

  // Buscar ou criar escala mensal
  let escala = getEscalaMensal(ademir.id, 2026, 1);
  
  if (escala) {
    updateEscalaMensal(escala.id, { dias: escalaPadrao });
    console.log('✅ Escala mensal do Ademir ATUALIZADA para janeiro/2026');
  } else {
    createEscalaMensal({
      employee_id: ademir.id,
      horario_id: schedule.id,
      ano: 2026,
      mes: 1,
      dias: escalaPadrao,
    });
    console.log('✅ Escala mensal do Ademir CRIADA para janeiro/2026');
  }

  console.log('📅 Padrão da escala: F,F,D,D,D,D,D,D,F,F,F,D,D,D,D,D,D,F,F,D,D,D,D,D,D,F,F,F,D,D,D');
  return true;
};
