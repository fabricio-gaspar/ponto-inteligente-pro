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
  isScheduleMonthlyConfig,
  defaultHorasExtrasConfig,
} from '@/types';
import {
  getEmployeeById,
  getPunchesByEmployee,
  getHolidays,
  getScheduleById,
  getSchedules,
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
  addDays,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
} from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from '@/services/organizationScope';
import {
  listAttendanceOccurrences,
  type AttendanceOccurrence,
} from '@/services/attendanceOccurrenceService';
import {
  groupPunchesByWorkday,
  workedMinutes,
  zonedTime,
} from '@/services/workdayService';
import {
  effectiveScheduleForDate,
  resolveScheduleDayConfig,
  buildCalendarDay,
} from '@/services/scheduleCalendar';
import {
  listEmployeeScheduleAssignments,
  listEmployeeScheduleDayOverrides,
} from '@/services/employeeScheduleService';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// ============= TIPOS EXPORTADOS =============

export interface TimecardDayRow extends CalculatedRow {
  dayOfWeek: number;
  tipoDia?: TipoDia;
  tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA';
  cargaDiaria: number;
  contractTimes?: string[];
  holiday?: Holiday;
  justificativa?: { tipo: string; observacao?: string };
  occurrences?: AttendanceOccurrence[];
  scheduleId?: string;
  scheduleDescription?: string;
  scheduleSource?: 'default' | 'assignment' | 'day_override';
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
  const organizationId = requireActiveOrganizationId();

  const [
    { data: organization },
    punches,
    holidays,
    occurrences,
    assignments,
    dayOverrides,
    schedules,
  ] = await Promise.all([
    supabase
      .from('organizations')
      .select('timezone')
      .eq('id', organizationId)
      .single(),
    getPunchesByEmployee(
      employeeId,
      format(addDays(monthStart, -1), 'yyyy-MM-dd'),
      format(addDays(monthEnd, 2), 'yyyy-MM-dd'),
    ),
    getHolidays(year),
    listAttendanceOccurrences({
      employeeId,
      startsOn: format(monthStart, 'yyyy-MM-dd'),
      endsOn: format(monthEnd, 'yyyy-MM-dd'),
      status: 'approved',
    }),
    listEmployeeScheduleAssignments(
      employeeId,
      format(monthStart, 'yyyy-MM-dd'),
      format(monthEnd, 'yyyy-MM-dd'),
      false,
    ),
    listEmployeeScheduleDayOverrides(
      employeeId,
      format(monthStart, 'yyyy-MM-dd'),
      format(monthEnd, 'yyyy-MM-dd'),
      false,
    ),
    getSchedules(),
  ]);
  const timezone = organization?.timezone || 'America/Sao_Paulo';

  const scheduleById = new Map(schedules.map((item) => [item.id, item]));
  if (schedule) scheduleById.set(schedule.id, schedule);
  const relevantScheduleIds = new Set<string>([
    employee.horario_id,
    ...assignments.map((item) => item.schedule_id),
    ...dayOverrides.flatMap((item) => item.schedule_id ? [item.schedule_id] : []),
  ]);
  const rowsBySchedule = new Map<string, TimecardDayRow[]>();
  for (const scheduleId of relevantScheduleIds) {
    const effectiveSchedule = scheduleById.get(scheduleId);
    if (!effectiveSchedule) continue;
    const scheduleRows = isScheduleMonthlyConfig(effectiveSchedule.config)
      ? await generateMonthlyScheduleRows(
        employee, effectiveSchedule, punches, holidays, year, month, timezone,
      )
      : generateWeeklyScheduleRows(
        employee, effectiveSchedule, punches, holidays, year, month, timezone,
      );
    rowsBySchedule.set(scheduleId, scheduleRows);
  }

  const fallbackRows = rowsBySchedule.get(employee.horario_id)
    || generateWeeklyScheduleRows(
      employee, schedule, punches, holidays, year, month, timezone,
    );
  let rows: TimecardDayRow[] = fallbackRows.map((fallbackRow, index) => {
    const effective = effectiveScheduleForDate(
      employee.horario_id,
      fallbackRow.dateObj,
      assignments,
      dayOverrides,
    );
    const effectiveSchedule = effective.scheduleId
      ? scheduleById.get(effective.scheduleId)
      : undefined;
    const selectedRow = effective.scheduleId
      ? rowsBySchedule.get(effective.scheduleId)?.[index] || fallbackRow
      : fallbackRow;
    if (!effective.dayOff) {
      return {
        ...selectedRow,
        scheduleId: effectiveSchedule?.id,
        scheduleDescription: effectiveSchedule?.descricao,
        scheduleSource: effective.source,
      };
    }

    const recalculated = calculateRow(
      {
        dateObj: selectedRow.dateObj,
        day: selectedRow.day,
        weekday: selectedRow.weekday,
        e1: selectedRow.e1,
        s1: selectedRow.s1,
        e2: selectedRow.e2,
        s2: selectedRow.s2,
        e3: selectedRow.e3,
        s3: selectedRow.s3,
        folga: true,
        isSpecialDay: selectedRow.isSpecialDay,
        specialDayName: selectedRow.specialDayName,
        workedMinutesOverride: selectedRow.workedMinutesOverride,
        additionalPunches: selectedRow.additionalPunches,
        punchCount: selectedRow.punchCount,
      },
      selectedRow.cargaDiaria,
      'FOLGA',
    );
    return {
      ...selectedRow,
      ...recalculated,
      folga: true,
      tipoExtra: 'FOLGA' as const,
      scheduleId: effectiveSchedule?.id,
      scheduleDescription: effectiveSchedule?.descricao || 'Folga programada',
      scheduleSource: 'day_override' as const,
    };
  });

  // ============= APLICAR EDIÇÕES MANUAIS PERSISTIDAS =============
  const timecardEdits = await getTimecardEdits(employeeId, year, month);
  
  if (timecardEdits) {
    rows = rows.map(row => {
      const modifiedRow = { ...row };
      let hasManualPunchEdit = false;
      
      if (timecardEdits.manualEdits) {
        timecardEdits.manualEdits.forEach(edit => {
          if (edit.dateObj === row.dateObj) {
            modifiedRow[edit.field] = edit.value;
            hasManualPunchEdit = true;
          }
        });
      }
      if (hasManualPunchEdit) {
        modifiedRow.workedMinutesOverride = undefined;
        modifiedRow.additionalPunches = undefined;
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
          workedMinutesOverride: modifiedRow.workedMinutesOverride,
          additionalPunches: modifiedRow.additionalPunches,
          punchCount: modifiedRow.punchCount,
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

  rows = rows.map((row) => applyOccurrences(row, occurrences));

  rows = rows.map(row => {
    const outsideEmployment = (employee.data_admissao && row.dateObj < employee.data_admissao)
      || (employee.data_demissao && row.dateObj > employee.data_demissao);
    if (!outsideEmployment || row.punchCount || row.e1 || row.s1) return row;
    return { ...row, folga: true, cargaDiaria: 0, normais: '', faltas: '', ex50: '', ex70: '', ex100: '' };
  });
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
  month: number,
  timezone: string,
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
  const punchesByDay = groupPunchesByWorkday(punches, timezone);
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
    const dayPunches = punchesByDay.get(dateStr) || [];

    const holiday = holidays.find((h) => h.data === dateStr);

    const tipoId = escalaMensal?.dias?.[index] || monthlyConfig.escala_padrao?.[index];
    const tipoDia = monthlyConfig.tipos_dia?.find((t) => t.id === tipoId) || allTipos.find((t) => t.id === tipoId);

    const fallbackDayConfig = resolveScheduleDayConfig(schedule, day, tipoId);
    const isFolga = tipoDia
      ? tipoDia.is_folga
      : (!fallbackDayConfig || fallbackDayConfig.is_extra);
    const isDomingo = weekday === 0;
    const isSabado = weekday === 6;
    const cargaDiaria = tipoDia?.carga
      ? toMins(tipoDia.carga)
      : toMins(fallbackDayConfig?.carga || '00:00');

    const getTime = (idx: number) => {
      if (dayPunches[idx]) {
        return zonedTime(dayPunches[idx].timestamp, timezone);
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
      almocoLivre: tipoDia?.almoco_livre ?? fallbackDayConfig?.almoco_livre ?? false,
      intervaloMinimo: 60,
      workedMinutesOverride: workedMinutes(dayPunches),
      additionalPunches: dayPunches.slice(6).map((punch) =>
        zonedTime(punch.timestamp, timezone)),
      punchCount: dayPunches.length,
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
      contractTimes: tipoDia ? [tipoDia.entrada1, tipoDia.saida1, tipoDia.entrada2, tipoDia.saida2, tipoDia.entrada3, tipoDia.saida3].filter(Boolean) : buildCalendarDay(schedule, day, 'default', tipoId).intervals.flatMap(i => [i.start, i.end]),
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
  month: number,
  timezone: string,
): TimecardDayRow[] => {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const punchesByDay = groupPunchesByWorkday(punches, timezone);

  return days.map((day) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const weekday = getDay(day);
    const dayPunches = punchesByDay.get(dateStr) || [];

    const holiday = holidays.find((h) => h.data === dateStr);
    const weekdayConfig = schedule
      ? resolveScheduleDayConfig(schedule, day)
      : undefined;
    const isFolga = schedule
      ? (!weekdayConfig || weekdayConfig.is_extra)
      : ![1, 2, 3, 4, 5].includes(weekday);
    const isDomingo = weekday === 0;
    const isSabado = weekday === 6;
    const cargaDiaria = weekdayConfig?.carga
      ? toMins(weekdayConfig.carga)
      : (isFolga ? 0 : 480);

    const getTime = (index: number) => {
      if (dayPunches[index]) {
        return zonedTime(dayPunches[index].timestamp, timezone);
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
      folga: isFolga || !!holiday,
      isSpecialDay: isDomingo || !!holiday,
      specialDayName: holiday?.descricao,
      // Flags de Almoço Livre propagadas do ScheduleDayConfig
      almocoLivre: weekdayConfig?.almoco_livre ?? false,
      intervaloMinimo: 60, // CLT: 1 hora
      workedMinutesOverride: workedMinutes(dayPunches),
      additionalPunches: dayPunches.slice(6).map((punch) =>
        zonedTime(punch.timestamp, timezone)),
      punchCount: dayPunches.length,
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
      contractTimes: schedule ? buildCalendarDay(schedule, day, 'default').intervals.flatMap(i => [i.start, i.end]) : [],
      tipoExtra,
      cargaDiaria,
      holiday,
    };
  });
};

function applyOccurrences(
  row: TimecardDayRow,
  occurrences: AttendanceOccurrence[],
): TimecardDayRow {
  const applicable = occurrences.filter((occurrence) =>
    row.dateObj >= occurrence.starts_on && row.dateObj <= occurrence.ends_on);
  if (applicable.length === 0) return row;

  const fullDay = applicable.find((occurrence) =>
    ['leave', 'vacation', 'justification'].includes(occurrence.occurrence_type)
    && occurrence.minutes_credit === 0);
  if (fullDay) {
    return {
      ...row,
      occurrences: applicable,
      justificativa: {
        tipo: fullDay.occurrence_type,
        observacao: fullDay.reason,
      },
      normais: row.folga ? '' : toHHMM(row.cargaDiaria),
      faltas: '',
      ex50: '',
      ex70: '',
      ex100: '',
    };
  }

  const creditedMinutes = applicable.reduce(
    (total, occurrence) => total + occurrence.minutes_credit,
    0,
  );
  const missingMinutes = toMins(row.faltas);
  const effectiveCredit = Math.min(missingMinutes, creditedMinutes);
  return {
    ...row,
    occurrences: applicable,
    justificativa: {
      tipo: applicable.map((occurrence) => occurrence.occurrence_type).join(', '),
      observacao: applicable.map((occurrence) => occurrence.reason).join(' • '),
    },
    normais: toHHMM(Math.min(
      row.cargaDiaria,
      toMins(row.normais) + effectiveCredit,
    )),
    faltas: toHHMM(Math.max(0, missingMinutes - effectiveCredit)),
  };
}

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
