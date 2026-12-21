import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import UsuariosConfig from '@/pages/config/UsuariosConfig';

const state = vi.hoisted(() => ({ organization: 'org-a' as string | null, invoke: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization, activeOrganization: { nome: 'Empresa fictícia' }, activeRole: 'admin' }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'current' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke } } }));

beforeEach(() => {
  state.organization = 'org-a';
  state.invoke.mockReset(); state.toast.mockReset();
  state.invoke.mockImplementation(async (_name, { body }) => body.action === 'list'
    ? { data: [], error: null } : { data: { invitationSent: true }, error: null });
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
