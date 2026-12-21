import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ExtrasConfig from '@/pages/config/ExtrasConfig';

const state = vi.hoisted(() => ({ organization: 'org-a' as string | null, list: vi.fn(), reference: vi.fn(), save: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/overtimeRuleService', () => ({
  listOvertimeRuleVersions: state.list, getOvertimeReferenceDate: state.reference, scheduleOvertimeRule: state.save,
}));
Element.prototype.scrollIntoView = vi.fn();
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
beforeEach(() => {
  state.organization = 'org-a';
  state.list.mockResolvedValue([]);
  state.reference.mockResolvedValue({ asOfDate: '2026-12-21', timezone: 'America/Sao_Paulo' });
  state.save.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('apresenta os padrões reais, a prioridade e os limites suportados', async () => {
  render(<ExtrasConfig />);
  await screen.findByText(/Nenhuma regra nova foi salva/);
  expect(screen.getByText('Sábados:', { exact: false }).parentElement).toHaveTextContent('70%');
  expect(screen.getByLabelText('Início da vigência')).toHaveValue('2026-12-22');
  expect(screen.getByLabelText('Início da vigência')).toHaveAttribute('min', '2026-12-22');
  expect(screen.getByText(/folga planejada usa a coluna de folga/i)).toBeInTheDocument();
  expect(screen.getByText(/Faixas por horário ou acordo/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/Adicional Noturno/)).not.toBeInTheDocument();
});

it('programa somente percentuais escolhidos com revisão e data explícitas', async () => {
  render(<ExtrasConfig />);
  await screen.findByText(/Nenhuma regra nova foi salva/);
  fireEvent.click(screen.getByRole('combobox', { name: 'Dias úteis' }));
  fireEvent.click(await screen.findByRole('option', { name: '100%' }));
  fireEvent.change(screen.getByLabelText('Início da vigência'), { target: { value: '2026-12-25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Programar regra' }));
  await waitFor(() => expect(state.save).toHaveBeenCalledWith('org-a', '2026-12-25', {
    weekday_percent: 100, saturday_percent: 70, sunday_percent: 100, holiday_percent: 100, day_off_percent: 100,
  }, 0));
  expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('25/12/2026') }));
});

it('apresenta erros de permissão ou concorrência sem informar sucesso', async () => {
  state.save.mockRejectedValue(new Error('As regras foram alteradas por outra pessoa.'));
  render(<ExtrasConfig />);
  await screen.findByText(/Nenhuma regra nova foi salva/);
  fireEvent.click(screen.getByRole('button', { name: 'Programar regra' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('outra pessoa');
  expect(state.toast).not.toHaveBeenCalled();
});

it('não mantém dados da organização anterior quando a organização ativa é removida', async () => {
  const view = render(<ExtrasConfig />);
  await screen.findByText(/Nenhuma regra nova foi salva/);
  state.organization = null;
  view.rerender(<ExtrasConfig />);
  await waitFor(() => expect(screen.queryByText(/Nenhuma regra nova foi salva/)).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Programar regra' })).not.toBeInTheDocument();
});
