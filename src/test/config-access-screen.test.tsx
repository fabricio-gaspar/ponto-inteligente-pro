import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import UsuariosConfig from '@/pages/config/UsuariosConfig';

const state = vi.hoisted(() => ({ organization: 'org-a' as string | null, role: 'admin', invoke: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization, activeOrganization: { nome: 'Empresa fictícia' }, activeRole: state.role }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'current' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke } } }));

beforeEach(() => {
  state.organization = 'org-a';
  state.role = 'admin';
  state.invoke.mockReset(); state.toast.mockReset();
  state.invoke.mockImplementation(async (_name, { body }) => body.action === 'list'
    ? { data: [], error: null } : { data: { invitationSent: true }, error: null });
});

it.each(['admin', 'owner', 'platform_admin'])('aplica a restrição de desativar proprietário ao perfil %s', async role => {
  state.role = role;
  state.invoke.mockImplementation(async (_name, { body }) => body.action === 'list'
    ? { data: [
      { user_id: 'owner', nome: 'Pessoa proprietária', email: 'owner@example.test', role: 'owner', ativo: true, created_at: '2026-01-01' },
      { user_id: 'operator', nome: 'Pessoa operadora', email: 'operator@example.test', role: 'operator', ativo: true, created_at: '2026-01-01' },
    ], error: null }
    : { data: { success: true }, error: null });
  render(<UsuariosConfig />);
  const ownerButton = await screen.findByRole('button', { name: 'Desativar acesso de Pessoa proprietária' });
  const operatorButton = screen.getByRole('button', { name: 'Desativar acesso de Pessoa operadora' });
  expect(operatorButton).toBeEnabled();
  if (role === 'admin') {
    expect(ownerButton).toBeDisabled();
    expect(ownerButton).toHaveAccessibleDescription(/Somente um proprietário ou administrador da plataforma/);
    expect(screen.getByText(/Somente um proprietário ou administrador da plataforma/)).toBeVisible();
    fireEvent.click(ownerButton);
    expect(state.invoke).not.toHaveBeenCalledWith('access-admin', expect.objectContaining({ body: expect.objectContaining({ action: 'deactivate' }) }));
  } else {
    expect(ownerButton).toBeEnabled();
  }
});

it('mostra a recusa do servidor quando o proprietário restante mudou', async () => {
  state.role = 'owner';
  state.invoke.mockImplementation(async (_name, { body }) => body.action === 'list'
    ? { data: [{ user_id: 'owner', nome: 'Pessoa proprietária', email: 'owner@example.test', role: 'owner', ativo: true, created_at: '2026-01-01' }], error: null }
    : { data: null, error: { message: 'Erro genérico', context: new Response(JSON.stringify({ error: 'A organização precisa manter ao menos um proprietário.' }), { status: 409 }) } });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    render(<UsuariosConfig />);
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar acesso de Pessoa proprietária' }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Acesso não alterado', description: 'A organização precisa manter ao menos um proprietário.', variant: 'destructive',
    })));
  } finally { confirm.mockRestore(); }
});
afterEach(cleanup);

it('pede confirmação e envia o convite somente à organização selecionada', async () => {
  render(<UsuariosConfig />);
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('access-admin', { body: { action: 'list', organizationId: 'org-a' } }));
  fireEvent.click(screen.getByRole('button', { name: 'Convidar usuário' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: 'Pessoa fictícia' } });
  fireEvent.change(within(dialog).getByLabelText('E-mail'), { target: { value: 'teste@example.com' } });
  expect(within(dialog).getByRole('button', { name: 'Enviar convite' })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('access-admin', { body: {
    action: 'invite', organizationId: 'org-a', email: 'teste@example.com', name: 'Pessoa fictícia', role: 'operator', confirmed: true,
  } }));
});

it('descarta a resposta atrasada da organização anterior', async () => {
  let resolveA!: (value: unknown) => void;
  let resolveB!: (value: unknown) => void;
  const first = new Promise(resolve => { resolveA = resolve; });
  const second = new Promise(resolve => { resolveB = resolve; });
  state.invoke.mockImplementation((_name, { body }) => body.organizationId === 'org-a' ? first : second);
  const view = render(<UsuariosConfig />);
  state.organization = 'org-b';
  view.rerender(<UsuariosConfig />);
  const member = (name: string) => ({ user_id: name, nome: name, email: `${name}@example.com`, role: 'operator', ativo: true, created_at: '2026-01-01' });
  await act(async () => { resolveB({ data: [member('Pessoa B')], error: null }); await second; });
  expect(screen.getByText('Pessoa B')).toBeInTheDocument();
  await act(async () => { resolveA({ data: [member('Pessoa A')], error: null }); await first; });
  expect(screen.queryByText('Pessoa A')).not.toBeInTheDocument();
  expect(screen.getByText('Pessoa B')).toBeInTheDocument();
  state.organization = null;
  view.rerender(<UsuariosConfig />);
  expect(screen.queryByText('Pessoa B')).not.toBeInTheDocument();
});
