import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Auth from '@/pages/Auth';

const state = vi.hoisted(() => ({
  unavailable: false,
  notFound: false,
  signIn: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/hooks/useTenantBranding', () => ({ useTenantBranding: () => ({ branding: null, pending: false, unavailable: state.unavailable, notFound: state.notFound }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { signInWithPassword: state.signIn } } }));

function showLogin() {
  render(<MemoryRouter initialEntries={['/auth?empresa=empresa-teste']}><Routes>
    <Route path="/auth" element={<Auth />} />
    <Route path="/empresa/:slug" element={<div>Painel autorizado</div>} />
  </Routes></MemoryRouter>);
}
function fillLogin() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'usuario@exemplo.com' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-de-teste' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar no painel' }));
}

beforeEach(() => { state.unavailable = false; state.notFound = false; state.signIn.mockReset(); state.toast.mockReset(); });
afterEach(cleanup);

describe('acesso ao painel da empresa', () => {
  it('orienta a conferir o endereço quando a empresa não é encontrada ou está indisponível', () => {
    state.unavailable = true; state.notFound = true;
    showLogin();
    expect(screen.getByRole('alert')).toHaveTextContent('Confira o endereço completo do painel');
    expect(screen.getByRole('button', { name: 'Entrar no painel' })).toBeDisabled();
  });

  it('identifica falha de serviço ou conexão sem afirmar que o endereço está errado', () => {
    state.unavailable = true;
    showLogin();
    expect(screen.getByRole('alert')).toHaveTextContent('Confira a conexão e atualize a página');
    expect(screen.getByRole('button', { name: 'Entrar no painel' })).toBeDisabled();
  });

  it('permite nova tentativa após uma falha inesperada de conexão', async () => {
    state.signIn.mockRejectedValueOnce(new Error('network'));
    showLogin(); fillLogin();
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Não foi possível conectar. Verifique a conexão e tente novamente.' })));
    expect(screen.getByRole('button', { name: 'Entrar no painel' })).toBeEnabled();
  });

  it('informa credenciais inválidas sem indicar qual dos dados está incorreto', async () => {
    state.signIn.mockResolvedValueOnce({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } });
    showLogin(); fillLogin();
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'E-mail ou senha incorretos.' })));
  });

  it('prossegue para a empresa após uma autenticação bem-sucedida', async () => {
    state.signIn.mockResolvedValueOnce({ error: null });
    showLogin(); fillLogin();
    expect(await screen.findByText('Painel autorizado')).toBeInTheDocument();
  });
});
