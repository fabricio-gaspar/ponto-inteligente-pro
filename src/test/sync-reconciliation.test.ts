import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ pending: vi.fn(), reconcile: vi.fn(), record: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/services/kioskDirectoryService', () => ({ loadKioskDirectory: vi.fn() }));
vi.mock('@/services/offlineStorage', () => ({ getUnsyncedPunches: mocks.pending, reconcileSyncedPunch: mocks.reconcile, replaceCachedEmployees: vi.fn() }));
vi.mock('@/services/securePunchService', () => ({ recordSecurePunch: mocks.record }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => 'org', organizationStorageKey: (key: string) => key }));
import { syncPendingPunches } from '@/services/syncService';
const local = { id: 'local', employee_id: 'employee', timestamp: '2026-11-30T22:00:00Z', type: 'ENTRADA', idempotency_key: 'stable-key' };
const server = { ...local, id: 'server', nsr: 42, hash: 'server-hash', synced: true, organization_id: 'org' };
describe('reconciliação da fila offline', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.pending.mockResolvedValue([local]); mocks.record.mockResolvedValue({ punch: server }); mocks.reconcile.mockResolvedValue(undefined); });
  it('reutiliza chave e horário originais e grava NSR e hash do servidor', async () => {
    expect(await syncPendingPunches()).toBe(1);
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ capturedAt: local.timestamp, idempotencyKey: 'stable-key' }));
    expect(mocks.reconcile).toHaveBeenCalledWith('local', server);
  });
  it('mantém pendência quando a gravação local da confirmação falha', async () => {
    mocks.reconcile.mockRejectedValue(new Error('Falha local'));
    expect(await syncPendingPunches()).toBe(0);
  });
});