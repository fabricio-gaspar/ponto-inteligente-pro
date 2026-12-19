import { Employee, Company, Schedule, Punch, Holiday, ExtraConfig, EscalaMensal, AuditLog, isScheduleMonthlyConfig, TipoDia, ScheduleMonthlyConfig, TimecardEdits } from '../types';
import { defaultExtraConfig } from './calculationEngine';
import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from './organizationScope';
import { recordSecurePunch } from './securePunchService';
import { readAllPages } from './paginatedRead';

// ============= AUDIT LOGS =============

export const createAuditLog = async (log: Omit<AuditLog, 'id' | 'timestamp'>, organizationId = requireActiveOrganizationId()): Promise<AuditLog> => {
  const { data, error } = await supabase
    .from('audit_logs')
    .insert({
      action: log.action,
      entity_type: log.entity_type,
      entity_id: log.entity_id,
      user_id: log.user_id || null,
      details: log.details as any,
      organization_id: organizationId,
    })
    .select()
    .single();
  if (error) throw error;
  return data as any;
};

export const getAuditLogs = async (entityType?: string, entityId?: string): Promise<AuditLog[]> => {
  const organizationId = requireActiveOrganizationId();
  let query = supabase.from('audit_logs').select('*')
    .eq('organization_id', organizationId)
    .order('timestamp', { ascending: false });
  if (entityType) query = query.eq('entity_type', entityType);
  if (entityId) query = query.eq('entity_id', entityId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as any[];
};

// ============= EMPLOYEES =============

export const getEmployees = async (): Promise<Employee[]> => {
  const { data, error } = await supabase.from('employees').select('*')
    .eq('organization_id', requireActiveOrganizationId()).order('nome');
  if (error) throw error;
  return (data || []) as any[];
};

export const getEmployeesLight = async (): Promise<Omit<Employee, 'foto_base64'>[]> => {
  const { data, error } = await supabase
    .from('employees')
    .select('id, nome, cpf, matricula, empresa_id, departamento, funcao, facial_enabled, ativo, horario_id, data_admissao, data_demissao, created_at, updated_at, portal_nivel, numero_folha, numero_identificador, estrutura, email, telefone, celular')
    .eq('organization_id', requireActiveOrganizationId())
    .order('nome');
  if (error) throw error;
  return (data || []) as any[];
};

export const getEmployeeById = async (id: string): Promise<Employee | undefined> => {
  const { data, error } = await supabase.from('employees').select('*')
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as any || undefined;
};

export const getEmployeeByMatricula = async (matricula: string): Promise<Employee | undefined> => {
  const { data, error } = await supabase.from('employees').select('*')
    .eq('organization_id', requireActiveOrganizationId())
    .eq('matricula', matricula).maybeSingle();
  if (error) throw error;
  return data as any || undefined;
};

export const getEmployeeByCPF = async (cpf: string): Promise<Employee | undefined> => {
  const cleanCPF = cpf.replace(/\D/g, '');
  const organizationId = requireActiveOrganizationId();
  // Try exact match first, then normalized match
  const { data, error } = await supabase.from('employees').select('*')
    .eq('organization_id', organizationId).eq('cpf', cleanCPF).maybeSingle();
  if (error) {
    // Fallback: CPF may be stored with mask, search with ilike
    const { data: allData, error: err2 } = await supabase.from('employees').select('*')
      .eq('organization_id', organizationId).ilike('cpf', `%${cleanCPF.slice(-6)}%`);
    if (err2) throw err2;
    return (allData || []).find((e: any) => e.cpf.replace(/\D/g, '') === cleanCPF) as any || undefined;
  }
  if (data) return data as any;
  // Fallback: search by last digits if stored with mask
  const { data: fallback, error: err3 } = await supabase.from('employees').select('*')
    .eq('organization_id', organizationId).ilike('cpf', `%${cleanCPF.slice(-6)}%`);
  if (err3) throw err3;
  return (fallback || []).find((e: any) => e.cpf.replace(/\D/g, '') === cleanCPF) as any || undefined;
};

export const createEmployee = async (data: Omit<Employee, 'id' | 'created_at' | 'updated_at'>): Promise<Employee> => {
  const { data: result, error } = await supabase.from('employees').insert({
    ...data,
    organization_id: requireActiveOrganizationId(),
  } as any).select().single();
  if (error) throw error;
  return result as any;
};

export const updateEmployee = async (id: string, data: Partial<Employee>): Promise<Employee | null> => {
  const { data: result, error } = await supabase.from('employees').update(data as any)
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select().single();
  if (error) throw error;
  return result as any;
};

export const deleteEmployee = async (id: string): Promise<boolean> => {
  const { error } = await supabase.from('employees').update({
    ativo: false,
    data_demissao: new Date().toISOString().slice(0, 10),
    motivo_demissao: 'Desativado pelo sistema',
  }).eq('organization_id', requireActiveOrganizationId()).eq('id', id);
  if (error) throw error;
  return true;
};

// ============= COMPANIES =============

export const getCompanies = async (): Promise<Company[]> => {
  const { data, error } = await supabase.from('companies').select('*')
    .eq('organization_id', requireActiveOrganizationId()).order('nome');
  if (error) throw error;
  return (data || []) as any[];
};

export const getCompanyById = async (id: string): Promise<Company | undefined> => {
  const { data, error } = await supabase.from('companies').select('*')
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as any || undefined;
};

export const createCompany = async (data: Omit<Company, 'id' | 'created_at'>): Promise<Company> => {
  const { data: result, error } = await supabase.from('companies').insert({
    ...data,
    organization_id: requireActiveOrganizationId(),
  } as any).select().single();
  if (error) throw error;
  return result as any;
};

export const updateCompany = async (id: string, data: Partial<Company>): Promise<Company | null> => {
  const { data: result, error } = await supabase.from('companies').update(data as any)
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select().single();
  if (error) throw error;
  return result as any;
};

export const deleteCompany = async (id: string): Promise<boolean> => {
  const { data, error } = await supabase.from('companies').update({ ativo: false })
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select('id').maybeSingle();
  if (error) throw error;
  return Boolean(data);
};

// ============= SCHEDULES =============

export const getSchedules = async (): Promise<Schedule[]> => {
  const { data, error } = await supabase.from('schedules').select('*')
    .eq('organization_id', requireActiveOrganizationId()).order('numero');
  if (error) throw error;
  return (data || []) as any[];
};

export const getScheduleById = async (id: string): Promise<Schedule | undefined> => {
  const { data, error } = await supabase.from('schedules').select('*')
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as any || undefined;
};

export const createSchedule = async (data: Omit<Schedule, 'id' | 'created_at'>): Promise<Schedule> => {
  const { data: result, error } = await supabase.from('schedules').insert({
    ...data,
    organization_id: requireActiveOrganizationId(),
  } as any).select().single();
  if (error) throw error;
  return result as any;
};

export const updateSchedule = async (id: string, data: Partial<Schedule>): Promise<Schedule | null> => {
  const { data: result, error } = await supabase.from('schedules').update(data as any)
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select().single();
  if (error) throw error;
  return result as any;
};

export const deleteSchedule = async (id: string): Promise<boolean> => {
  const { data, error } = await supabase.from('schedules').update({ desativado: true })
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select('id').maybeSingle();
  if (error) throw error;
  return Boolean(data);
};

// ============= DEPARTAMENTOS =============

export const getDepartamentos = async (): Promise<string[]> => {
  const { data, error } = await supabase.from('departments').select('descricao')
    .eq('organization_id', requireActiveOrganizationId()).order('descricao');
  if (error) throw error;
  return (data || []).map((d: any) => d.descricao);
};

// ============= FUNÇÕES =============

export const getFuncoes = async (): Promise<string[]> => {
  const { data, error } = await supabase.from('funcoes').select('descricao')
    .eq('organization_id', requireActiveOrganizationId()).order('descricao');
  if (error) throw error;
  return (data || []).map((f: any) => f.descricao);
};

// ============= MONTHLY SCHEDULE HELPERS =============

export const getOrCreateMonthlySchedule = async (): Promise<Schedule> => {
  const schedules = await getSchedules();
  const monthly = schedules.find(s => s.tipo === 'MENSAL');
  if (monthly) return monthly;
  
  const maxNumero = schedules.reduce((max, s) => {
    const num = parseInt(String(s.numero), 10);
    return Math.max(max, isNaN(num) ? 0 : num);
  }, 0);
  
  return createSchedule({
    numero: String(maxNumero + 1),
    descricao: 'ESCALA MENSAL PADRÃO',
    tipo: 'MENSAL',
    desativado: false,
    config: { tipos_dia: [], escala_padrao: Array(31).fill('') },
  });
};

export const getOrCreateMonthlyScheduleForCompany = async (empresaId: string, nome?: string): Promise<Schedule> => {
  const { data, error } = await supabase
    .from('schedules')
    .select('*')
    .eq('organization_id', requireActiveOrganizationId())
    .eq('tipo', 'MENSAL')
    .eq('empresa_id', empresaId)
    .limit(1);
  if (error) throw error;
  if (data && data.length > 0) return data[0] as any;
  
  const company = await getCompanyById(empresaId);
  const descricao = nome || `ESCALA MENSAL - ${company?.nome || 'EMPRESA'}`;
  
  const allSchedules = await getSchedules();
  const maxNumero = allSchedules.reduce((max, s) => {
    const num = parseInt(String(s.numero), 10);
    return Math.max(max, isNaN(num) ? 0 : num);
  }, 0);
  
  return createSchedule({
    numero: String(maxNumero + 1),
    descricao,
    tipo: 'MENSAL',
    empresa_id: empresaId,
    desativado: false,
    config: { tipos_dia: [], escala_padrao: Array(31).fill('') },
  });
};

export const getMonthlySchedulesForCompany = async (empresaId: string): Promise<Schedule[]> => {
  const { data, error } = await supabase
    .from('schedules')
    .select('*')
    .eq('organization_id', requireActiveOrganizationId())
    .eq('tipo', 'MENSAL')
    .eq('empresa_id', empresaId);
  if (error) throw error;
  return (data || []) as any[];
};

export const createMonthlyScheduleForCompany = async (empresaId: string, nome: string): Promise<Schedule> => {
  const company = await getCompanyById(empresaId);
  const allSchedules = await getSchedules();
  const maxNumero = allSchedules.reduce((max, s) => {
    const num = parseInt(String(s.numero), 10);
    return Math.max(max, isNaN(num) ? 0 : num);
  }, 0);
  
  return createSchedule({
    numero: String(maxNumero + 1),
    descricao: nome || `ESCALA MENSAL - ${company?.nome || 'EMPRESA'}`,
    tipo: 'MENSAL',
    empresa_id: empresaId,
    desativado: false,
    config: { tipos_dia: [], escala_padrao: Array(31).fill('') },
  });
};

// ============= PUNCHES =============

export const getPunches = async (): Promise<Punch[]> => {
  const { data, error } = await supabase.from('punches').select('*')
    .eq('organization_id', requireActiveOrganizationId())
    .order('timestamp', { ascending: false });
  if (error) throw error;
  return (data || []) as any[];
};

export const getPunchesBetween = async (
  startDate: string,
  endDate: string,
): Promise<Punch[]> => {
  const { data, error } = await supabase
    .from('punches')
    .select('id, employee_id, timestamp, type, hash, nsr, synced, locked, locked_at, device_id, lat, lng, created_at')
    .eq('organization_id', requireActiveOrganizationId())
    .eq('status', 'ATIVO')
    .gte('timestamp', `${startDate}T00:00:00`)
    .lte('timestamp', `${endDate}T23:59:59.999`)
    .order('timestamp', { ascending: true });
  if (error) throw error;
  return (data || []) as Punch[];
};

export const getTodayPunches = async (): Promise<Punch[]> => {
  const today = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('punches')
    .select('id, employee_id, timestamp, type, hash, nsr, synced, locked, locked_at, device_id, lat, lng, created_at')
    .eq('organization_id', requireActiveOrganizationId())
    .gte('timestamp', today)
    .lte('timestamp', today + 'T23:59:59')
    .order('timestamp', { ascending: false });
  if (error) throw error;
  return (data || []) as any[];
};

export const getPunchesByEmployee = async (employeeId: string, startDate?: string, endDate?: string): Promise<Punch[]> => {
  let query = supabase.from('punches').select('*')
    .eq('organization_id', requireActiveOrganizationId())
    .eq('employee_id', employeeId).eq('status', 'ATIVO').order('timestamp').order('id');
  if (startDate) query = query.gte('timestamp', startDate);
  if (endDate) {
    const endExclusive = new Date(`${endDate}T00:00:00Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    query = query.lt('timestamp', endExclusive.toISOString());
  }
  return await readAllPages((from, to) => query.range(from, to)) as unknown as Punch[];
};

export const getTodayPunchesByEmployee = async (employeeId: string): Promise<Punch[]> => {
  const today = new Date().toISOString().split('T')[0];
  return getPunchesByEmployee(employeeId, today, today);
};

export const createPunch = async (data: {
  employee_id: string;
  type: Punch['type'];
  lat?: number;
  lng?: number;
  foto_base64?: string;
  device_id?: string;
}): Promise<Punch> => {
  const result = await recordSecurePunch({
    employeeId: data.employee_id,
    type: data.type,
    latitude: data.lat,
    longitude: data.lng,
    source: data.device_id ? 'kiosk' : 'web',
  });
  return result.punch;
};

// ============= HOLIDAYS =============

export const getHolidays = async (year?: number): Promise<Holiday[]> => {
  let query = supabase.from('holidays').select('*')
    .eq('organization_id', requireActiveOrganizationId()).order('data');
  if (year) {
    query = query.gte('data', `${year}-01-01`).lte('data', `${year}-12-31`);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as any[];
};

export const isHoliday = async (date: string, empresaId?: string): Promise<Holiday | undefined> => {
  const { data, error } = await supabase.from('holidays').select('*')
    .eq('organization_id', requireActiveOrganizationId()).eq('data', date);
  if (error) throw error;
  return (data || []).find((h: any) => !h.empresa_id || h.empresa_id === empresaId) as any || undefined;
};

export const createHoliday = async (data: Omit<Holiday, 'id'>): Promise<Holiday> => {
  const { data: result, error } = await supabase.from('holidays').insert({
    ...data,
    organization_id: requireActiveOrganizationId(),
  } as any).select().single();
  if (error) throw error;
  return result as any;
};

export const updateHoliday = async (id: string, data: Partial<Holiday>): Promise<Holiday | null> => {
  const { data: result, error } = await supabase.from('holidays').update(data as any)
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select().single();
  if (error) throw error;
  return result as any;
};

export const deleteHoliday = async (id: string): Promise<boolean> => {
  const { error } = await supabase.from('holidays').delete()
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id);
  if (error) throw error;
  return true;
};

// ============= EXTRA CONFIG =============

export const getExtraConfig = async (): Promise<ExtraConfig> => {
  const { data, error } = await supabase.from('extra_config').select('config')
    .eq('organization_id', requireActiveOrganizationId()).limit(1).maybeSingle();
  if (error) throw error;
  return data?.config as ExtraConfig || defaultExtraConfig;
};

export const saveExtraConfig = async (config: ExtraConfig): Promise<void> => {
  const organizationId = requireActiveOrganizationId();
  // Upsert: check if exists
  const { data: existing } = await supabase.from('extra_config').select('id')
    .eq('organization_id', organizationId).limit(1).maybeSingle();
  if (existing) {
    await supabase.from('extra_config').update({ config: config as any }).eq('id', existing.id);
  } else {
    await supabase.from('extra_config').insert({
      config: config as any,
      organization_id: organizationId,
    });
  }
};

// ============= ESCALAS MENSAIS =============

export const getEscalasMensais = async (ano?: number, mes?: number): Promise<EscalaMensal[]> => {
  let query = supabase.from('escalas_mensais').select('*')
    .eq('organization_id', requireActiveOrganizationId());
  if (ano) query = query.eq('ano', ano);
  if (mes) query = query.eq('mes', mes);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as any[];
};

export const getEscalaMensal = async (employeeId: string, ano: number, mes: number): Promise<EscalaMensal | undefined> => {
  const { data, error } = await supabase
    .from('escalas_mensais')
    .select('*')
    .eq('organization_id', requireActiveOrganizationId())
    .eq('employee_id', employeeId)
    .eq('ano', ano)
    .eq('mes', mes)
    .maybeSingle();
  if (error) throw error;
  return data as any || undefined;
};

export const createEscalaMensal = async (data: Omit<EscalaMensal, 'id' | 'created_at' | 'updated_at'>): Promise<EscalaMensal> => {
  const { data: result, error } = await supabase.from('escalas_mensais').insert({
    organization_id: requireActiveOrganizationId(),
    employee_id: data.employee_id,
    horario_id: data.horario_id,
    ano: data.ano,
    mes: data.mes,
    dias: data.dias as any,
  }).select().single();
  if (error) throw error;
  return result as any;
};

export const updateEscalaMensal = async (id: string, data: Partial<EscalaMensal>): Promise<EscalaMensal | null> => {
  const updateData: any = {};
  if (data.dias) updateData.dias = data.dias;
  if (data.horario_id) updateData.horario_id = data.horario_id;
  const { data: result, error } = await supabase.from('escalas_mensais').update(updateData)
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id).select().single();
  if (error) throw error;
  return result as any;
};

export const createEscalaVersion = async (employeeId: string, ano: number, mes: number, dias: string[], reason?: string): Promise<void> => {
  const snapshot = {
    employee_id: employeeId,
    ano,
    mes,
    dias,
    reason: reason || 'versão de escala',
    created_at: new Date().toISOString(),
  };
  await supabase.from('audit_logs').insert({
    organization_id: requireActiveOrganizationId(),
    action: 'SCALE_VERSION_CREATED',
    entity_type: 'escala',
    entity_id: `${employeeId}_${ano}_${mes}`,
    details: snapshot,
  } as any);
};

export const gerarEscalaMensalFromPadrao = async (
  employeeId: string,
  horarioId: string,
  ano: number,
  mes: number
): Promise<EscalaMensal | null> => {
  const schedule = await getScheduleById(horarioId);
  if (!schedule || !isScheduleMonthlyConfig(schedule.config)) return null;
  
  const existente = await getEscalaMensal(employeeId, ano, mes);
  if (existente) return existente;
  
  return createEscalaMensal({
    employee_id: employeeId,
    horario_id: horarioId,
    ano,
    mes,
    dias: [...schedule.config.escala_padrao],
  });
};

// ============= LOCK PUNCH =============

export const lockPunch = async (id: string): Promise<boolean> => {
  const { error } = await supabase.from('punches')
    .update({ locked: true, locked_at: new Date().toISOString() })
    .eq('organization_id', requireActiveOrganizationId()).eq('id', id);
  if (error) throw error;
  await createAuditLog({
    action: 'LOCK_PUNCH',
    entity_type: 'punch',
    entity_id: id,
    details: { reason: 'Período fechado' },
  });
  return true;
};

export const lockPunchesForPeriod = async (employeeId: string, startDate: string, endDate: string): Promise<number> => {
  const organizationId = requireActiveOrganizationId();
  const existing = await supabase.from('punches').select('id')
    .eq('organization_id', organizationId).eq('employee_id', employeeId)
    .gte('timestamp', startDate).lte('timestamp', endDate + 'T23:59:59')
    .eq('locked', false).maybeSingle();
  if (existing.error) throw existing.error;
  const { data, error } = await supabase
    .from('punches')
    .update({ locked: true, locked_at: new Date().toISOString() })
    .eq('organization_id', organizationId)
    .eq('employee_id', employeeId)
    .gte('timestamp', startDate)
    .lte('timestamp', endDate + 'T23:59:59')
    .eq('locked', false)
    .select('id');
  if (error) throw error;
  
  const locked = (data || []).length;
  if (locked > 0) {
    await createAuditLog({
      action: 'LOCK_PUNCHES_BATCH',
      entity_type: 'punch',
      entity_id: employeeId,
      details: { reason: 'Período fechado', count: locked, startDate, endDate },
    });
  }
  return locked;
};

// ============= TIMECARD EDITS =============

export const getTimecardEdits = async (employeeId: string, year: number, month: number, organizationId = requireActiveOrganizationId()): Promise<TimecardEdits | null> => {
  const { data, error } = await supabase
    .from('timecard_edits')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('employee_id', employeeId)
    .eq('year', year)
    .eq('month', month)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    employee_id: data.employee_id,
    year: data.year,
    month: data.month,
    manualEdits: (data.manual_edits as any) || [],
    flagOverrides: (data.flag_overrides as any) || [],
    justificativas: (data.justificativas as any) || [],
    updatedAt: data.updated_at,
  };
};

export const saveTimecardEdits = async (edits: TimecardEdits): Promise<void> => {
  const organizationId = requireActiveOrganizationId();
  const existing = await getTimecardEdits(edits.employee_id, edits.year, edits.month, organizationId);
  
  const payload = {
    organization_id: organizationId,
    employee_id: edits.employee_id,
    year: edits.year,
    month: edits.month,
    manual_edits: edits.manualEdits as any,
    flag_overrides: edits.flagOverrides as any,
    justificativas: edits.justificativas as any,
  };
  
  if (existing) {
    const { data, error } = await supabase
      .from('timecard_edits')
      .update(payload)
      .eq('organization_id', organizationId)
      .eq('employee_id', edits.employee_id)
      .eq('year', edits.year)
      .eq('month', edits.month).select('id').single();
    if (error) throw error;
    if (!data) throw new Error('Alteração não confirmada.');
  } else {
    const { data, error } = await supabase.from('timecard_edits').insert(payload).select('id').single();
    if (error) throw error;
    if (!data) throw new Error('Gravação não confirmada.');
  }
  
  await createAuditLog({
    action: existing ? 'UPDATE_TIMECARD_EDIT' : 'CREATE_TIMECARD_EDIT',
    entity_type: 'timecard_edit',
    entity_id: `${edits.employee_id}_${edits.year}_${edits.month}`,
    details: {
      manualEditsCount: edits.manualEdits.length,
      flagOverridesCount: edits.flagOverrides.length,
      justificativasCount: edits.justificativas.length,
    },
  }, organizationId);
};

export const deleteTimecardEdits = async (employeeId: string, year: number, month: number): Promise<boolean> => {
  const { error } = await supabase
    .from('timecard_edits')
    .delete()
    .eq('organization_id', requireActiveOrganizationId())
    .eq('employee_id', employeeId)
    .eq('year', year)
    .eq('month', month);
  if (error) throw error;
  return true;
};

// ============= SEED DATA (NO-OPS - data lives in the database) =============

export const seedDemoData = (): void => { /* no-op */ };
export const seedFuncionariosCliente = (): { created: number; skipped: number } => ({ created: 0, skipped: 0 });
export const seedPunchesForAdemir = (): void => { /* no-op */ };
export const seedEscalaMensalForAdemir = (): void => { /* no-op */ };
