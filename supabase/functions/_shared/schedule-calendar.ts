import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  getDay,
  parse,
  parseISO,
  startOfWeek,
} from "date-fns";
import type {
  EmployeeScheduleAssignment,
  EmployeeScheduleDayOverride,
  Schedule,
  ScheduleDayConfig,
  TipoDia,
} from "./domain-types.ts";
import {
  isScheduleMonthlyConfig,
  isScheduleWeekConfig,
} from "./domain-types.ts";

export interface ScheduleCalendarDay {
  date: string;
  weekday: string;
  scheduleId: string;
  scheduleDescription: string;
  source: "default" | "assignment" | "day_override" | "proposal";
  dayConfig?: ScheduleDayConfig;
  intervals: Array<{ start: string; end: string }>;
  expectedMinutes: number;
  dayOff: boolean;
  crossesMidnight: boolean;
  warnings: string[];
}

export interface ScheduleCalendarWarning {
  code: "weekly_load" | "consecutive_days" | "interday_rest" | "daily_load";
  date: string;
  message: string;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function timeToMinutes(value?: string): number {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return 0;
  const [hours, minutes] = value.split(":").map(Number);
  if (hours > 47 || minutes > 59) return 0;
  return hours * 60 + minutes;
}

export function intervalMinutes(start?: string, end?: string): number {
  if (!start || !end) return 0;
  const startMinutes = timeToMinutes(start);
  let endMinutes = timeToMinutes(end);
  if (endMinutes < startMinutes) endMinutes += 24 * 60;
  return Math.max(0, endMinutes - startMinutes);
}

export function calculateExpectedMinutes(config?: ScheduleDayConfig): number {
  if (!config) return 0;
  const configured = timeToMinutes(config.carga);
  if (configured > 0) return configured;
  return intervalMinutes(config.entrada1, config.saida1) +
    intervalMinutes(config.entrada2, config.saida2) +
    intervalMinutes(config.entrada3, config.saida3);
}

function parseBaseDate(value?: string): Date | null {
  if (!value) return null;
  const parsed = value.includes("/")
    ? parse(value, "dd/MM/yyyy", new Date())
    : parseISO(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function tipoDiaToConfig(tipo: TipoDia, weekday: number): ScheduleDayConfig {
  return {
    dia: weekday,
    entrada1: tipo.entrada1,
    saida1: tipo.saida1,
    entrada2: tipo.entrada2,
    saida2: tipo.saida2,
    entrada3: tipo.entrada3,
    saida3: tipo.saida3,
    tempo_mais_menos: tipo.tempo_mais_menos,
    tolerancia_extra: tipo.tolerancia_extra,
    tolerancia_falta: tipo.tolerancia_falta,
    almoco_livre: tipo.almoco_livre,
    compensado: tipo.compensado,
    neutro: tipo.neutro,
    fechamento: tipo.fechamento,
    grupo_extra: "",
    somar_t: tipo.somar_t,
    carga: tipo.carga,
    is_extra: tipo.is_folga || tipo.is_extra,
  };
}

export function resolveScheduleDayConfig(
  schedule: Schedule,
  date: Date,
  monthlyTypeId?: string,
): ScheduleDayConfig | undefined {
  const weekday = getDay(date);

  if (schedule.tipo === "MENSAL" && isScheduleMonthlyConfig(schedule.config)) {
    const type = schedule.config.tipos_dia.find((item) =>
      item.id === monthlyTypeId
    );
    if (type) return tipoDiaToConfig(type, weekday);
    if (weekday === 0 || weekday === 6) return undefined;
    return schedule.config.horario_padrao
      ? { ...schedule.config.horario_padrao, dia: weekday }
      : undefined;
  }

  if (!isScheduleWeekConfig(schedule.config)) return undefined;
  const days = schedule.config.dias || [];
  if (schedule.tipo !== "CICLICO") {
    return days.find((item) => item.dia === weekday);
  }

  const baseDate = parseBaseDate(schedule.config.data_base);
  if (!baseDate || days.length === 0) return undefined;
  const difference = differenceInCalendarDays(date, baseDate);
  const index = ((difference % days.length) + days.length) % days.length;
  return days[index];
}

export function buildCalendarDay(
  schedule: Schedule,
  date: Date,
  source: ScheduleCalendarDay["source"],
  monthlyTypeId?: string,
): ScheduleCalendarDay {
  const config = resolveScheduleDayConfig(schedule, date, monthlyTypeId);
  const intervals = [
    { start: config?.entrada1 || "", end: config?.saida1 || "" },
    { start: config?.entrada2 || "", end: config?.saida2 || "" },
    { start: config?.entrada3 || "", end: config?.saida3 || "" },
  ].filter((interval) => interval.start && interval.end);
  const crossesMidnight = intervals.some(
    (interval) => timeToMinutes(interval.end) < timeToMinutes(interval.start),
  );
  const dayOff = !config || config.is_extra ||
    calculateExpectedMinutes(config) === 0;
  const warnings: string[] = [];
  if (crossesMidnight) warnings.push("Jornada atravessa a meia-noite");
  if (
    intervals.length > 0 && intervals.length < 2 &&
    calculateExpectedMinutes(config) > 6 * 60
  ) {
    warnings.push("Confirme o intervalo intrajornada");
  }
  if (calculateExpectedMinutes(config) > 12 * 60) {
    warnings.push("Carga superior a 12 horas");
  }

  return {
    date: format(date, "yyyy-MM-dd"),
    weekday: WEEKDAYS[getDay(date)],
    scheduleId: schedule.id,
    scheduleDescription: schedule.descricao,
    source,
    dayConfig: config,
    intervals,
    expectedMinutes: dayOff ? 0 : calculateExpectedMinutes(config),
    dayOff,
    crossesMidnight,
    warnings,
  };
}

export function buildSchedulePreview(
  schedule: Schedule,
  startsOn: string,
  endsOn: string,
  source: ScheduleCalendarDay["source"] = "proposal",
): ScheduleCalendarDay[] {
  const start = parseISO(startsOn);
  const end = parseISO(endsOn);
  if (
    Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start
  ) return [];
  return eachDayOfInterval({ start, end }).map((date) =>
    buildCalendarDay(schedule, date, source)
  );
}

function firstStart(day: ScheduleCalendarDay): number | null {
  const first = day.intervals[0];
  return first ? timeToMinutes(first.start) : null;
}

function lastEnd(day: ScheduleCalendarDay): number | null {
  const last = day.intervals[day.intervals.length - 1];
  if (!last) return null;
  let minutes = timeToMinutes(last.end);
  const starts = firstStart(day);
  if (starts !== null && (day.crossesMidnight || minutes < starts)) {
    minutes += 24 * 60;
  }
  return minutes;
}

export function analyzeSchedulePreview(
  days: ScheduleCalendarDay[],
): ScheduleCalendarWarning[] {
  const warnings: ScheduleCalendarWarning[] = [];
  const weeklyMinutes = new Map<string, number>();
  let consecutiveWorkdays = 0;

  days.forEach((day, index) => {
    if (day.dayOff) {
      consecutiveWorkdays = 0;
    } else {
      consecutiveWorkdays += 1;
      if (consecutiveWorkdays === 7) {
        warnings.push({
          code: "consecutive_days",
          date: day.date,
          message:
            "Há mais de 6 dias consecutivos de trabalho; revise o repouso semanal.",
        });
      }
      if (day.expectedMinutes > 12 * 60) {
        warnings.push({
          code: "daily_load",
          date: day.date,
          message: "A carga diária supera 12 horas.",
        });
      }
    }

    const week = format(
      startOfWeek(parseISO(day.date), { weekStartsOn: 1 }),
      "yyyy-MM-dd",
    );
    weeklyMinutes.set(
      week,
      (weeklyMinutes.get(week) || 0) + day.expectedMinutes,
    );

    const next = days[index + 1];
    if (!next || day.dayOff || next.dayOff) return;
    const end = lastEnd(day);
    const nextStart = firstStart(next);
    if (end === null || nextStart === null) return;
    const restMinutes = (24 * 60 + nextStart) - end;
    if (restMinutes < 11 * 60) {
      warnings.push({
        code: "interday_rest",
        date: next.date,
        message: `Descanso estimado entre jornadas: ${
          Math.max(0, Math.floor(restMinutes / 60))
        }h${String(Math.max(0, restMinutes % 60)).padStart(2, "0")}.`,
      });
    }
  });

  for (const [week, minutes] of weeklyMinutes) {
    if (minutes > 44 * 60) {
      warnings.push({
        code: "weekly_load",
        date: week,
        message: `Semana iniciada em ${format(parseISO(week), "dd/MM")}: ${
          Math.floor(minutes / 60)
        }h${
          String(minutes % 60).padStart(2, "0")
        } previstas. Revise compensação e norma coletiva.`,
      });
    }
  }
  return warnings;
}

export function effectiveScheduleForDate(
  employeeDefaultScheduleId: string,
  date: string,
  assignments: EmployeeScheduleAssignment[],
  overrides: EmployeeScheduleDayOverride[],
): {
  scheduleId: string | null;
  source: "default" | "assignment" | "day_override";
  dayOff: boolean;
} {
  const override = overrides.find((item) =>
    item.status === "active" && item.work_date === date
  );
  if (override) {
    return {
      scheduleId: override.schedule_id,
      source: "day_override",
      dayOff: override.is_day_off,
    };
  }
  const assignment = assignments.find((item) =>
    item.status === "active" &&
    date >= item.valid_from &&
    (!item.valid_to || date <= item.valid_to)
  );
  return {
    scheduleId: assignment?.schedule_id || employeeDefaultScheduleId,
    source: assignment ? "assignment" : "default",
    dayOff: false,
  };
}

export function endDateFromDuration(startsOn: string, days: number): string {
  return format(
    addDays(parseISO(startsOn), Math.max(0, days - 1)),
    "yyyy-MM-dd",
  );
}
