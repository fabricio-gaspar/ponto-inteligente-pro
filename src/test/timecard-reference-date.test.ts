import { beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: fixtures.invoke } } }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => 'org' }));
vi.mock('@/services/attendanceOccurrenceService', () => ({ listAttendanceOccurrences: async () => [] }));
vi.mock('@/services/employeeScheduleService', () => ({ listEmployeeScheduleAssignments: async () => [], listEmployeeScheduleDayOverrides: async () => [] }));
vi.mock('@/services/overtimeRuleService', () => ({ listOvertimeRuleVersions: async () => [] }));
vi.mock('@/services/databaseService', () => ({
  getEmployeeById: async () => ({ id: 'employee', empresa_id: 'company', horario_id: 'schedule' }),
  getScheduleById: async () => ({ id: 'schedule', tipo: 'SEMANAL', config: { dias: [{ dia: 1, carga: '08:00', is_extra: false }] } }),
  getPunchesByEmployee: async () => [], getHolidays: async () => [], getSchedules: async () => [],
  getEscalaMensal: async () => null, getTimecardEdits: async () => null, getMonthlySchedulesForCompany: async () => [],
}));
import { generateTimecard } from '@/services/timecardService';

describe('data de referência da prévia', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it('usa a data do servidor e não o relógio do navegador', async () => {
    fixtures.invoke.mockResolvedValue({ data: { asOfDate: '2026-11-29', timezone: 'America/Sao_Paulo' }, error: null });
    const card = await generateTimecard('employee', 2026, 11);
    expect(fixtures.invoke).toHaveBeenCalledWith('close-period', { body: { action: 'reference-date', organizationId: 'org' } });
    expect(card?.rows.find(row => row.dateObj === '2026-11-30')?.faltas).toBe('');
  });
  it('não produz prévia se a data do servidor não estiver disponível', async () => {
    fixtures.invoke.mockResolvedValue({ data: null, error: new Error('indisponível') });
    await expect(generateTimecard('employee', 2026, 11)).rejects.toThrow('data de referência do servidor');
  });
});
