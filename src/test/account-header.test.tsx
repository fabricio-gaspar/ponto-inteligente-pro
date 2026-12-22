import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AppHeader } from '@/components/layout/AppHeader';

const state = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('@/components/layout/AppSidebar', () => ({ workspaceLocation: () => ({ section: 'Gestão', page: 'Início' }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { nome: 'Paulo', email: 'contato@empresa.example' }, signOut: vi.fn() }),
}));
vi.mock('@/contexts/OrganizationContext', () => ({
  useOrganization: () => ({
    activeOrganizationId: '12345678-1234-1234-1234-123456789abc',
    activeOrganization: { nome: 'Empresa' }, activeRole: 'admin', organizations: [], switchOrganization: vi.fn(),
  }),
}));
vi.mock('@/hooks/useSystemConfig', () => ({ useSystemConfig: () => ({ config: { systemTitle: 'WF Ponto' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
afterEach(cleanup);

it('mostra o ID junto ao administrador e o código completo no menu da conta', () => {
  render(<MemoryRouter><AppHeader /></MemoryRouter>);
  const account = screen.getByRole('button', { name: 'Menu da conta' });
  expect(account).toHaveTextContent('Paulo');
  expect(account).toHaveTextContent('Administrador · ID 12345678');
  fireEvent.keyDown(account, { key: 'Enter' });
  expect(screen.getByText('12345678-1234-1234-1234-123456789abc')).toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: 'Copiar ID da empresa' })).toBeInTheDocument();
});
