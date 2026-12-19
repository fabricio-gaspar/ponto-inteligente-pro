import { expect, it } from 'vitest';
import { activeAttendancePercentage, dashboardDates } from '@/lib/dashboardMetrics';

it('usa o dia civil da empresa em vez do relógio do navegador', () => {
  const dates = dashboardDates(new Date('2027-01-01T01:00:00Z'), 'America/Sao_Paulo');
  expect(dates.today).toBe('2026-12-31');
  expect(dates.days).toEqual(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  expect(dates.queryStart).toBe('2026-12-23');
  expect(dates.queryEnd).toBe('2027-01-02');
});

it('conta apenas funcionários ativos, sem duplicar quem tem várias batidas', () => {
  expect(activeAttendancePercentage(['a', 'b'], ['a', 'a', 'inativo'])).toBe(50);
  expect(activeAttendancePercentage(['a'], ['a', 'inativo'])).toBe(100);
  expect(activeAttendancePercentage([], ['inativo'])).toBe(0);
});
