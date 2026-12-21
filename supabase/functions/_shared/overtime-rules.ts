import type { ExtraConfig } from "./domain-types.ts";

export type OvertimePercent = 50 | 70 | 100;

export interface OvertimeRuleVersion {
  id: string;
  organization_id: string;
  revision: number;
  effective_from: string;
  weekday_percent: OvertimePercent;
  saturday_percent: OvertimePercent;
  sunday_percent: OvertimePercent;
  holiday_percent: OvertimePercent;
  day_off_percent: OvertimePercent;
}

export const OVERTIME_RULE_FIELDS = [
  "weekday_percent",
  "saturday_percent",
  "sunday_percent",
  "holiday_percent",
  "day_off_percent",
] as const;

export const DEFAULT_OVERTIME_PERCENTAGES = {
  weekday_percent: 50,
  saturday_percent: 70,
  sunday_percent: 100,
  holiday_percent: 100,
  day_off_percent: 100,
} satisfies Pick<OvertimeRuleVersion, typeof OVERTIME_RULE_FIELDS[number]>;

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

/** Reject malformed or cross-tenant evidence rather than silently applying defaults. */
export function validateOvertimeRuleVersions(
  values: unknown,
  organizationId: string,
): OvertimeRuleVersion[] {
  if (!Array.isArray(values)) {
    throw new Error("Não foi possível validar as regras de horas extras.");
  }
  return values.map((value) => {
    if (!value || typeof value !== "object") {
      throw new Error("Regra de horas extras inválida.");
    }
    const rule = value as Record<string, unknown>;
    if (
      typeof rule.id !== "string" || !rule.id ||
      rule.organization_id !== organizationId ||
      !Number.isSafeInteger(rule.revision) || (rule.revision as number) < 1 ||
      !isCalendarDate(rule.effective_from) ||
      OVERTIME_RULE_FIELDS.some((field) =>
        ![50, 70, 100].includes(rule[field] as number)
      )
    ) {
      throw new Error(
        "Regra de horas extras inválida ou de outra organização.",
      );
    }
    return rule as unknown as OvertimeRuleVersion;
  });
}

/** A later date wins; when a future date was corrected, its latest revision wins. */
export function effectiveOvertimeRule(
  versions: readonly OvertimeRuleVersion[],
  date: string,
): OvertimeRuleVersion | undefined {
  return versions.reduce<OvertimeRuleVersion | undefined>(
    (current, candidate) => {
      if (candidate.effective_from > date) return current;
      if (
        !current || candidate.effective_from > current.effective_from ||
        (candidate.effective_from === current.effective_from &&
          candidate.revision > current.revision)
      ) {
        return candidate;
      }
      return current;
    },
    undefined,
  );
}

/** Undefined deliberately preserves the engine's historical default. */
export function overtimeConfigForDate(
  versions: readonly OvertimeRuleVersion[],
  date: string,
): ExtraConfig | undefined {
  const rule = effectiveOvertimeRule(versions, date);
  if (!rule) return undefined;
  return {
    "Dias Úteis": [{ coluna: String(rule.weekday_percent) }],
    "Sábados": [{ coluna: String(rule.saturday_percent) }],
    "Domingos": [{ coluna: String(rule.sunday_percent) }],
    "Feriados": [{ coluna: String(rule.holiday_percent) }],
    "Folgas": [{ coluna: String(rule.day_off_percent) }],
  };
}
