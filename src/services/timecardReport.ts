/** Observações de conferência compartilhadas pela tela e pela exportação. */
export interface TimecardReportRow {
  e1: string; s1: string; e2: string; s2: string; e3: string; s3: string;
  additionalPunches?: string[];
  punchCount?: number;
  justificativa?: { tipo: string; observacao?: string };
  occurrenceConflict?: boolean;
  toleranceApplied?: { missingMinutes: number; extraMinutes: number };
}

const labels: Record<string, string> = {
  FOLGA: 'Folga', AFASTAMENTO: 'Afastamento', ATESTADO: 'Atestado', FERIAS: 'Férias',
  LICENCA: 'Licença', FALTA_INJUSTIFICADA: 'Falta injustificada',
  leave: 'Afastamento ou licença', vacation: 'Férias', justification: 'Justificativa', absence_credit: 'Abono',
};

export function timecardReportNotes(row: TimecardReportRow): string[] {
  const notes: string[] = [];
  if (row.justificativa) {
    const label = row.justificativa.tipo.split(', ').map((type) => labels[type] || type).join(', ');
    notes.push(`${label}${row.justificativa.observacao ? `: ${row.justificativa.observacao}` : ''}`);
    if ((row.punchCount ?? 0) > 0 || [row.e1, row.s1, row.e2, row.s2, row.e3, row.s3].some(Boolean)) {
      notes.push('Ocorrência e marcações no mesmo dia: conferir');
    }
  }
  if (row.occurrenceConflict) notes.push(row.justificativa?.tipo === 'FALTA_INJUSTIFICADA'
    ? 'Ocorrências conflitantes: crédito suspenso para conferência'
    : 'Ocorrências sobrepostas: conferir créditos e períodos');
  if ([[row.e1, row.s1], [row.e2, row.s2], [row.e3, row.s3]].some(([entry, exit]) => Boolean(entry) !== Boolean(exit)) || (row.additionalPunches?.length ?? 0) % 2 !== 0) {
    notes.push('Marcação sem par: conferir entrada ou saída ausente');
  } else if ((row.punchCount ?? 0) % 2 !== 0) {
    notes.push('Registro original sem par: conferir ajuste');
  }
  if (row.toleranceApplied) {
    notes.push(`Tolerância aplicada: ${row.toleranceApplied.missingMinutes} min de falta e ${row.toleranceApplied.extraMinutes} min de extra`);
  }
  return notes;
}
