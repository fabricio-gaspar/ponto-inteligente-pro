import { expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ organization: 'org-a', read: vi.fn(), writes: [] as Array<{ table: string; payload: Record<string, unknown>; filters: Array<[string, unknown]> }> }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => mock.organization }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let write: { table: string; payload: Record<string, unknown>; filters: Array<[string, unknown]> } | undefined;
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
      maybeSingle: () => mock.read(),
      update: (payload: Record<string, unknown>) => { write = { table, payload, filters }; mock.writes.push(write); return query; },
      insert: (payload: Record<string, unknown>) => { write = { table, payload, filters }; mock.writes.push(write); return query; },
      single: async () => ({ data: { id: 'synthetic' }, error: null }),
    };
    return query;
  },
} }));

import { saveTimecardEdits } from '@/services/databaseService';

it('mantém a organização original na leitura, gravação e auditoria após troca durante a operação', async () => {
  let finishRead!: (value: unknown) => void;
  mock.organization = 'org-a';
  mock.writes.length = 0;
  mock.read.mockImplementation(() => new Promise(resolve => { finishRead = resolve; }));
  const saving = saveTimecardEdits({ employee_id: 'employee-a', year: 2026, month: 12, manualEdits: [], flagOverrides: [], justificativas: [], updatedAt: '' });
  mock.organization = 'org-b';
  finishRead({ data: { employee_id: 'employee-a', year: 2026, month: 12 }, error: null });
  await saving;
  expect(mock.writes).toHaveLength(2);
  expect(mock.writes[0].payload.organization_id).toBe('org-a');
  expect(mock.writes[0].filters).toContainEqual(['organization_id', 'org-a']);
  expect(mock.writes[1].payload.organization_id).toBe('org-a');
});
