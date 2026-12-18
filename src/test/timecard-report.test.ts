import { describe, expect, it } from 'vitest';
import { timecardReportNotes, type TimecardReportRow } from '@/services/timecardReport';

const base: TimecardReportRow = { e1: '08:00', s1: '12:00', e2: '13:00', s2: '17:00', e3: '', s3: '', punchCount: 4 };
describe('conferência do cartão e do espelho', () => {
  it('descreve ocorrência e marcações em conflito, preservando o motivo', () => {
    const notes = timecardReportNotes({ ...base, justificativa: { tipo: 'absence_credit', observacao: 'Abono parcial' } });
    expect(notes).toContain('Abono: Abono parcial');
    expect(notes).toContain('Ocorrência e marcações no mesmo dia: conferir');
  });
  it('identifica par incompleto depois de ajustes e registro original incompleto', () => {
    expect(timecardReportNotes({ ...base, s2: '', punchCount: 3 })).toContain('Marcação sem par: conferir entrada ou saída ausente');
    expect(timecardReportNotes({ ...base, punchCount: 3 })).toContain('Registro original sem par: conferir ajuste');
    expect(timecardReportNotes({ ...base, additionalPunches: ['18:00'] })).toContain('Marcação sem par: conferir entrada ou saída ausente');
  });
  it('aponta conflito de ocorrências e explica tolerância sem alterar horários', () => {
    const notes = timecardReportNotes({ ...base, occurrenceConflict: true, justificativa: { tipo: 'FALTA_INJUSTIFICADA' }, toleranceApplied: { missingMinutes: 4, extraMinutes: 0 } });
    expect(notes).toContain('Ocorrências conflitantes: crédito suspenso para conferência');
    expect(notes).toContain('Tolerância aplicada: 4 min de falta e 0 min de extra');
  });
});
