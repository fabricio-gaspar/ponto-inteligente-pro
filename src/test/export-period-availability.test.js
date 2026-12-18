import { beforeAll, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../supabase/functions/_shared/http.ts';

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), client: vi.fn() }));
vi.mock('../../supabase/functions/_shared/access.ts', () => ({ authorizeUser: mocks.authorize, serviceClient: mocks.client }));
let handler;
beforeAll(async () => {
  vi.stubGlobal('Deno', { serve: (callback) => { handler = callback; }, env: { get: () => undefined } });
  await import('../../supabase/functions/export-period/index.ts');
});
describe('disponibilidade dos arquivos fiscais', () => {
  it.each(['afd', 'aej'])('bloqueia %s após a autorização até a validação fiscal', async (format) => {
    mocks.authorize.mockResolvedValue({ userId: 'manager' });
    const response = await handler(new Request('http://localhost/export-period', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organizationId: 'org', companyId: 'company', month: '2026-11', format }) }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/certificado/);
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it('respeita a autorização antes de consultar dados ou liberar o formato', async () => {
    mocks.authorize.mockRejectedValueOnce(new HttpError(403, 'Sem permissão'));
    const response = await handler(new Request('http://localhost/export-period', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organizationId: 'org', companyId: 'company', month: '2026-11', format: 'afd' }) }));
    expect(response.status).toBe(403);
    expect(mocks.client).not.toHaveBeenCalled();
  });
});
