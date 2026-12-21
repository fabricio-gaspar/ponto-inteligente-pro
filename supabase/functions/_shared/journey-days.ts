export const overtimeRubrics = ["ex50", "ex70", "ex100"] as const;
export const creditFields = {
  ex50: "credit50",
  ex70: "credit70",
  ex100: "credit100",
} as const;

export interface JourneyDay {
  employeeId: string;
  date: string;
  revision: number;
  rest: "none" | "dsr" | "holiday_rest";
  credit50: number;
  credit70: number;
  credit100: number;
  used: number;
  reason: string;
}

export function minutes(v: unknown) {
  if (v === "") return 0;
  if (typeof v !== "string" || !/^\d{1,6}:[0-5]\d$/.test(v)) {
    throw Error("Duração inválida no cartão fechado.");
  }
  const [hours, min] = v.split(":").map(Number);
  return hours * 60 + min;
}

type DailyTotals = {
  dateObj?: unknown;
  ex50?: unknown;
  ex70?: unknown;
  ex100?: unknown;
  faltas?: unknown;
};

export function indexJourneyDays(days: JourneyDay[], rows: DailyTotals[]) {
  const byDate = new Map<string, JourneyDay>();
  const rowByDate = new Map(rows.map((row) => [row.dateObj, row]));
  for (const day of days) {
    const row = rowByDate.get(day.date);
    if (!row || byDate.has(day.date)) {
      throw Error("Data ausente ou duplicada nos lançamentos de jornada.");
    }
    if (
      !["none", "dsr", "holiday_rest"].includes(day.rest) ||
      ![day.credit50, day.credit70, day.credit100, day.used].every((n) =>
        Number.isSafeInteger(n) && n >= 0
      )
    ) {
      throw Error("Lançamento de jornada inválido.");
    }
    if (
      day.used > 0 && (day.rest !== "none" || day.used > minutes(row.faltas))
    ) {
      throw Error(
        "Compensação excede a ausência disponível no dia " + day.date + ".",
      );
    }
    for (const rubric of overtimeRubrics) {
      if (day[creditFields[rubric]] > minutes(row[rubric])) {
        throw Error(
          "Crédito de banco excede a hora extra da faixa no dia " + day.date +
            ".",
        );
      }
    }
    byDate.set(day.date, day);
  }
  return byDate;
}
