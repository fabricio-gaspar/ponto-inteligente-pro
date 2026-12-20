import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CustomerPasswordReset } from '@/pages/master/CustomerPasswordReset';
const state = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke } } }));
function fill(confirm: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha do gestor ou administrador' }));
  fireEvent.change(screen.getByLabelText('E-mail do gestor ou administrador'), { target: { value: 'admin@example.test' } });
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Solicitação de suporte' } });
  fireEvent.change(screen.getByLabelText('Sua senha Master'), { target: { value: 'senha-master' } });
  fireEvent.change(screen.getByLabelText('Nova senha do gestor ou administrador'), { target: { value: 'nova-senha-123' } });
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }));
}
describe('redefinição de senha do cliente', () => {
  beforeEach(() => { cleanup(); vi.clearAllMocks(); });
  it('não envia dados quando as senhas não coincidem', async () => {
    render(<CustomerPasswordReset organizationId="org-1" />); fill('outra-senha-123');
    expect(await screen.findByRole('alert')).toHaveTextContent('coincidir');
    expect(state.invoke).not.toHaveBeenCalled();
  });
  it('não informa sucesso quando o serviço rejeita a alteração', async () => {
    state.invoke.mockResolvedValue({ data: null, error: new Error('blocked') });
    render(<CustomerPasswordReset organizationId="org-1" />); fill('nova-senha-123');
    await waitFor(() => expect(state.invoke).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível');
    expect(screen.queryByText('Senha do gestor ou administrador alterada.')).not.toBeInTheDocument();
  });
  it('mostra sucesso apenas após confirmação do serviço', async () => {
    state.invoke.mockResolvedValue({ data: { success: true, auditRecorded: true }, error: null });
    render(<CustomerPasswordReset organizationId="org-1" />); fill('nova-senha-123');
    expect(await screen.findByRole('status')).toHaveTextContent('Senha do gestor ou administrador alterada.');
    expect(screen.getByLabelText('Sua senha Master')).toHaveValue('');
  });
});
