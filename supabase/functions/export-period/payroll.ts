import type { ClosedEmployee } from "./formats.ts";
import {
  creditFields,
  indexJourneyDays,
  minutes,
} from "../_shared/journey-days.ts";

export const payrollFields = ["ex50", "ex70", "ex100", "faltas"] as const;
export type PayrollField = typeof payrollFields[number];
export type EventMap = Record<PayrollField, string>;

export function payrollBatch(employees: ClosedEmployee[], codes: EventMap) {
  const configured = new Set<string>();
  for (const key of payrollFields) {
    if (!/^\d{4}$/.test(codes?.[key]) || configured.has(codes[key])) {
      throw Error(
        "Informe quatro códigos de evento distintos, com quatro dígitos.",
      );
    }
    configured.add(codes[key]);
  }
  const staff = new Set<string>();
  const entries = [];
  for (const employee of employees) {
    const id = employee.payrollCode?.trim();
    if (!id || !/^\d{1,20}$/.test(id)) {
      throw Error(
        "Falta código numérico da folha no fechamento de um funcionário.",
      );
    }
    const numericId = id.replace(/^0+(?=\d)/, "");
    if (staff.has(numericId)) {
      throw Error("Código de funcionário duplicado na folha.");
    }
    staff.add(numericId);
    const movements = indexJourneyDays(
      employee.journeyDays || [],
      employee.rows,
    );
    for (const field of payrollFields) {
      const value = employee.rows.reduce(
        (sum, row) => sum + minutes(row[field]),
        0,
      );
      if (value !== minutes(employee.summary[field])) {
        throw Error("Os totais diários divergem do resumo fechado.");
      }
      const allocated = employee.rows.reduce((sum, row) => {
        const day = movements.get(row.dateObj);
        if (!day) return sum;
        if (field !== "faltas") return sum + day[creditFields[field]];
        const missing = minutes(row.faltas);
        return sum +
          (day.rest === "none" ? Math.min(day.used, missing) : missing);
      }, 0);
      entries.push({
        employee: numericId,
        event: codes[field],
        minutes: value - allocated,
      });
    }
  }
  return entries.sort((a, b) =>
    a.employee.localeCompare(b.employee) || a.event.localeCompare(b.event)
  );
}
