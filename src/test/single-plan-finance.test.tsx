import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GlobalTariff } from '@/pages/master/GlobalTariff';
import { FinanceUsage } from '@/pages/master/FinanceUsage';
import type { MasterSession } from '@/services/master/masterApi';

const mock = vi.hoisted(() => ({ rpc: vi.fn(), notify: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc } }));
vi.mock('sonner', () => ({ toast: { success: mock.notify } }));
const session: MasterSession = { user_id: 'owner', role: 'owner', name: 'Owner', permissions: ['*'] };
function renderScreen(element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<MemoryRouter><QueryClientProvider client={client}>{element}</QueryClientProvider></MemoryRouter>);
}
beforeEach(() => {
  mock.rpc.mockReset();
  mock.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === 'master_single_plan') return { data: args.p_action === 'get' ? { unit_cents: 699, organizations: 2, active_employees: 9 } : { unit_cents: args.p_unit_cents }, error: null };
    if (name === 'master_finance_usage') return { data: { total: 2, items: [
      { id: 'org-a', name: 'Empresa A', organization_status: 'active', subscription_status: 'active', active_employees: 9, unit_cents: 699, estimate_cents: 6291, next_due: '2027-01-19', schedule_enabled: true, schedule_attempts: 0 },
      { id: 'org-b', name: 'Empresa B', organization_status: 'active', subscription_status: 'trialing', active_employees: 1, unit_cents: 699, estimate_cents: 699, next_due: null, schedule_enabled: null, schedule_attempts: null },
    ] }, error: null };
    throw new Error(`Unexpected RPC ${name}`);
  });
});
afterEach(cleanup);

it('mostra um único valor e salva uma alteração usando a tarifa atual para detectar conflitos', async () => {
  renderScreen(<GlobalTariff session={session}/>);
  expect(await screen.findByRole('heading', { name: 'Plano WF Ponto' })).toBeInTheDocument();
  expect(await screen.findByText(/6,99/)).toBeInTheDocument();
  expect(screen.queryByText('Profissional')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Alterar valor' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Valor mensal por funcionário'), { target: { value: '8,50' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar valor' }));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('master_single_plan', { p_action: 'save', p_unit_cents: 850, p_expected_cents: 699 }));
});

it('exibe funcionários, estimativa, vencimento e situação de cada empresa', async () => {
  renderScreen(<FinanceUsage session={session}/>);
  const company = await screen.findByRole('row', { name: /Empresa A/ });
  expect(within(company).getByText('9')).toBeInTheDocument();
  expect(within(company).getByText(/62,91/)).toBeInTheDocument();
  expect(within(company).getByText('Fatura interna programada')).toBeInTheDocument();
  expect(within(await screen.findByRole('row', { name: /Empresa B/ })).getByText('Em avaliação')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Buscar empresa no financeiro'), { target: { value: 'Empresa A' } });
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('master_finance_usage', expect.objectContaining({ p_search: 'Empresa A', p_offset: 0 })));
});
