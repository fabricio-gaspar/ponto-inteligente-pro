import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Justificativas from '@/pages/movimentacoes/Justificativas';

const state = vi.hoisted(() => ({ organization: 'a', employees: vi.fn(), list: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/databaseService', () => ({ getEmployees: state.employees }));
vi.mock('@/services/attendanceOccurrenceService', () => ({ listAttendanceOccurrences: state.list, createAttendanceOccurrence: vi.fn(), updateAttendanceOccurrence: vi.fn(), decideAttendanceOccurrence: vi.fn(), cancelAttendanceOccurrence: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); state.organization = 'a'; });

it('mostra a data civil correta e informa que anexos não são enviados', async () => {
  state.employees.mockResolvedValue([{ id: '1', nome: 'Pessoa', ativo: true }]);
  state.list.mockResolvedValue([{ id: 'x', employee_id: '1', starts_on: '2026-12-25', ends_on: '2026-12-25', status: 'pending', reason: 'Teste', evidence: {} }]);
  render(<Justificativas />);
  expect(await screen.findByText('25/12/2026')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Nova Justificativa/i }));
  expect(screen.getByText('O envio de anexos não está disponível nesta tela.')).toBeInTheDocument();
  const policy = screen.getByLabelText('Tratamento da ausência');
  expect(policy).toHaveValue('');
  fireEvent.change(policy, { target: { value: 'partial' } });
  expect(screen.getByLabelText('Minutos abonados por dia')).toBeInTheDocument();
});

it('não mostra dados antigos após trocar de organização', async () => {
  let finishOld!: (value: unknown) => void;
  state.employees.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; })).mockResolvedValueOnce([]);
  state.list.mockResolvedValue([]);
  const page = render(<Justificativas />);
  await waitFor(() => expect(state.employees).toHaveBeenCalledTimes(1));
  state.organization = 'b'; page.rerender(<Justificativas />);
  expect(await screen.findByText('Nenhuma justificativa encontrada')).toBeInTheDocument();
  finishOld([{ id: '1', nome: 'Outra empresa', ativo: true }]);
  await waitFor(() => expect(screen.queryByText('Outra empresa')).not.toBeInTheDocument());
});
