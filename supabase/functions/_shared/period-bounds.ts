/** Calendar month bounds, independent of the browser's timezone. */
export function monthBounds(year: number, month: number) {
  if (
    !Number.isInteger(year) || year < 1900 || year > 2200 ||
    !Number.isInteger(month) || month < 1 || month > 12
  ) {
    throw new Error("Competência inválida.");
  }
  const startsOn = `${year}-${String(month).padStart(2, "0")}-01`;
  const endsOn = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { startsOn, endsOn };
}

/** Load boundary days too; workday grouping decides the actual competence. */
export function punchQueryBounds(year: number, month: number) {
  const { startsOn, endsOn } = monthBounds(year, month);
  const start = new Date(`${startsOn}T00:00:00Z`);
  const end = new Date(`${endsOn}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 2);
  end.setUTCDate(end.getUTCDate() + 2);
  return {
    startsOn: start.toISOString().slice(0, 10),
    endsOn: end.toISOString().slice(0, 10),
  };
}
