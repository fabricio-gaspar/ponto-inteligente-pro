import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setBiometricAdministrativeAuthorization } from '@/services/biometricAdministrativeAuthorization';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));

describe('RPC de habilitação administrativa', () => {
  beforeEach(() => mocks.rpc.mockReset());

  it.each([true, false])('envia a escolha %s para o funcionário e organização corretos', async (enabled) => {
    mocks.rpc.mockResolvedValue({ error: null });
    await setBiometricAdministrativeAuthorization('tenant-a', 'employee-a', enabled, 'justificativa informada');
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('set_biometric_administrative_authorization', {
      p_organization_id: 'tenant-a', p_employee_id: 'employee-a', p_authorize: enabled,
      p_legal_basis: enabled ? 'justificativa informada' : null,
      p_revocation_reason: enabled ? null : 'justificativa informada',
    });
  });

  it('propaga falha do servidor sem simular sucesso', async () => {
    const error = { message: 'RPC indisponível' };
    mocks.rpc.mockResolvedValue({ error });
    await expect(setBiometricAdministrativeAuthorization('tenant-a', 'employee-a', true, 'justificativa')).rejects.toEqual(error);
  });
});
