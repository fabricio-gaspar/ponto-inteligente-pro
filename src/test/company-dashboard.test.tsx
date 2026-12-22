import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Dashboard from '@/pages/Dashboard';

const state = vi.hoisted(() => ({
  organizationId: 'org-a',
  load: vi.fn(),
}));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/contexts/OrganizationContext', () => ({
  useOrganization: () => ({ activeOrganizationId: state.organizationId, activeOrganization: { timezone: 'America/Sao_Paulo' }, activeRole: 'admin' }),
}));
vi.mock('@/services/dashboardService', () => ({ loadCompanyDashboard: state.load }));
vi.mock('@/services/offlineStorage', () => ({ getSyncStatus: async () => ({ pending: 0, isOnline: true, lastSync: null }) }));
vi.mock('@/components/dashboard', async () => ({
  DashboardIndicators: (await import('@/components/dashboard/DashboardIndicators')).DashboardIndicators,
  AuditoriaIACard: () => null,
  AlertasCriticos: () => null,
  TendenciaBatidas: () => null,
}));
afterEach(() => { cleanup(); state.load.mockReset(); state.organizationId = 'org-a'; });

it('calcula os cards com funcionários distintos e permite atualizar', async () => {
  const timestamp = new Date().toISOString();
  state.load.mockResolvedValue({
    organizationId: 'org-a',
    employees: [{ id: 'a', nome: 'A', ativo: true }, { id: 'b', nome: 'B', ativo: true }, { id: 'c', nome: 'C', ativo: false }],
    punches: [{ id: '1', employee_id: 'a', timestamp }, { id: '2', employee_id: 'a', timestamp }],
    occurrences: [{ id: 'p', employee_id: 'a', reason: 'Ajuste', created_at: timestamp }],
  });
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect(await screen.findByText('50%')).toBeInTheDocument();
  expect(screen.getByText('FUNCIONÁRIOS ATIVOS').parentElement?.parentElement).toHaveTextContent('2');
  expect(screen.getByText('BATIDAS HOJE').parentElement?.parentElement).toHaveTextContent('2');
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
  await waitFor(() => expect(state.load).toHaveBeenCalledTimes(2));
});

it('informa falhas sem apresentar números como se fossem reais', async () => {
  state.load.mockRejectedValue(new Error('indisponível'));
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar');
  expect(screen.queryByText('FUNCIONÁRIOS ATIVOS')).toBeNull();
});

it('não mostra dados de outra empresa durante a troca', async () => {
  state.load.mockResolvedValueOnce({ organizationId: 'org-a', employees: [], punches: [], occurrences: [] });
  const view = render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByText('FUNCIONÁRIOS ATIVOS');
  state.organizationId = 'org-b';
  state.load.mockReturnValue(new Promise(() => {}));
  view.rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
  await waitFor(() => expect(screen.queryByText('FUNCIONÁRIOS ATIVOS')).toBeNull());
});
