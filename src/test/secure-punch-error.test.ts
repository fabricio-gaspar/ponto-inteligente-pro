import { expect, it, vi } from 'vitest';
import { recordSecurePunch } from '@/services/securePunchService';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => 'org' }));
vi.mock('@/services/kioskDeviceService', () => ({ kioskDeviceHeaders: () => ({}) }));
vi.mock('@/services/offlineStorage', () => ({ savePunch: vi.fn() }));

it('mostra a razão informada pelo servidor quando a empresa exige localização', async () => {
  const context = new Response(JSON.stringify({ error: 'Localização obrigatória para este estabelecimento.' }), {
    status: 422, headers: { 'Content-Type': 'application/json' },
  });
  mocks.invoke.mockResolvedValue({ data: null, error: { message: 'Erro genérico', context } });
  await expect(recordSecurePunch({ employeeId: 'person', type: 'ENTRADA' })).rejects.toThrow(
    'Localização obrigatória para este estabelecimento.',
  );
});
