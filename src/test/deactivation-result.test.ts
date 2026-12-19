import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ result: vi.fn(), filters: [] as Array<[string, unknown]>, update: vi.fn() }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => 'org-a' }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
  const chain = { update: (data: unknown) => { mock.update(data); return chain; }, eq: (name: string, value: unknown) => { mock.filters.push([name, value]); return chain; }, select: () => chain, maybeSingle: () => mock.result() };
  return chain;
} } }));
import { deleteCompany, deleteSchedule } from '@/services/databaseService';
beforeEach(() => { mock.filters.length = 0; mock.result.mockReset(); mock.update.mockReset(); });
it.each([deleteCompany, deleteSchedule])('não informa sucesso quando nenhum registro foi alterado', async (deactivate) => {
  mock.result.mockResolvedValue({ data: null, error: null });
  expect(await deactivate('missing')).toBe(false);
  expect(mock.filters).toContainEqual(['organization_id', 'org-a']);
  expect(mock.filters).toContainEqual(['id', 'missing']);
});
it('confirma desativação somente com registro retornado', async () => {
  mock.result.mockResolvedValue({ data: { id: 'schedule' }, error: null });
  expect(await deleteSchedule('schedule')).toBe(true);
  expect(mock.update).toHaveBeenCalledWith({ desativado: true });
});
