import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHmac, webcrypto } from 'node:crypto';
import postgres from 'postgres';
import { PostgrestClient } from '@supabase/postgrest-js';

// The handler, HTTP/PostgREST and PostgreSQL are real; authentication is stubbed.
// This test refuses any non-local, non-disposable database.
const apiUrl = process.env.PONTO_TEST_POSTGREST_URL;
const dbUrl = process.env.PONTO_TEST_DATABASE_URL;
const enabled = process.env.PONTO_TEST_DISPOSABLE === '1' && apiUrl && dbUrl;
const mocks = vi.hoisted(() => ({ authorize: vi.fn(), client: vi.fn() }));
vi.mock('../../supabase/functions/_shared/access.ts', () => ({ authorizeUser: mocks.authorize, serviceClient: mocks.client }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => '20000000-0000-4000-8000-000000000001' }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (...args) => mocks.client().from(...args),
  functions: { invoke: async (_name, { body }) => {
    const response = await handler(request(body));
    const data = await response.json();
    return response.ok ? { data, error: null } : { data: null, error: data };
  } },
} }));
const org = '20000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000001';
let handler, pg, api, company, employee, generateTimecard;
function request(body) {
  return new Request('http://localhost/close-period', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organizationId: org, ...body }) });
}
function key() {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const input = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ role: 'service_role' })}`;
  return `${input}.${createHmac('sha256', 'temporary-local-test-secret-32-bytes-min').update(input).digest('base64url')}`;
}
describe.skipIf(!enabled)('handler com PostgREST e PostgreSQL 17 descartável', () => {
  beforeAll(async () => {
    const db = new URL(dbUrl); const rest = new URL(apiUrl);
    if (!['localhost', '127.0.0.1'].includes(db.hostname) || db.pathname !== '/ponto_test' || !['localhost', '127.0.0.1'].includes(rest.hostname)) throw new Error('Destino de teste recusado');
    pg = postgres(dbUrl, { max: 2, onnotice: () => {} });
    [{ id: company }] = await pg`SELECT id FROM public.companies WHERE organization_id=${org} AND nome='Empresa A'`;
    [{ id: employee }] = await pg`SELECT id FROM public.employees WHERE organization_id=${org} AND matricula='QA-1'`;
    api = new PostgrestClient(apiUrl, { headers: { Authorization: `Bearer ${key()}` } });
    mocks.authorize.mockResolvedValue({ userId: actor });
    mocks.client.mockReturnValue(api);
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('Deno', { env: { get: () => undefined }, serve: (callback) => { handler = callback; } });
    await import('../../supabase/functions/close-period/index.ts');
    ({ generateTimecard } = await import('@/services/timecardService'));
  });
  afterAll(async () => { if (pg) await pg.end(); });
  it('fornece data real da organização a partir do banco', async () => {
    const response = await handler(request({ action: 'reference-date' }));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.timezone).toBe('America/Sao_Paulo');
    expect(data.asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('recusa concorrência após cálculo e fecha após nova leitura', async () => {
    let changed = false;
    const instrumented = {
      from: (...args) => api.from(...args),
      rpc: async (name, args) => {
        if (name === 'close_period_secure' && !changed) {
          changed = true;
          await pg`UPDATE public.organizations SET nome=nome || ' alteração concorrente' WHERE id=${org}`;
        }
        return await api.rpc(name, args);
      },
    };
    mocks.client.mockReturnValue(instrumented);
    const [{ year }] = await pg`SELECT y AS year FROM generate_series(2000, 2020) y WHERE NOT EXISTS (SELECT FROM public.period_closures WHERE organization_id=${org} AND status='closed' AND starts_on=make_date(y,2,1)) ORDER BY y LIMIT 1`;
    const period = { action: 'close', companyId: company, startsOn: `${year}-02-01`, endsOn: `${year}-02-${year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? '29' : '28'}` };
    const rejected = await handler(request(period));
    expect(rejected.status).toBe(409);
    expect((await rejected.json()).error).toMatch(/evidências mudaram/i);
    const [{ count: rejectedCount }] = await pg`SELECT count(*)::int AS count FROM public.period_closures WHERE organization_id=${org} AND starts_on=${period.startsOn}::date AND status='closed'`;
    expect(rejectedCount).toBe(0);
    mocks.client.mockReturnValue(api);
    const preview = await generateTimecard(employee, year, 2);
    const accepted = await handler(request(period));
    expect(accepted.status).toBe(201);
    const [{ snapshot }] = await pg`SELECT snapshot FROM public.period_closures WHERE organization_id=${org} AND starts_on=${period.startsOn}::date AND status='closed'`;
    expect(snapshot.sourceEvidenceRevision).toMatch(/^[0-9]+$/);
    expect(snapshot.organization.timezone).toBe('America/Sao_Paulo');
    const frozen = snapshot.employees.find(item => item.employeeId === employee);
    expect(frozen.rows).toEqual(preview.rows);
    expect(frozen.summary).toEqual(preview.summary);
    expect(snapshot.asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
