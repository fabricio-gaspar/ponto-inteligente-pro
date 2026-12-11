import { describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/services/kioskDeviceService', () => ({ kioskDeviceHeaders: () => ({ 'x-device-id': 'device' }) }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => 'org' }));
import { loadKioskDirectory } from '@/services/kioskDirectoryService';
describe('diretório mínimo de quiosque', () => {
  it('consulta o serviço autorizado com organização, terminal e matrícula', async () => {
    mocks.invoke.mockResolvedValue({ data: { employees: [{ id: 'employee', nome: 'Synthetic', matricula: '1' }] }, error: null });
    expect(await loadKioskDirectory('1')).toHaveLength(1);
    expect(mocks.invoke).toHaveBeenCalledWith('kiosk-directory', { headers: { 'x-device-id': 'device' }, body: { organizationId: 'org', registration: '1' } });
  });
  it('não declara diretório vazio quando o servidor nega acesso', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('Forbidden') });
    await expect(loadKioskDirectory()).rejects.toThrow('diretório autorizado');
  });
});
