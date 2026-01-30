/**
 * timecardService.ts
 * 
 * SERVIÇO CENTRAL DE CARTÃO PONTO
 * 
 * Este é o hub único de cálculos do sistema. Todos os relatórios (Espelho, Resumo, Extras)
 * devem consumir dados deste serviço em vez de duplicar lógica de cálculo.
 * 
 * Fluxo de dados:
 * ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
 * │    Horários     │     │  Escala Mensal  │     │    Batidas      │
 * │ (Configuração)  │     │ (Tipos de Dia)  │     │   (Punches)     │
 * └────────┬────────┘     └────────┬────────┘     └────────┬────────┘
 *          │                       │                       │
 *          └───────────────────────┼───────────────────────┘
 *                                  │
 *                                  ▼
 *                    ┌─────────────────────────┐
 *                    │   timecardService.ts    │
 *                    │  (Cálculos Centrais)    │
 *                    └────────────┬────────────┘
 *                                 │
 *          ┌──────────────────────┼──────────────────────┐
 *          │                      │                      │
 *          ▼                      ▼                      ▼
 *    ┌───────────┐         ┌───────────┐          ┌───────────┐
 *    │  Espelho  │         │  Resumo   │          │  Extras   │
 *    │ de Ponto  │         │  Mensal   │          │ Relatório │
 *    └───────────┘         └───────────┘          └───────────┘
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
  cargaDiaria: number; // em minutos
  holiday?: Holiday;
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

/**
 * Gera o cartão de ponto completo para um funcionário em um mês específico.
 * Esta é a função principal que deve ser usada por todos os relatórios.
 */
export const generateTimecard = (
  employeeId: string,
  year: number,
  month: number
): TimecardResult | null => {
  const employee = getEmployeeById(employeeId);
  if (!employee) return null;

  const schedule = getScheduleById(employee.horario_id);
  const horasExtrasConfig = schedule?.horas_extras_config || defaultHorasExtrasConfig;

  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));

  const punches = getPunchesByEmployee(
    employeeId,
    format(monthStart, 'yyyy-MM-dd'),
    format(monthEnd, 'yyyy-MM-dd')
  );

  const holidays = getHolidays(year);

  let rows: TimecardDayRow[];

  if (schedule && isScheduleMonthlyConfig(schedule.config)) {
    rows = generateMonthlyScheduleRows(employee, schedule, punches, holidays, year, month);
  } else {
    rows = generateWeeklyScheduleRows(employee, schedule, punches, holidays, year, month);
  }

  // ============= APLICAR EDIÇÕES MANUAIS PERSISTIDAS =============
  const timecardEdits = getTimecardEdits(employeeId, year, month);
  
  if (timecardEdits) {
    rows = rows.map(row => {
      let modifiedRow = { ...row };
      
      // Aplicar edições de horário
      if (timecardEdits.manualEdits) {
        timecardEdits.manualEdits.forEach(edit => {
          if (edit.dateObj === row.dateObj) {
            (modifiedRow as any)[edit.field] = edit.value;
          }
        });
      }
      
      // Aplicar overrides de flags
      if (timecardEdits.flagOverrides) {
        timecardEdits.flagOverrides.forEach(override => {
          if (override.dateObj === row.dateObj) {
            if (override.field === 'isFolga') {
              modifiedRow.folga = override.value;
            }
            // Outros campos de flag podem ser mapeados aqui se necessário
          }
        });
      }
      
      // Recalcular com os novos valores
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

/**
 * Gera linhas para horário MENSAL (usa Escala Mensal para determinar tipo de cada dia)
 */
const generateMonthlyScheduleRows = (
  employee: Employee,
  schedule: Schedule,
  punches: Punch[],
  holidays: Holiday[],
  year: number,
  month: number
): TimecardDayRow[] => {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const monthlyConfig = schedule.config;
  if (!isScheduleMonthlyConfig(monthlyConfig)) return [];

  const escalaMensal = getEscalaMensal(employee.id, year, month);

  return days.map((day, index) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const weekday = getDay(day);
    const dayPunches = punches
      .filter((p) => p.timestamp.startsWith(dateStr))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const holiday = holidays.find((h) => h.data === dateStr);

    // Determina o tipo de dia da escala mensal ou padrão
    const tipoId = escalaMensal?.dias?.[index] || monthlyConfig.escala_padrao?.[index];
    const tipoDia = monthlyConfig.tipos_dia?.find((t) => t.id === tipoId);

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
      // Flags de Almoço Livre propagadas do TipoDia
      almocoLivre: tipoDia?.almoco_livre ?? false,
      intervaloMinimo: 60, // CLT: 1 hora
    };

    // Determina o tipo de extra baseado na prioridade: Feriado > Domingo > Sábado > Folga > Útil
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

/**
 * Gera linhas para horário SEMANAL ou CÍCLICO
 */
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

/**
 * Gera resumo de horas extras detalhado por faixa
 */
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

/**
 * Agrupa linhas por tipo de dia para relatórios
 */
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

/**
 * Calcula totais por tipo de dia
 */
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
