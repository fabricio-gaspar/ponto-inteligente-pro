import { describe, expect, it, vi } from 'vitest';
import { executePasswordReset } from '../../supabase/functions/master-customer-password/workflow';

function operations() {
  return { verify: vi.fn().mockResolvedValue(true), prepare: vi.fn().mockResolvedValue('target'), update: vi.fn().mockResolvedValue(true), audit: vi.fn().mockResolvedValue(true) };
}

describe('autorização da redefinição de senha', () => {
  it('interrompe antes de consultar o alvo se a reautenticação falhar', async () => {
    const ops = operations(); ops.verify.mockResolvedValue(false);
    await expect(executePasswordReset(ops)).rejects.toThrow();
    expect(ops.prepare).not.toHaveBeenCalled(); expect(ops.update).not.toHaveBeenCalled();
  });
  it('nunca altera senha para alvo não autorizado', async () => {
    const ops = operations(); ops.prepare.mockResolvedValue(null);
    await expect(executePasswordReset(ops)).rejects.toThrow();
    expect(ops.update).not.toHaveBeenCalled(); expect(ops.audit).not.toHaveBeenCalled();
  });
  it('audita falha sem informar sucesso', async () => {
    const ops = operations(); ops.update.mockResolvedValue(false);
    await expect(executePasswordReset(ops)).rejects.toThrow();
    expect(ops.audit).toHaveBeenCalledWith('target', false);
  });
  it('informa quando a alteração teve sucesso mas a auditoria falhou', async () => {
    const ops = operations(); ops.audit.mockRejectedValue(new Error('audit failed'));
    await expect(executePasswordReset(ops)).resolves.toEqual({ success: true, auditRecorded: false });
  });
});
