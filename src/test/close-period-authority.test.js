import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), client: vi.fn(), rpc: vi.fn(), tables: {} }));
vi.mock('../../supabase/functions/_shared/access.ts', () => ({ authorizeUser: mocks.authorize, serviceClient: mocks.client }));
let handler;
const org = '20000000-0000-4000-8000-000000000001';
const company = '30000000-0000-4000-8000-000000000001';
const employee = '40000000-0000-4000-8000-000000000001';
function query(table) {
  let one = false;
  const chain = {};
  for (const method of ['select', 'eq', 'in', 'or', 'gte', 'lte', 'lt', 'order', 'range']) chain[method] = () => chain;
  chain.single = () => { one = true; return chain; };
  chain.then = (resolve) => Promise.resolve({ data: one ? mocks.tables[table]?.[0] : mocks.tables[table] || [], error: null }).then(resolve);
  return chain;
}
beforeAll(async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('Deno', { env: { get: () => undefined }, serve: (callback) => { handler = callback; } });
  await import('../../supabase/functions/close-period/index.ts');
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ userId: 'manager' });
  mocks.rpc.mockResolvedValue({ data: { id: 'closure' }, error: null });
  mocks.client.mockReturnValue({ from: query, rpc: mocks.rpc });
  mocks.tables = {
    employees: [{ id: employee, nome: 'Synthetic', empresa_id: company, horario_id: 'schedule', ativo: true }],
    companies: [{ id: company, nome: 'Synthetic', cnpj: '00000000000000', rep_config: {} }],
    organizations: [{ id: org, nome: 'Synthetic', timezone: 'America/Sao_Paulo' }],
    schedules: [{ id: 'schedule', tipo: 'SEMANAL', config: { dias: [{ dia: 1, carga: '08:00', is_extra: false }] } }],
    punches: [{ id: 'in', employee_id: employee, timestamp: '2026-11-30T11:00:00Z' }, { id: 'out', employee_id: employee, timestamp: '2026-11-30T19:00:00Z' }],
  };
});
function request(extra = {}) {
  return new Request('http://localhost/close-period', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'close', organizationId: org, companyId: company, startsOn: '2026-11-01', endsOn: '2026-11-30', ...extra }) });
}
describe('fechamento calculado no servidor', () => {
  it('ignora totais fabricados pelo cliente e calcula a partir das marcações autorizadas', async () => {
    const response = await handler(request({ timecards: [{ employeeId: employee, rows: [], summary: { normais: '999:00' } }] }));
    expect(response.status).toBe(201);
    const snapshot = mocks.rpc.mock.calls[0][1].p_snapshot;
    expect(snapshot.calculationSource).toBe('server-shared-engine-v1');
    expect(snapshot.employees[0].rows.find((row) => row.dateObj === '2026-11-30').normais).toBe('08:00');
    expect(snapshot.employees[0].summary.normais).toBe('08:00');
  });
  it('não fecha competência parcial', async () => {
    const response = await handler(request({ endsOn: '2026-11-29' }));
    expect(response.status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('não congela ocorrências ainda pendentes', async () => {
    mocks.tables.attendance_occurrences = [{ employee_id: employee, status: 'pending' }];
    expect((await handler(request())).status).toBe(409);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});