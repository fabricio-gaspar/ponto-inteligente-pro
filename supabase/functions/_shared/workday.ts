import type { Punch } from "./domain-types.ts";

function zonedParts(timestamp: string, timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(timestamp))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** Data civil da organização em um instante explícito. */
export function zonedCalendarDate(timestamp: string, timezone: string): string {
  const parts = zonedParts(timestamp, timezone);
  return `${String(parts.year).padStart(4, "0")}-${
    String(parts.month).padStart(2, "0")
  }-${String(parts.day).padStart(2, "0")}`;
}

export function workdayKey(
  timestamp: string,
  timezone: string,
  cutoffHour = 6,
): string {
  const parts = zonedParts(timestamp, timezone);
  const calendarDate = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  );
  if (parts.hour < cutoffHour) {
    calendarDate.setUTCDate(calendarDate.getUTCDate() - 1);
  }
  return calendarDate.toISOString().slice(0, 10);
}

export function zonedTime(timestamp: string, timezone: string): string {
  const parts = zonedParts(timestamp, timezone);
  return `${String(parts.hour).padStart(2, "0")}:${
    String(parts.minute).padStart(2, "0")
  }`;
}

export function groupPunchesByWorkday(
  punches: Punch[],
  timezone: string,
  cutoffHour = 6,
): Map<string, Punch[]> {
  const grouped = new Map<string, Punch[]>();
  for (const punch of punches) {
    const key = workdayKey(punch.timestamp, timezone, cutoffHour);
    grouped.set(key, [...(grouped.get(key) || []), punch]);
  }
  for (const values of grouped.values()) {
    values.sort((left, right) => left.timestamp.localeCompare(right.timestamp));
  }
  return grouped;
}

export function workedMinutes(punches: Punch[]): number {
  let minutes = 0;
  for (let index = 0; index + 1 < punches.length; index += 2) {
    const start = new Date(punches[index].timestamp).getTime();
    const end = new Date(punches[index + 1].timestamp).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      minutes += Math.round((end - start) / 60_000);
    }
  }
  return minutes;
}
