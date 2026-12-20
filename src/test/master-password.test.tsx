import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import MasterPassword from '@/pages/master/MasterPassword';

const state = vi.hoisted(() => ({ verify: vi.fn(), update: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'master-1', email: 'owner@example.test' } }) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { signInWithPassword: state.verify } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { updateUser: state.update } } }));

function fill() {
  fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: 'senha-atual-123' } });
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'senha-nova-123' } });
  fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: 'senha-nova-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }));
}
describe('alteração de senha do master', () => {
  beforeEach(() => { cleanup(); vi.clearAllMocks(); });
  it('não altera a senha quando a confirmação da senha atual falha', async () => {
    state.verify.mockResolvedValue({ error: new Error('invalid'), data: { user: null } });
    render(<MasterPassword />); fill();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar');
    expect(state.update).not.toHaveBeenCalled();
  });
  it('altera somente após confirmar a conta e limpa os campos', async () => {
    state.verify.mockResolvedValue({ error: null, data: { user: { id: 'master-1' } } });
    state.update.mockResolvedValue({ error: null });
    render(<MasterPassword />); fill();
    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('Senha alterada com sucesso');
    expect(screen.getByLabelText('Senha atual')).toHaveValue('');
    expect(screen.getByLabelText('Nova senha')).toHaveValue('');
  });
});
