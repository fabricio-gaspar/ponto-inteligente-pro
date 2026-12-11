import { describe, expect, it } from 'vitest';
import { calculateTimecard, type TimecardCalculationInput } from '../../supabase/functions/_shared/timecard-calculation';
function input(): TimecardCalculationInput {
  return {
    employee: { id: 'employee', empresa_id: 'company', horario_id: 'schedule' } as never,
    schedule: { id: 'schedule', tipo: 'SEMANAL', config: { dias: [{ dia: 1, carga: '08:00', is_extra: false }] } } as never,
    year: 2026, month: 11, timezone: 'America/Sao_Paulo', holidays: [], occurrences: [], assignments: [], dayOverrides: [],
    schedules: [], timecardEdits: null, escalaMensal: null, allMonthlySchedules: [],
    punches: ['08:00','10:00','10:30','12:30','13:00','15:00','15:30','17:30'].map((clock, index) => ({ id: String(index), timestamp: `2026-11-30T${clock}:00-03:00`, employee_id: 'employee' } as never)),
  };
}
describe('integridade da evidência de cartão', () => {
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
  it('ocorrência pendente não abona faltas no cálculo compartilhado', async () => {
    const data = input(); data.punches = [];
    data.occurrences = [{ status: 'pending', starts_on: '2026-11-30', ends_on: '2026-11-30', occurrence_type: 'leave', minutes_credit: 0 } as never];
    expect((await calculateTimecard(data)).rows.find(row => row.dateObj === '2026-11-30').faltas).toBe('08:00');
  });
});
