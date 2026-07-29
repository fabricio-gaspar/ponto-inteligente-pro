import { describe, expect, it } from 'vitest';
import {
  calcDiff,
  calculateBancoHoras,
  calculateRow,
  formatSaldoBancoHoras,
  toHHMM,
  toMins,
} from '@/services/calculationEngine';
import {
  groupPunchesByWorkday,
  workedMinutes,
  zonedTime,
} from '@/services/workdayService';
import type { Punch, PointRow } from '@/types';

function punch(id: string, timestamp: string): Punch {
  return {
    id,
    employee_id: 'employee-1',
    timestamp,
    type: Number(id) % 2 === 0 ? 'SAIDA' : 'ENTRADA',
    hash: id,
    synced: true,
    created_at: timestamp,
  };
}

const baseRow: PointRow = {
  dateObj: '2026-07-29',
  day: '29',
  weekday: 'Qua',
  e1: '08:00',
  s1: '12:00',
  e2: '13:00',
  s2: '17:00',
  e3: '',
  s3: '',
  folga: false,
  isSpecialDay: false,
};

describe('motor de jornada', () => {
  it('converte horas sem aceitar minutos negativos', () => {
    expect(toMins('08:30')).toBe(510);
    expect(toHHMM(510)).toBe('08:30');
    expect(toHHMM(-30)).toBe('');
    expect(formatSaldoBancoHoras(-30)).toBe('-00:30');
  });

  it('calcula período atravessando meia-noite', () => {
    expect(calcDiff('23:30', '01:15')).toBe(105);
  });

  it('calcula jornada regular sem falta ou extra', () => {
    const row = calculateRow(baseRow, 480);
    expect(row.normais).toBe('08:00');
    expect(row.faltas).toBe('');
    expect(row.ex50).toBe('');
  });

  it('soma múltiplos pares de marcações', () => {
    const punches = [
      punch('1', '2026-07-29T11:00:00Z'),
      punch('2', '2026-07-29T15:00:00Z'),
      punch('3', '2026-07-29T16:00:00Z'),
      punch('4', '2026-07-29T20:00:00Z'),
      punch('5', '2026-07-29T21:00:00Z'),
      punch('6', '2026-07-29T22:30:00Z'),
    ];
    expect(workedMinutes(punches)).toBe(570);
  });

  it('mantém batidas após a meia-noite no dia operacional anterior', () => {
    const grouped = groupPunchesByWorkday([
      punch('1', '2026-07-30T01:00:00-03:00'),
      punch('2', '2026-07-30T04:00:00-03:00'),
      punch('3', '2026-07-30T07:00:00-03:00'),
    ], 'America/Sao_Paulo');

    expect(grouped.get('2026-07-29')).toHaveLength(2);
    expect(grouped.get('2026-07-30')).toHaveLength(1);
  });

  it('formata horário no fuso da organização', () => {
    expect(zonedTime('2026-07-29T12:30:00Z', 'America/Sao_Paulo')).toBe('09:30');
  });

  it('apura banco de horas positivo e negativo', () => {
    const positive = calculateRow({ ...baseRow, s2: '18:00' }, 480);
    const negative = calculateRow({ ...baseRow, s2: '16:00' }, 480);
    expect(calculateBancoHoras([positive]).saldo).toBe(60);
    expect(calculateBancoHoras([negative]).saldo).toBe(-60);
  });
});
