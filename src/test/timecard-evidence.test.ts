import { describe, expect, it } from 'vitest';
import { calculateTimecard, type TimecardCalculationInput } from '../../supabase/functions/_shared/timecard-calculation';
function input(): TimecardCalculationInput {
  return {
    employee: { id: 'employee', empresa_id: 'company', horario_id: 'schedule' } as never,
    schedule: { id: 'schedule', tipo: 'SEMANAL', config: { dias: [{ dia: 1, carga: '08:00', is_extra: false }] } } as never,
    year: 2026, month: 11, timezone: 'America/Sao_Paulo', asOfDate: '2026-12-01', holidays: [], occurrences: [], assignments: [], dayOverrides: [],
    schedules: [], timecardEdits: null, escalaMensal: null, allMonthlySchedules: [],
    punches: ['08:00','10:00','10:30','12:30','13:00','15:00','15:30','17:30'].map((clock, index) => ({ id: String(index), timestamp: `2026-11-30T${clock}:00-03:00`, employee_id: 'employee' } as never)),
  };
}
describe('integridade da evidência de cartão', () => {
  it.each([
    ['none', 0, '08:00'],
    ['full', 0, ''],
    ['partial', 90, '06:30'],
    ['legacy', 0, ''],
  ])('aplica tratamento de abono %s sem alterar o histórico anterior', async (policy, minutes, missing) => {
    const data = input(); data.punches = [];
    data.occurrences = [{ status: 'approved', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'justification', minutes_credit: minutes, reason: 'Teste', evidence: policy === 'legacy' ? {} : { creditPolicy: policy } } as never];
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row?.faltas).toBe(missing);
  });
  it('editar um par visível não elimina trabalho depois da sexta marcação', async () => {
    const data = input();
    data.timecardEdits = { manualEdits: [{ dateObj: '2026-11-30', field: 's1', value: '10:30' }], flagOverrides: [], justificativas: [] } as never;
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row.normais).toBe('08:00');
    expect(row.ex50).toBe('00:30');
    expect(row.additionalPunches).toEqual(['15:30', '17:30']);
  });
  it('feriado de outra empresa não transforma a jornada em folga', async () => {
    const data = input();
    data.holidays = [{ id: 'holiday', data: '2026-11-30', empresa_id: 'other', descricao: 'Other' }];
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row.folga).toBe(false);
    expect(row.tipoExtra).toBe('UTIL');
  });
  it('identifica feriado da empresa e classifica as horas trabalhadas', async () => {
    const data = input();
    data.holidays = [{ id: 'holiday', data: '2026-11-30', empresa_id: 'company', descricao: 'Feriado de teste' }];
    data.punches = ['08:00','12:00','13:00','17:00'].map((clock, index) => ({ id: String(index), timestamp: `2026-11-30T${clock}:00-03:00`, employee_id: 'employee' } as never));
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row?.tipoExtra).toBe('FERIADO');
    expect(row?.ex100).toBe('08:00');
    expect(row?.faltas).toBe('');
  });
  it('ocorrência pendente não abona faltas no cálculo compartilhado', async () => {
    const data = input(); data.punches = [];
    data.occurrences = [{ status: 'pending', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'leave', minutes_credit: 0 } as never];
    expect((await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30').faltas).toBe('08:00');
  });
  it('exige data de referência válida para não retornar faltas futuras silenciosamente', async () => {
    const data = input();
    await expect(calculateTimecard({ ...data, asOfDate: undefined } as never)).rejects.toThrow('Data de referência');
    await expect(calculateTimecard({ ...data, asOfDate: '2026-02-30' })).rejects.toThrow('Data de referência');
  });
  it('não soma faltas futuras na prévia', async () => {
    const data = input(); data.punches = []; data.asOfDate = '2026-11-29';
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row?.faltas).toBe('');
  });
  it('classifica folga manual como extra de folga', async () => {
    const data = input();
    data.timecardEdits = { manualEdits: [], flagOverrides: [{ dateObj: '2026-11-30', field: 'isFolga', value: true }], justificativas: [] } as never;
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row?.ex100).toBe('08:00');
    expect(row?.ex50).toBe('');
  });
  it('preserva batidas e extras em ocorrência aprovada', async () => {
    const data = input();
    data.timecardEdits = { manualEdits: [{ dateObj: '2026-11-30', field: 's1', value: '10:30' }], flagOverrides: [], justificativas: [] } as never;
    data.occurrences = [{ status: 'approved', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'justification', minutes_credit: 0, reason: 'Atestado' } as never];
    const row = (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30');
    expect(row?.ex50).toBe('00:30');
    expect(row?.additionalPunches).toEqual(['15:30', '17:30']);
  });
});

describe('tolerância e falta injustificada', () => {
  function scheduled(times: string[]): TimecardCalculationInput {
    const data = input();
    data.schedule = { id: 'schedule', tipo: 'SEMANAL', config: { dias: [{ dia: 1, carga: '08:00', is_extra: false, entrada1: '08:00', saida1: '12:00', entrada2: '13:00', saida2: '17:00', entrada3: '', saida3: '', tolerancia_falta: 5, tolerancia_extra: 5 }] } } as never;
    data.punches = times.map((clock, index) => ({ id: String(index), timestamp: `2026-11-30T${clock}:00-03:00`, employee_id: 'employee' } as never));
    return data;
  }
  async function monday(data: TimecardCalculationInput) {
    return (await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30')!;
  }
  it.each([['08:04', ''], ['08:05', ''], ['08:06', '00:06']])('respeita o limite de cinco minutos na entrada %s', async (entry, missing) => {
    const row = await monday(scheduled([entry, '12:00', '13:00', '17:00']));
    expect(row.faltas).toBe(missing);
    if (entry === '08:04') expect(row.toleranceApplied?.missingMinutes).toBe(4);
    expect(row.e1).toBe(entry);
  });
  it('respeita também o limite diário de dez minutos, sem descontar somente o excedente', async () => {
    const inside = await monday(scheduled(['08:05', '12:00', '13:05', '17:00']));
    expect(inside.faltas).toBe('');
    const outside = await monday(scheduled(['08:05', '11:59', '13:05', '17:00']));
    expect(outside.faltas).toBe('00:11');
  });
  it('respeita a tolerância menor configurada e não suprime extra fora do limite', async () => {
    const data = scheduled(['08:03', '12:00', '13:00', '17:00']);
    (data.schedule!.config as any).dias[0].tolerancia_falta = 2;
    expect((await monday(data)).faltas).toBe('00:03');
    expect((await monday(scheduled(['07:55', '12:00', '13:00', '17:00']))).ex50).toBe('');
    expect((await monday(scheduled(['07:54', '12:00', '13:00', '17:00']))).ex50).toBe('00:06');
  });
  it('não aplica tolerância a marcação incompleta ou excedente', async () => {
    expect((await monday(scheduled(['08:04', '12:00', '13:00']))).toleranceApplied).toBeUndefined();
    expect((await monday(scheduled(['08:00', '10:00', '10:30', '12:30', '13:00', '15:00', '15:30', '17:30']))).toleranceApplied).toBeUndefined();
  });
  it('não mascara divergência entre carga cadastrada e horas programadas', async () => {
    const data = scheduled(['08:04', '12:00', '13:00', '17:00']);
    (data.schedule!.config as any).dias[0].carga = '09:00';
    const row = await monday(data);
    expect(row.faltas).toBe('01:04');
    expect(row.toleranceApplied).toBeUndefined();
  });
  it('usa tolerância do horário atribuído ao funcionário no dia', async () => {
    const data = scheduled(['08:04', '12:00', '13:00', '17:00']);
    const assigned = structuredClone(data.schedule!);
    assigned.id = 'alternate';
    (assigned.config as any).dias[0].tolerancia_falta = 2;
    data.schedules = [assigned];
    data.assignments = [{ schedule_id: 'alternate', status: 'active', valid_from: '2026-11-01', valid_to: null } as never];
    const row = await monday(data);
    expect(row.scheduleId).toBe('alternate');
    expect(row.faltas).toBe('00:04');
  });
  it('aplica tolerância de tipo de dia da escala mensal', async () => {
    const data = scheduled(['08:04', '12:00', '13:00', '17:00']);
    const day = (data.schedule!.config as any).dias[0];
    data.schedule = { id: 'schedule', tipo: 'MENSAL', config: { tipos_dia: [{ ...day, id: 'work', is_folga: false }], escala_padrao: Array(30).fill('work') } } as never;
    expect((await monday(data)).toleranceApplied?.missingMinutes).toBe(4);
  });
  it('recalcula tolerância após alteração manual', async () => {
    const data = scheduled(['08:06', '12:00', '13:00', '17:00']);
    data.timecardEdits = { manualEdits: [{ dateObj: '2026-11-30', field: 'e1', value: '08:04' }], flagOverrides: [], justificativas: [] } as never;
    expect((await monday(data)).toleranceApplied?.missingMinutes).toBe(4);
  });
  it('não abona falta injustificada espelhada pelo cadastro e mantém a ocorrência visível', async () => {
    const data = scheduled([]);
    data.occurrences = [{ status: 'approved', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'leave', minutes_credit: 0, reason: 'FALTA_INJUSTIFICADA — não compareceu', evidence: { legacyTable: 'employee_leaves', legacyId: '1' } } as never];
    const row = await monday(data);
    expect(row.faltas).toBe('08:00');
    expect(row.normais).toBe('');
    expect(row.justificativa?.tipo).toBe('FALTA_INJUSTIFICADA');
  });
  it('suspende crédito em conflito com falta injustificada, preservando ambas evidências', async () => {
    const data = scheduled([]);
    data.occurrences = [
      { status: 'approved', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'leave', minutes_credit: 0, reason: 'FALTA_INJUSTIFICADA', evidence: { legacyTable: 'employee_leaves' } },
      { status: 'approved', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'justification', minutes_credit: 0, reason: 'Atestado', evidence: {} },
    ] as never;
    const row = await monday(data);
    expect(row.faltas).toBe('08:00');
    expect(row.occurrenceConflict).toBe(true);
    expect(row.occurrences).toHaveLength(2);
  });
  it('não confunde afastamento genuíno com a descrição de falta em texto livre', async () => {
    const data = scheduled([]);
    data.occurrences = [{ status: 'approved', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'leave', minutes_credit: 0, reason: 'FALTA_INJUSTIFICADA', evidence: {} } as never];
    expect((await monday(data)).faltas).toBe('');
  });
});
