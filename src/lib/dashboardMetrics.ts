import { zonedCalendarDate } from '@/services/workdayService';

export function dashboardDates(now: Date, timezone: string) {
  const today = zonedCalendarDate(now.toISOString(), timezone);
  const addDays = (offset: number) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  return {
    today,
    days: Array.from({ length: 7 }, (_, index) => addDays(index - 6)),
    // A margem cobre fusos diversos; a tela filtra as datas civis da empresa.
    queryStart: addDays(-8),
    queryEnd: addDays(2),
  };
}

export function activeAttendancePercentage(activeIds: string[], punchEmployeeIds: string[]): number {
  const active = new Set(activeIds);
  if (!active.size) return 0;
  const seen = new Set(punchEmployeeIds.filter((id) => active.has(id)));
  return Math.round(seen.size / active.size * 100);
}
