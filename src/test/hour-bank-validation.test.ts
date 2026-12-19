import { describe, expect, it } from 'vitest';
import { indexJourneyDays, type JourneyDay } from '../../supabase/functions/_shared/journey-days';

const day: JourneyDay = { employeeId: 'synthetic', date: '2026-11-02', revision: 1,
  rest: 'none', credit50: 30, credit70: 0, credit100: 0, used: 15, reason: 'Teste' };
const row = { dateObj: day.date, ex50: '00:30', ex70: '', ex100: '', faltas: '00:15' };

describe('validação de compensação diária', () => {
  it('aceita alocação dentro das horas apuradas', () => {
    expect(indexJourneyDays([day], [row]).get(day.date)).toEqual(day);
  });
  it('recusa uso acima da ausência e uso junto de descanso', () => {
    expect(() => indexJourneyDays([{ ...day, used: 16 }], [row])).toThrow(/Compensação excede/);
    expect(() => indexJourneyDays([{ ...day, rest: 'dsr' }], [row])).toThrow(/Compensação excede/);
  });
  it('recusa crédito acima da faixa e dias duplicados', () => {
    expect(() => indexJourneyDays([{ ...day, credit50: 31 }], [row])).toThrow(/Crédito de banco excede/);
    expect(() => indexJourneyDays([day, day], [row])).toThrow(/duplicada/);
  });
});
