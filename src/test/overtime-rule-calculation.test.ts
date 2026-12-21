import { describe, expect, it } from 'vitest';
import { calculateTimecard, type TimecardCalculationInput } from '../../supabase/functions/_shared/timecard-calculation';
import {
  effectiveOvertimeRule, overtimeConfigForDate, validateOvertimeRuleVersions,
  type OvertimeRuleVersion,
} from '../../supabase/functions/_shared/overtime-rules';
import { calculateRow } from '../../supabase/functions/_shared/calculation-engine';

const rule = (changes: Partial<OvertimeRuleVersion> = {}): OvertimeRuleVersion => ({
  id: 'rule-1', organization_id: 'org-a', revision: 1, effective_from: '2026-11-15',
  weekday_percent: 100, saturday_percent: 50, sunday_percent: 70,
  holiday_percent: 50, day_off_percent: 70, ...changes,
});

function input(): TimecardCalculationInput {
  const schedule = {
    id: 'schedule', tipo: 'SEMANAL',
    horas_extras_config: { tipos_dia: { dias_uteis: { faixas: [{ acima_de: 0, coluna: 100 }] } } },
    config: { dias: [1, 2, 3, 4, 5].map((dia) => ({ dia, carga: '08:00', is_extra: false })) },
  };
  return {
    employee: { id: 'employee', empresa_id: 'company', horario_id: 'schedule' } as never,
    schedule: schedule as never, year: 2026, month: 11, timezone: 'America/Sao_Paulo',
    asOfDate: '2026-12-01', holidays: [], occurrences: [], assignments: [], dayOverrides: [],
    schedules: [], timecardEdits: null, escalaMensal: null, allMonthlySchedules: [],
    punches: ['09', '16', '23', '30'].flatMap((day) => ['08:00', '19:00'].map((clock, index) => ({
      id: `${day}-${index}`, timestamp: `2026-11-${day}T${clock}:00-03:00`, employee_id: 'employee',
    } as never))),
  };
}

describe('regras versionadas de horas extras', () => {
  it('mantém padrões históricos, usa vigência por dia e resolve correções pela revisão', async () => {
    const data = input();
    data.overtimeRules = [
      rule({ id: 'new', revision: 3, effective_from: '2026-11-25', weekday_percent: 100 }),
      rule({ id: 'corrected', revision: 2, weekday_percent: 70 }),
      rule(),
    ];
    const card = await calculateTimecard(data);
    const values = (day: string) => {
      const row = card.rows.find((item) => item.dateObj === `2026-11-${day}`)!;
      return [row.ex50, row.ex70, row.ex100];
    };
    expect(values('09')).toEqual(['03:00', '', '']);
    expect(values('16')).toEqual(['', '03:00', '']);
    expect(values('23')).toEqual(['', '03:00', '']);
    expect(values('30')).toEqual(['', '', '03:00']);
    expect(effectiveOvertimeRule(data.overtimeRules, '2026-11-15')?.id).toBe('corrected');
  });

  it('sem regra nova, não ativa faixas legadas por horário', async () => {
    const card = await calculateTimecard(input());
    const row = card.rows.find((item) => item.dateObj === '2026-11-30')!;
    expect([row.ex50, row.ex70, row.ex100]).toEqual(['03:00', '', '']);
  });

  it.each([
    ['UTIL', 'ex100'], ['SABADO', 'ex50'], ['DOMINGO', 'ex70'],
    ['FERIADO', 'ex50'], ['FOLGA', 'ex70'],
  ] as const)('aplica a coluna por tipo de dia %s', (dayType, column) => {
    const row = { dateObj: '2026-11-16', e1: '08:00', s1: '19:00', e2: '', s2: '', e3: '', s3: '', folga: false } as never;
    const result = calculateRow(row, 480, dayType, overtimeConfigForDate([rule()], '2026-11-16'));
    expect(result[column]).toBe('03:00');
    expect(['ex50', 'ex70', 'ex100'].filter((key) => result[key as 'ex50' | 'ex70' | 'ex100'])).toEqual([column]);
  });

  it('mantém a regra na folga atribuída e após edição manual', async () => {
    const data = input();
    data.overtimeRules = [rule()];
    data.dayOverrides = [{ date: '2026-11-16', work_date: '2026-11-16', is_day_off: true, status: 'active' } as never];
    data.timecardEdits = { manualEdits: [{ dateObj: '2026-11-23', field: 's1', value: '18:00' }], flagOverrides: [], justificativas: [] } as never;
    const card = await calculateTimecard(data);
    const off = card.rows.find((item) => item.dateObj === '2026-11-16')!;
    const edited = card.rows.find((item) => item.dateObj === '2026-11-23')!;
    expect([off.tipoExtra, off.ex70]).toEqual(['FOLGA', '11:00']);
    expect([edited.ex50, edited.ex100]).toEqual(['', '02:00']);
  });

  it('preserva folga planejada aos sábados e feriados antes e depois da vigência', async () => {
    const data = input();
    data.overtimeRules = [rule({ holiday_percent: 100 })];
    data.holidays = [{ id: 'holiday', data: '2026-11-28', empresa_id: 'company', descricao: 'Feriado' }];
    data.punches = ['07', '21', '28'].flatMap((day) => ['08:00', '10:00'].map((clock, index) => ({
      id: `special-${day}-${index}`, timestamp: `2026-11-${day}T${clock}:00-03:00`, employee_id: 'employee',
    } as never)));
    data.dayOverrides = ['07', '21', '28'].map((day) => ({ work_date: `2026-11-${day}`, is_day_off: true, schedule_id: null, status: 'active' } as never));
    const card = await calculateTimecard(data);
    const historical = card.rows.find((item) => item.dateObj === '2026-11-07')!;
    const saturday = card.rows.find((item) => item.dateObj === '2026-11-21')!;
    const holiday = card.rows.find((item) => item.dateObj === '2026-11-28')!;
    expect([historical.tipoExtra, historical.ex100]).toEqual(['FOLGA', '02:00']);
    expect([saturday.tipoExtra, saturday.ex50, saturday.ex70]).toEqual(['FOLGA', '', '02:00']);
    expect([holiday.tipoExtra, holiday.ex70, holiday.ex100]).toEqual(['FOLGA', '02:00', '']);
  });

  it('mantém folga manual no sábado e respeita o feriado na marcação manual', async () => {
    const data = input();
    data.overtimeRules = [rule({ holiday_percent: 100 })];
    data.holidays = [{ id: 'holiday', data: '2026-11-28', empresa_id: 'company', descricao: 'Feriado' }];
    data.punches = ['21', '28'].flatMap((day) => ['08:00', '10:00'].map((clock, index) => ({ id: `${day}-${index}`, timestamp: `2026-11-${day}T${clock}:00-03:00`, employee_id: 'employee' } as never)));
    data.timecardEdits = { manualEdits: [], flagOverrides: ['21', '28'].map((day) => ({ dateObj: `2026-11-${day}`, field: 'isFolga', value: true })), justificativas: [] } as never;
    const card = await calculateTimecard(data);
    const saturday = card.rows.find((item) => item.dateObj === '2026-11-21')!;
    const holiday = card.rows.find((item) => item.dateObj === '2026-11-28')!;
    expect([saturday.tipoExtra, saturday.ex50, saturday.ex70]).toEqual(['FOLGA', '', '02:00']);
    expect([holiday.tipoExtra, holiday.ex100]).toEqual(['FERIADO', '02:00']);
  });

  it('na escala, prioriza sábado sobre folga e feriado sobre sábado', async () => {
    const data = input();
    data.overtimeRules = [rule({ holiday_percent: 100 })];
    data.holidays = [{ id: 'holiday', data: '2026-11-28', empresa_id: 'company', descricao: 'Feriado' }];
    data.punches = ['21', '28'].flatMap((day) => ['08:00', '10:00'].map((clock, index) => ({ id: `${day}-${index}`, timestamp: `2026-11-${day}T${clock}:00-03:00`, employee_id: 'employee' } as never)));
    const card = await calculateTimecard(data);
    const saturday = card.rows.find((item) => item.dateObj === '2026-11-21')!;
    const holiday = card.rows.find((item) => item.dateObj === '2026-11-28')!;
    expect([saturday.tipoExtra, saturday.ex50]).toEqual(['SABADO', '02:00']);
    expect([holiday.tipoExtra, holiday.ex100]).toEqual(['FERIADO', '02:00']);
  });

  it('rejeita dados inválidos e regras de outra organização', () => {
    expect(validateOvertimeRuleVersions([rule()], 'org-a')).toHaveLength(1);
    expect(() => validateOvertimeRuleVersions([rule()], 'org-b')).toThrow(/outra organização/);
    expect(() => validateOvertimeRuleVersions([rule({ weekday_percent: 120 as never })], 'org-a')).toThrow(/inválida/);
    expect(() => validateOvertimeRuleVersions([rule({ effective_from: '2026-02-30' })], 'org-a')).toThrow(/inválida/);
  });
});
