import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), verify: vi.fn() }));
vi.mock('../../supabase/functions/_shared/access.ts', () => ({ serviceClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../supabase/functions/_shared/asaas.ts', () => ({ validWebhookToken: mocks.verify }));
let handler;
beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (name) => name === 'MASTER_AUTOMATIONS_ENABLED' ? 'true' : 'test' }, serve: (fn) => { handler = fn; } });
  await import('../../supabase/functions/master-jobs/index.ts');
});
beforeEach(() => { vi.clearAllMocks(); mocks.verify.mockResolvedValue(true); mocks.rpc.mockResolvedValue({ data: {}, error: null }); });
it('executa a atualização de feriados junto às demais tarefas', async () => {
  const response = await handler(new Request('http://localhost/', { method: 'POST' }));
  expect(response.status).toBe(200);
  expect(mocks.rpc.mock.calls.map(call => call[0])).toEqual(['master_run_billing_automation', 'master_run_operational_alerts', 'sync_fixed_holidays']);
});
it('informa falha quando a atualização de feriados falha', async () => {
  mocks.rpc.mockImplementation(async (name) => ({ data: null, error: name === 'sync_fixed_holidays' ? { message: 'teste' } : null }));
  expect((await handler(new Request('http://localhost/', { method: 'POST' }))).status).toBe(500);
});
