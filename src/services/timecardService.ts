/** Loads authorized evidence; all calculations are shared with Cloud closing. */
import { getEmployeeById, getPunchesByEmployee, getHolidays, getScheduleById, getSchedules, getEscalaMensal, getTimecardEdits, getMonthlySchedulesForCompany } from './databaseService';
import { calculateSummary, toMins, toHHMM } from './calculationEngine';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from './organizationScope';
import { listAttendanceOccurrences } from './attendanceOccurrenceService';
import { listEmployeeScheduleAssignments, listEmployeeScheduleDayOverrides } from './employeeScheduleService';
import { punchQueryBounds } from './periodBounds';
import { listOvertimeRuleVersions } from './overtimeRuleService';
import { calculateTimecard, type TimecardDayRow, type TimecardResult } from '../../supabase/functions/_shared/timecard-calculation.ts';
export type { TimecardDayRow, TimecardResult } from '../../supabase/functions/_shared/timecard-calculation.ts';
export const generateTimecard = async (
  employeeId: string,
  year: number,
  month: number
): Promise<TimecardResult | null> => {
  const employee = await getEmployeeById(employeeId);
  if (!employee) return null;

  const schedule = await getScheduleById(employee.horario_id);

  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const organizationId = requireActiveOrganizationId();
  const punchBounds = punchQueryBounds(year, month);

  const [
    reference,
    punches,
    holidays,
    occurrences,
    assignments,
    dayOverrides,
    schedules,
    timecardEdits,
    escalaMensal,
    allMonthlySchedules,
    overtimeRules,
  ] = await Promise.all([
    supabase.functions.invoke<{ timezone: string; asOfDate: string }>('close-period', {
      body: { action: 'reference-date', organizationId },
    }),
    getPunchesByEmployee(
      employeeId,
      punchBounds.startsOn,
      punchBounds.endsOn,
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
    getTimecardEdits(employeeId, year, month),
    getEscalaMensal(employeeId, year, month),
    getMonthlySchedulesForCompany(employee.empresa_id),
    listOvertimeRuleVersions(organizationId, format(monthEnd, 'yyyy-MM-dd')),
  ]);
  if (reference.error || !reference.data?.timezone || !reference.data.asOfDate) {
    throw new Error('Não foi possível obter a data de referência do servidor.');
  }
  const { timezone, asOfDate } = reference.data;
  return calculateTimecard({ employee, schedule, year, month, timezone, punches, holidays, occurrences, assignments, dayOverrides, schedules, timecardEdits, escalaMensal, allMonthlySchedules, overtimeRules, asOfDate });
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
