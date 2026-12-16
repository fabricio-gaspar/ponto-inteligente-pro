/** Spreadsheet-safe CSV: values beginning with formula prefixes are neutralized. */
export function createCsv(rows: Array<Array<string | number | null | undefined>>): string {
  const cell = (value: string | number | null | undefined) => {
    const text = value == null ? '' : String(value);
    const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g,'""')}"`;
  };
  return '\uFEFF' + rows.map((row)=>row.map(cell).join(';')).join('\r\n');
}

export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const blob=new Blob([createCsv(rows)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
