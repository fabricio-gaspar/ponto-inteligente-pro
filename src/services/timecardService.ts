/**
 * timecardService.ts
 * 
 * SERVIÇO CENTRAL DE CARTÃO PONTO - ASYNC VERSION
 */

import {
  Employee,
  Punch,
  Holiday,
  CalculatedRow,
  PointRow,
  TipoDia,
  Schedule,
  HorasExtrasConfig,
  MonthSummary,
  isScheduleWeekConfig,
  isScheduleMonthlyConfig,
  defaultHorasExtrasConfig,
} from '@/types';
import {
  getEmployeeById,
  getPunchesByEmployee,
  getHolidays,
  getScheduleById,
  getEscalaMensal,
  getTimecardEdits,
  getMonthlySchedulesForCompany,
} from './databaseService';
import {
  calculateRow,
  calculateSummary,
  calculateMonthSummary,
  toMins,
  toHHMM,
} from './calculationEngine';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  parseISO,
} from 'date-fns';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// ============= TIPOS EXPORTADOS =============

export interface TimecardDayRow extends CalculatedRow {
  dayOfWeek: number;
  tipoDia?: TipoDia;
  tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA';
  cargaDiaria: number;
  holiday?: Holiday;
  justificativa?: { tipo: string; observacao?: string };
}

export interface TimecardResult {
  employee: Employee;
  schedule?: Schedule;
  year: number;
  month: number;
  rows: TimecardDayRow[];
  summary: MonthSummary;
  horasExtrasConfig: HorasExtrasConfig;
}

// ============= FUNÇÕES PRINCIPAIS =============

export const generateTimecard = async (
  employeeId: string,
  year: number,
  month: number
): Promise<TimecardResult | null> => {
  const employee = await getEmployeeById(employeeId);
  if (!employee) return null;

  const schedule = await getScheduleById(employee.horario_id);
  const horasExtrasConfig = schedule?.horas_extras_config || defaultHorasExtrasConfig;

  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));

  const punches = await getPunchesByEmployee(
    employeeId,
    format(monthStart, 'yyyy-MM-dd'),
    format(monthEnd, 'yyyy-MM-dd')
  );

  const holidays = await getHolidays(year);

  let rows: TimecardDayRow[];

  if (schedule && isScheduleMonthlyConfig(schedule.config)) {
    rows = await generateMonthlyScheduleRows(employee, schedule, punches, holidays, year, month);
  } else {
    rows = generateWeeklyScheduleRows(employee, schedule, punches, holidays, year, month);
  }

  // ============= APLICAR EDIÇÕES MANUAIS PERSISTIDAS =============
  const timecardEdits = await getTimecardEdits(employeeId, year, month);
  
  if (timecardEdits) {
    rows = rows.map(row => {
      let modifiedRow = { ...row };
      
      if (timecardEdits.manualEdits) {
        timecardEdits.manualEdits.forEach(edit => {
          if (edit.dateObj === row.dateObj) {
            (modifiedRow as any)[edit.field] = edit.value;
          }
        });
      }
      
      if (timecardEdits.flagOverrides) {
        timecardEdits.flagOverrides.forEach(override => {
          if (override.dateObj === row.dateObj) {
            if (override.field === 'isFolga') {
              modifiedRow.folga = override.value;
            }
          }
        });
      }
      
      const recalculated = calculateRow(
        {
          dateObj: modifiedRow.dateObj,
          day: modifiedRow.day,
          weekday: modifiedRow.weekday,
          e1: modifiedRow.e1,
          s1: modifiedRow.s1,
          e2: modifiedRow.e2,
          s2: modifiedRow.s2,
          e3: modifiedRow.e3,
          s3: modifiedRow.s3,
          folga: modifiedRow.folga,
          isSpecialDay: modifiedRow.isSpecialDay,
          specialDayName: modifiedRow.specialDayName,
        },
        modifiedRow.cargaDiaria,
        modifiedRow.tipoExtra
      );
      
      return {
        ...modifiedRow,
        ...recalculated,
      };
    });
    // ============= APLICAR JUSTIFICATIVAS (FÉRIAS, ATESTADO, ETC.) =============
    if (timecardEdits.justificativas && Array.isArray(timecardEdits.justificativas)) {
      (timecardEdits.justificativas as Array<{ dateObj: string; tipo: string; observacao?: string }>).forEach(just => {
        const rowIdx = rows.findIndex(r => r.dateObj === just.dateObj);
        if (rowIdx >= 0) {
          rows[rowIdx] = {
            ...rows[rowIdx],
            justificativa: { tipo: just.tipo, observacao: just.observacao },
            folga: true,
            e1: '', s1: '', e2: '', s2: '', e3: '', s3: '',
            normais: '', faltas: '', ex50: '', ex70: '', ex100: '',
          };
        }
      });
    }
  }

  const summary = calculateMonthSummary(rows);

  return {
    employee,
    schedule,
    year,
    month,
    rows,
    summary,
    horasExtrasConfig,
  };
};

const generateMonthlyScheduleRows = async (
  employee: Employee,
  schedule: Schedule,
  punches: Punch[],
  holidays: Holiday[],
  year: number,
  month: number
): Promise<TimecardDayRow[]> => {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const monthlyConfig = schedule.config;
  if (!isScheduleMonthlyConfig(monthlyConfig)) return [];

  const escalaMensal = await getEscalaMensal(employee.id, year, month);

  // Fallback: carregar tipos_dia de todos os schedules MENSAL da empresa
  const allMonthlySchedules = await getMonthlySchedulesForCompany(employee.empresa_id);
  const allTipos: TipoDia[] = [];
  allMonthlySchedules.forEach(s => {
    if (isScheduleMonthlyConfig(s.config)) {
      (s.config.tipos_dia || []).forEach(t => {
        if (!allTipos.find(x => x.id === t.id)) allTipos.push(t);
      });
    }
  });

  return days.map((day, index) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const weekday = getDay(day);
    const dayPunches = punches
      .filter((p) => p.timestamp.startsWith(dateStr))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const holiday = holidays.find((h) => h.data === dateStr);

    const tipoId = escalaMensal?.dias?.[index] || monthlyConfig.escala_padrao?.[index];
    const tipoDia = monthlyConfig.tipos_dia?.find((t) => t.id === tipoId) || allTipos.find((t) => t.id === tipoId);

    const isFolga = tipoDia?.is_folga || !!holiday;
    const isDomingo = weekday === 0;
    const isSabado = weekday === 6;
    const cargaDiaria = tipoDia?.carga ? toMins(tipoDia.carga) : 0;

    const getTime = (idx: number) => {
      if (dayPunches[idx]) {
        return format(parseISO(dayPunches[idx].timestamp), 'HH:mm');
      }
      return '';
    };

    const row: PointRow = {
      dateObj: dateStr,
      day: format(day, 'dd'),
      weekday: DIAS_SEMANA[weekday],
      e1: getTime(0),
      s1: getTime(1),
      e2: getTime(2),
      s2: getTime(3),
      e3: getTime(4),
      s3: getTime(5),
      folga: isFolga,
      isSpecialDay: isDomingo || !!holiday,
      specialDayName: holiday?.descricao,
      almocoLivre: tipoDia?.almoco_livre ?? false,
      intervaloMinimo: 60,
    };

    let tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA' = 'UTIL';
    if (holiday) tipoExtra = 'FERIADO';
    else if (isDomingo) tipoExtra = 'DOMINGO';
    else if (isSabado) tipoExtra = 'SABADO';
    else if (isFolga) tipoExtra = 'FOLGA';

    const calculated = calculateRow(row, cargaDiaria, tipoExtra);

    return {
      ...calculated,
      dayOfWeek: weekday,
      tipoDia,
      tipoExtra,
      cargaDiaria,
      holiday,
    };
  });
};

const generateWeeklyScheduleRows = (
  employee: Employee,
  schedule: Schedule | undefined,
  punches: Punch[],
  holidays: Holiday[],
  year: number,
  month: number
): TimecardDayRow[] => {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Extrai configuração de dias de trabalho do horário
  const getDiasTrabalho = (): number[] => {
    if (!schedule || !isScheduleWeekConfig(schedule.config) || !schedule.config.dias) {
      return [1, 2, 3, 4, 5]; // Seg-Sex padrão
    }
    return schedule.config.dias.filter((d) => !d.is_extra).map((d) => d.dia);
  };

  const getCargaDiariaMinutos = (): number => {
    if (!schedule || !isScheduleWeekConfig(schedule.config) || !schedule.config.dias) {
      return 480; // 8h padrão
    }
    const primeiroDiaTrabalho = schedule.config.dias.find((d) => !d.is_extra);
    if (!primeiroDiaTrabalho?.carga) return 480;
    const [h, m] = primeiroDiaTrabalho.carga.split(':').map(Number);
    return h * 60 + (m || 0);
  };

  const cargaDiaria = getCargaDiariaMinutos();
  const diasTrabalho = getDiasTrabalho();

  return days.map((day) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const weekday = getDay(day);
    const dayPunches = punches
      .filter((p) => p.timestamp.startsWith(dateStr))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const holiday = holidays.find((h) => h.data === dateStr);
    const isFolga = !diasTrabalho.includes(weekday);
    const isDomingo = weekday === 0;
    const isSabado = weekday === 6;

    const getTime = (index: number) => {
      if (dayPunches[index]) {
        return format(parseISO(dayPunches[index].timestamp), 'HH:mm');
      }
      return '';
    };

    // Buscar config do dia da semana para extrair flag almoço livre
    const weekdayConfig = schedule && isScheduleWeekConfig(schedule.config) 
      ? schedule.config.dias?.find(d => d.dia === weekday) 
      : null;

    const row: PointRow = {
      dateObj: dateStr,
      day: format(day, 'dd'),
      weekday: DIAS_SEMANA[weekday],
      e1: getTime(0),
      s1: getTime(1),
      e2: getTime(2),
      s2: getTime(3),
      e3: getTime(4),
      s3: getTime(5),
      folga: isFolga || !!holiday,
      isSpecialDay: isDomingo || !!holiday,
      specialDayName: holiday?.descricao,
      // Flags de Almoço Livre propagadas do ScheduleDayConfig
      almocoLivre: weekdayConfig?.almoco_livre ?? false,
      intervaloMinimo: 60, // CLT: 1 hora
    };

    // Determina o tipo de extra baseado na prioridade
    let tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA' = 'UTIL';
    if (holiday) tipoExtra = 'FERIADO';
    else if (isDomingo) tipoExtra = 'DOMINGO';
    else if (isSabado) tipoExtra = 'SABADO';
    else if (isFolga) tipoExtra = 'FOLGA';

    const calculated = calculateRow(row, cargaDiaria, tipoExtra);

    return {
      ...calculated,
      dayOfWeek: weekday,
      tipoDia: undefined,
      tipoExtra,
      cargaDiaria,
      holiday,
    };
  });
};

// ============= FUNÇÕES DE RESUMO =============

export const getExtrasBreakdown = (timecard: TimecardResult) => {
  let total50 = 0;
  let total70 = 0;
  let total100 = 0;

  timecard.rows.forEach((row) => {
    total50 += toMins(row.ex50);
    total70 += toMins(row.ex70);
    total100 += toMins(row.ex100);
  });

  return {
    ex50: toHHMM(total50),
    ex70: toHHMM(total70),
    ex100: toHHMM(total100),
    total: toHHMM(total50 + total70 + total100),
    minutos: {
      ex50: total50,
      ex70: total70,
      ex100: total100,
      total: total50 + total70 + total100,
    },
  };
};

export const groupByDayType = (timecard: TimecardResult) => {
  const groups: Record<string, TimecardDayRow[]> = {
    UTIL: [],
    SABADO: [],
    DOMINGO: [],
    FERIADO: [],
    FOLGA: [],
  };

  timecard.rows.forEach((row) => {
    groups[row.tipoExtra].push(row);
  });

  return groups;
};

export const getTotalsByDayType = (timecard: TimecardResult) => {
  const groups = groupByDayType(timecard);
  const result: Record<string, { normais: string; extras: string; faltas: string }> = {};

  Object.entries(groups).forEach(([tipo, rows]) => {
    const summary = calculateSummary(rows);
    result[tipo] = {
      normais: summary.normais,
      extras: summary.totalExtras,
      faltas: summary.faltas,
    };
  });

  return result;
};
