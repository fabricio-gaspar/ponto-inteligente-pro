import { describe, expect, it } from 'vitest';
import { monthBounds, punchQueryBounds } from '@/services/periodBounds';
import { groupPunchesByWorkday } from '@/services/workdayService';
import { calcularAdicionalNoturno } from '@/services/calculationEngine';

describe('competência e hora noturna reduzida', () => {
  it.each([[2026, 2, '2026-02-28'], [2028, 2, '2028-02-29'], [2026, 4, '2026-04-30'], [2026, 12, '2026-12-31']])(
    'usa o último dia real de %i/%i', (year, month, end) => {
      expect(monthBounds(Number(year), Number(month)).endsOn).toBe(end);
    });
  it('rejeita competência impossível', () => {
    expect(() => monthBounds(2026, 13)).toThrow('Competência inválida');
  });
  it('inclui madrugada do mês seguinte na última jornada do mês', () => {
    const bounds = punchQueryBounds(2026, 11);
    expect(bounds).toEqual({ startsOn: '2026-10-30', endsOn: '2026-12-02' });
    const punch = { timestamp: '2026-12-01T03:00:00-03:00' };
    expect(punch.timestamp.slice(0, 10) <= bounds.endsOn).toBe(true);
    expect(groupPunchesByWorkday([punch as never], 'America/Sao_Paulo').get('2026-11-30')).toHaveLength(1);
  });
  it('converte 22h–5h em oito horas noturnas de 52m30s', () => {
    expect(calcularAdicionalNoturno('22:00', '05:00', '', '', '', '', 420)).toEqual({ noturnasNormais: 480, noturnasExtras: 0 });
  });
  it('não aplica redução a horário diurno', () => {
    expect(calcularAdicionalNoturno('08:00', '17:00', '', '', '', '', 480)).toEqual({ noturnasNormais: 0, noturnasExtras: 0 });
  });
  it('conserva minutos noturnos totais na distribuição entre normais e extras', () => {
    const result = calcularAdicionalNoturno('22:00', '05:00', '', '', '', '', 210);
    expect(result).toEqual({ noturnasNormais: 240, noturnasExtras: 240 });
  });
});