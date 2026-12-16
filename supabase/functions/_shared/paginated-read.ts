/** Caller must use a deterministic, unique ordering for every page. */
export async function readAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = 500,
): Promise<T[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new Error("Tamanho de página inválido.");
  }
  const rows: T[] = [];
  for (let from = 0;; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw error;
    if (!data) throw new Error("Consulta sem confirmação dos dados.");
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}
