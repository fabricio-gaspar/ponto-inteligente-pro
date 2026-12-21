import {
  type AttendanceOccurrence,
  type CalculatedRow,
  defaultHorasExtrasConfig,
  type Employee,
  type EmployeeScheduleAssignment,
  type EmployeeScheduleDayOverride,
  type EscalaMensal,
  type Holiday,
  type HorasExtrasConfig,
  isScheduleMonthlyConfig,
  type MonthSummary,
  type PointRow,
  type Punch,
  type Schedule,
  type ScheduleDayConfig,
  type TimecardEdits,
  type TipoDia,
} from "./domain-types.ts";
import {
  calcDiff,
  calculateMonthSummary,
  calculateRow,
  calculateSummary,
  toHHMM,
  toMins,
} from "./calculation-engine.ts";
import {
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  startOfMonth,
} from "date-fns";
import { groupPunchesByWorkday, workedMinutes, zonedTime } from "./workday.ts";
import {
  effectiveScheduleForDate,
  resolveScheduleDayConfig,
} from "./schedule-calendar.ts";
import {
  overtimeConfigForDate,
  type OvertimeRuleVersion,
} from "./overtime-rules.ts";
const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export interface TimecardDayRow extends CalculatedRow {
  dayOfWeek: number;
  tipoDia?: TipoDia;
  tipoExtra: "UTIL" | "SABADO" | "DOMINGO" | "FERIADO" | "FOLGA";
  cargaDiaria: number;
  holiday?: Holiday;
  justificativa?: { tipo: string; observacao?: string };
  occurrences?: AttendanceOccurrence[];
  scheduleId?: string;
  scheduleDescription?: string;
  scheduleSource?: "default" | "assignment" | "day_override";
  scheduleDayConfig?: ScheduleDayConfig;
  toleranceApplied?: { missingMinutes: number; extraMinutes: number };
  occurrenceConflict?: boolean;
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

export interface TimecardCalculationInput {
  employee: Employee;
  schedule?: Schedule;
  year: number;
  month: number;
  timezone: string;
  punches: Punch[];
  holidays: Holiday[];
  occurrences: AttendanceOccurrence[];
  assignments: EmployeeScheduleAssignment[];
  dayOverrides: EmployeeScheduleDayOverride[];
  schedules: Schedule[];
  timecardEdits: TimecardEdits | null;
  escalaMensal: EscalaMensal | null;
  allMonthlySchedules: Schedule[];
  /** Tenant-scoped, explicitly scheduled versions. Omission retains legacy defaults. */
  overtimeRules?: OvertimeRuleVersion[];
  /** Data de referência para prévias, no fuso da organização. */
  asOfDate: string;
}
/** Deterministic calculation: no browser, network or session dependencies. */
export async function calculateTimecard(
  input: TimecardCalculationInput,
): Promise<TimecardResult> {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.asOfDate || "") ||
    Number.isNaN(Date.parse(`${input.asOfDate}T00:00:00Z`)) ||
    new Date(`${input.asOfDate}T00:00:00Z`).toISOString().slice(0, 10) !==
      input.asOfDate
  ) {
    throw new Error("Data de referência do cartão inválida.");
  }
  const {
    employee,
    schedule,
    year,
    month,
    timezone,
    punches,
    holidays,
    occurrences,
    assignments,
    dayOverrides,
    schedules,
    timecardEdits,
    escalaMensal,
    allMonthlySchedules,
  } = input;
  const overtimeRules = input.overtimeRules || [];
  const horasExtrasConfig = schedule?.horas_extras_config ||
    defaultHorasExtrasConfig;
  const scheduleById = new Map(schedules.map((item) => [item.id, item]));
  if (schedule) scheduleById.set(schedule.id, schedule);
  const relevantScheduleIds = new Set<string>([
    employee.horario_id,
    ...assignments.map((item) => item.schedule_id),
    ...dayOverrides.flatMap((item) =>
      item.schedule_id ? [item.schedule_id] : []
    ),
  ]);
  const rowsBySchedule = new Map<string, TimecardDayRow[]>();
  for (const scheduleId of relevantScheduleIds) {
    const effectiveSchedule = scheduleById.get(scheduleId);
    if (!effectiveSchedule) continue;
    const scheduleRows = isScheduleMonthlyConfig(effectiveSchedule.config)
      ? await generateMonthlyScheduleRows(
        employee,
        effectiveSchedule,
        punches,
        holidays,
        year,
        month,
        timezone,
        escalaMensal,
        allMonthlySchedules,
        overtimeRules,
      )
      : generateWeeklyScheduleRows(
        employee,
        effectiveSchedule,
        punches,
        holidays,
        year,
        month,
        timezone,
        overtimeRules,
      );
    rowsBySchedule.set(scheduleId, scheduleRows);
  }

  const fallbackRows = rowsBySchedule.get(employee.horario_id) ||
    generateWeeklyScheduleRows(
      employee,
      schedule,
      punches,
      holidays,
      year,
      month,
      timezone,
      overtimeRules,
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
      "FOLGA",
      overtimeConfigForDate(overtimeRules, selectedRow.dateObj),
    );
    return {
      ...selectedRow,
      ...recalculated,
      folga: true,
      tipoExtra: "FOLGA" as const,
      scheduleId: effectiveSchedule?.id,
      scheduleDescription: effectiveSchedule?.descricao || "Folga programada",
      scheduleSource: "day_override" as const,
    };
  });

  // ============= APLICAR EDIÇÕES MANUAIS PERSISTIDAS =============

  if (timecardEdits) {
    rows = rows.map((row) => {
      const modifiedRow = { ...row };
      let hasManualPunchEdit = false;

      if (timecardEdits.manualEdits) {
        timecardEdits.manualEdits.forEach((edit) => {
          if (edit.dateObj === row.dateObj) {
            modifiedRow[edit.field] = edit.value;
            hasManualPunchEdit = true;
          }
        });
      }
      if (hasManualPunchEdit) {
        // Adjust the visible pairs without dropping punches beyond the sixth.
        const visibleMinutes = (value: PointRow) =>
          calcDiff(value.e1, value.s1) + calcDiff(value.e2, value.s2) +
          calcDiff(value.e3, value.s3);
        const additionalMinutes = row.workedMinutesOverride === undefined
          ? 0
          : Math.max(0, row.workedMinutesOverride - visibleMinutes(row));
        modifiedRow.workedMinutesOverride = visibleMinutes(modifiedRow) +
          additionalMinutes;
      }

      if (timecardEdits.flagOverrides) {
        timecardEdits.flagOverrides.forEach((override) => {
          if (override.dateObj === row.dateObj) {
            if (override.field === "isFolga") {
              modifiedRow.folga = override.value;
            }
          }
        });
      }

      const manualDayOff = timecardEdits.flagOverrides?.some((override) =>
        override.dateObj === row.dateObj && override.field === "isFolga" &&
        override.value
      );
      const extraType = manualDayOff && !modifiedRow.holiday
        ? "FOLGA"
        : modifiedRow.tipoExtra;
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
        extraType,
        overtimeConfigForDate(overtimeRules, modifiedRow.dateObj),
      );

      return {
        ...modifiedRow,
        ...recalculated,
        tipoExtra: extraType,
      };
    });
    // ============= APLICAR JUSTIFICATIVAS (FÉRIAS, ATESTADO, ETC.) =============
    if (
      timecardEdits.justificativas &&
      Array.isArray(timecardEdits.justificativas)
    ) {
      (timecardEdits.justificativas as Array<
        { dateObj: string; tipo: string; observacao?: string }
      >).forEach((just) => {
        const rowIdx = rows.findIndex((r) => r.dateObj === just.dateObj);
        if (rowIdx >= 0) {
          rows[rowIdx] = {
            ...rows[rowIdx],
            justificativa: { tipo: just.tipo, observacao: just.observacao },
            faltas: "",
          };
        }
      });
    }
  }

  rows = rows.map((row) => {
    const applied = applyOccurrences(applyTolerance(row), occurrences);
    return row.dateObj > input.asOfDate ? { ...applied, faltas: "" } : applied;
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
}

const generateMonthlyScheduleRows = async (
  employee: Employee,
  schedule: Schedule,
  punches: Punch[],
  holidays: Holiday[],
  year: number,
  month: number,
  timezone: string,
  escalaMensal: EscalaMensal | null,
  allMonthlySchedules: Schedule[],
  overtimeRules: OvertimeRuleVersion[],
): Promise<TimecardDayRow[]> => {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const monthlyConfig = schedule.config;
  if (!isScheduleMonthlyConfig(monthlyConfig)) return [];

  // Fallback: carregar tipos_dia de todos os schedules MENSAL da empresa
  const allTipos: TipoDia[] = [];
  const punchesByDay = groupPunchesByWorkday(punches, timezone);
  allMonthlySchedules.forEach((s) => {
    if (isScheduleMonthlyConfig(s.config)) {
      (s.config.tipos_dia || []).forEach((t) => {
        if (!allTipos.find((x) => x.id === t.id)) allTipos.push(t);
      });
    }
  });

  return days.map((day, index) => {
    const dateStr = format(day, "yyyy-MM-dd");
    const weekday = getDay(day);
    const dayPunches = punchesByDay.get(dateStr) || [];

    const holiday = holidays.find((h) =>
      h.data === dateStr &&
      (!h.empresa_id || h.empresa_id === employee.empresa_id)
    );

    const tipoId = escalaMensal?.dias?.[index] ||
      monthlyConfig.escala_padrao?.[index];
    const tipoDia = monthlyConfig.tipos_dia?.find((t) => t.id === tipoId) ||
      allTipos.find((t) => t.id === tipoId);

    const fallbackDayConfig = resolveScheduleDayConfig(schedule, day, tipoId);
    const isFolga = tipoDia
      ? tipoDia.is_folga
      : (!fallbackDayConfig || fallbackDayConfig.is_extra);
    const isDomingo = weekday === 0;
    const isSabado = weekday === 6;
    const cargaDiaria = tipoDia?.carga
      ? toMins(tipoDia.carga)
      : toMins(fallbackDayConfig?.carga || "00:00");

    const getTime = (idx: number) => {
      if (dayPunches[idx]) {
        return zonedTime(dayPunches[idx].timestamp, timezone);
      }
      return "";
    };

    const row: PointRow = {
      dateObj: dateStr,
      day: format(day, "dd"),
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
      almocoLivre: tipoDia?.almoco_livre ?? fallbackDayConfig?.almoco_livre ??
        false,
      intervaloMinimo: 60,
      workedMinutesOverride: workedMinutes(dayPunches),
      additionalPunches: dayPunches.slice(6).map((punch) =>
        zonedTime(punch.timestamp, timezone)
      ),
      punchCount: dayPunches.length,
    };

    let tipoExtra: "UTIL" | "SABADO" | "DOMINGO" | "FERIADO" | "FOLGA" = "UTIL";
    if (holiday) tipoExtra = "FERIADO";
    else if (isDomingo) tipoExtra = "DOMINGO";
    else if (isSabado) tipoExtra = "SABADO";
    else if (isFolga) tipoExtra = "FOLGA";

    const calculated = calculateRow(
      row,
      cargaDiaria,
      tipoExtra,
      overtimeConfigForDate(overtimeRules, dateStr),
    );

    return {
      ...calculated,
      dayOfWeek: weekday,
      tipoDia,
      scheduleDayConfig: tipoDia
        ? {
          ...fallbackDayConfig!,
          ...tipoDia,
          dia: weekday,
          grupo_extra: "",
          is_extra: tipoDia.is_folga || tipoDia.is_extra,
        }
        : fallbackDayConfig,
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
  overtimeRules: OvertimeRuleVersion[],
): TimecardDayRow[] => {
  const monthStart = startOfMonth(new Date(year, month - 1));
  const monthEnd = endOfMonth(new Date(year, month - 1));
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const punchesByDay = groupPunchesByWorkday(punches, timezone);

  return days.map((day) => {
    const dateStr = format(day, "yyyy-MM-dd");
    const weekday = getDay(day);
    const dayPunches = punchesByDay.get(dateStr) || [];

    const holiday = holidays.find((h) =>
      h.data === dateStr &&
      (!h.empresa_id || h.empresa_id === employee.empresa_id)
    );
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
      return "";
    };

    const row: PointRow = {
      dateObj: dateStr,
      day: format(day, "dd"),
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
        zonedTime(punch.timestamp, timezone)
      ),
      punchCount: dayPunches.length,
    };

    // Determina o tipo de extra baseado na prioridade
    let tipoExtra: "UTIL" | "SABADO" | "DOMINGO" | "FERIADO" | "FOLGA" = "UTIL";
    if (holiday) tipoExtra = "FERIADO";
    else if (isDomingo) tipoExtra = "DOMINGO";
    else if (isSabado) tipoExtra = "SABADO";
    else if (isFolga) tipoExtra = "FOLGA";

    const calculated = calculateRow(
      row,
      cargaDiaria,
      tipoExtra,
      overtimeConfigForDate(overtimeRules, dateStr),
    );

    return {
      ...calculated,
      dayOfWeek: weekday,
      tipoDia: undefined,
      scheduleDayConfig: weekdayConfig,
      tipoExtra,
      cargaDiaria,
      holiday,
    };
  });
};

/** Aplica tolerância somente quando todas as marcações previstas podem ser comparadas. */
function applyTolerance(row: TimecardDayRow): TimecardDayRow {
  const config = row.scheduleDayConfig;
  if (!config || row.folga || row.additionalPunches?.length) return row;
  const fields = ["e1", "s1", "e2", "s2", "e3", "s3"] as const;
  const scheduled = [
    config.entrada1,
    config.saida1,
    config.entrada2,
    config.saida2,
    config.entrada3,
    config.saida3,
  ];
  const actual = fields.map((field) => row[field]);
  const isTime = (value: string | undefined) =>
    !!value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (
    scheduled.some((value, index) =>
      Boolean(value) !== Boolean(actual[index])
    ) ||
    scheduled.some((value, index) =>
      value && (!isTime(value) || !isTime(actual[index]))
    ) ||
    !scheduled[0] || !scheduled[1] ||
    [0, 2, 4].some((index) =>
      Boolean(scheduled[index]) !== Boolean(scheduled[index + 1])
    )
  ) return row;
  const scheduledMinutes = calcDiff(scheduled[0], scheduled[1]) +
    calcDiff(scheduled[2] || "", scheduled[3] || "") +
    calcDiff(scheduled[4] || "", scheduled[5] || "");
  if (scheduledMinutes !== row.cargaDiaria) return row;
  let total = 0;
  for (let index = 0; index < scheduled.length; index++) {
    if (!scheduled[index]) continue;
    let delta = toMins(actual[index]) - toMins(scheduled[index]);
    if (delta > 720) delta -= 1440;
    if (delta < -720) delta += 1440;
    // Atraso na entrada e saída antecipada são variações de falta.
    const missing = index % 2 === 0 ? delta > 0 : delta < 0;
    const configured = missing
      ? config.tolerancia_falta
      : config.tolerancia_extra;
    const limit = Number.isFinite(configured)
      ? Math.max(0, Math.min(5, configured))
      : 0;
    if (Math.abs(delta) > limit) return row;
    total += Math.abs(delta);
  }
  if (total > 10) return row;
  const missingMinutes = toMins(row.faltas);
  const extraMinutes = toMins(row.ex50) + toMins(row.ex70) + toMins(row.ex100);
  if (
    (!missingMinutes && !extraMinutes) || missingMinutes > total ||
    extraMinutes > total
  ) return row;
  return {
    ...row,
    faltas: "",
    ex50: "",
    ex70: "",
    ex100: "",
    toleranceApplied: { missingMinutes, extraMinutes },
  };
}

function isUnjustifiedLegacyLeave(occurrence: AttendanceOccurrence): boolean {
  const evidence = occurrence.evidence;
  return !!evidence && typeof evidence === "object" &&
    !Array.isArray(evidence) &&
    evidence.legacyTable === "employee_leaves" &&
    /^FALTA_INJUSTIFICADA(?:\s*(?:—|$))/i.test(occurrence.reason || "");
}

function isNoCredit(occurrence: AttendanceOccurrence): boolean {
  const evidence = occurrence.evidence;
  return !!evidence && typeof evidence === "object" &&
    !Array.isArray(evidence) && evidence.creditPolicy === "none";
}

function applyOccurrences(
  row: TimecardDayRow,
  occurrences: AttendanceOccurrence[],
): TimecardDayRow {
  const applicable = occurrences.filter((occurrence) =>
    occurrence.status === "approved" && row.dateObj >= occurrence.starts_on &&
    row.dateObj <= occurrence.ends_on
  );
  if (applicable.length === 0) return row;

  if (applicable.length > 1) row = { ...row, occurrenceConflict: true };
  const unjustified = applicable.filter(isUnjustifiedLegacyLeave);
  if (unjustified.length) {
    return {
      ...row,
      occurrences: applicable,
      justificativa: {
        tipo: "FALTA_INJUSTIFICADA",
        observacao: applicable.map((item) => item.reason).join(" • "),
      },
      occurrenceConflict: applicable.length > unjustified.length,
    };
  }

  const fullDay = applicable.find((occurrence) =>
    ["leave", "vacation", "justification"].includes(
      occurrence.occurrence_type,
    ) &&
    occurrence.minutes_credit === 0 && !isNoCredit(occurrence)
  );
  if (fullDay) {
    return {
      ...row,
      occurrences: applicable,
      justificativa: {
        tipo: fullDay.occurrence_type,
        observacao: fullDay.reason,
      },
      normais: row.folga ? "" : toHHMM(row.cargaDiaria),
      faltas: "",
    };
  }

  const creditedMinutes = applicable.reduce(
    (total, occurrence) =>
      total + (isNoCredit(occurrence) ? 0 : occurrence.minutes_credit),
    0,
  );
  const missingMinutes = toMins(row.faltas);
  const effectiveCredit = Math.min(missingMinutes, creditedMinutes);
  return {
    ...row,
    occurrences: applicable,
    justificativa: {
      tipo: applicable.map((occurrence) => occurrence.occurrence_type).join(
        ", ",
      ),
      observacao: applicable.map((occurrence) => occurrence.reason).join(" • "),
    },
    normais: toHHMM(Math.min(
      row.cargaDiaria,
      toMins(row.normais) + effectiveCredit,
    )),
    faltas: toHHMM(Math.max(0, missingMinutes - effectiveCredit)),
  };
}
