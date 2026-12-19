import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Horarios from '@/pages/cadastros/Horarios';
import Empresas from '@/pages/cadastros/Empresas';

const state = vi.hoisted(() => ({ organization: 'a', schedules: vi.fn(), companies: vi.fn(), deactivate: vi.fn(), toast: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/databaseService', () => ({ getSchedules: state.schedules, deleteSchedule: state.deactivate, getCompanies: state.companies, deleteCompany: vi.fn(), getEmployees: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); state.organization = 'a'; });

it('descarta horários retornados para uma organização anterior', async () => {
  let finishOld!: (value: unknown) => void;
  state.schedules.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockResolvedValueOnce([{ id: 'b', numero: '2', descricao: 'Horário B', tipo: 'SEMANAL', desativado: false }]);
  const page = render(<Horarios />);
  await waitFor(() => expect(state.schedules).toHaveBeenCalledTimes(1));
  state.organization = 'b'; page.rerender(<Horarios />);
  expect(await screen.findByText('Horário B')).toBeInTheDocument();
  finishOld([{ id: 'a', numero: '1', descricao: 'Horário A', tipo: 'SEMANAL', desativado: false }]);
  await waitFor(() => expect(screen.queryByText('Horário A')).not.toBeInTheDocument());
});

it('descarta empresas retornadas para uma organização anterior', async () => {
  let finishOld!: (value: unknown) => void;
  state.companies.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockResolvedValueOnce([{ id: 'b', nome: 'Empresa B', cnpj: '1' }]);
  const page = render(<Empresas />);
  await waitFor(() => expect(state.companies).toHaveBeenCalledTimes(1));
  state.organization = 'b'; page.rerender(<Empresas />);
  expect(await screen.findByText('Empresa B')).toBeInTheDocument();
  finishOld([{ id: 'a', nome: 'Empresa A', cnpj: '2' }]);
  await waitFor(() => expect(screen.queryByText('Empresa A')).not.toBeInTheDocument());
});

it('informa quando só parte dos horários pôde ser desativada', async () => {
  state.schedules.mockResolvedValue([{ id: 'a', numero: '1', descricao: 'Um', tipo: 'SEMANAL' }, { id: 'b', numero: '2', descricao: 'Dois', tipo: 'SEMANAL' }]);
  state.deactivate.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('falha'));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<Horarios />);
  await screen.findByText('Um');
  expect(screen.getByRole('textbox', { name: 'Buscar horários' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Descrição/ })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Desativar horários selecionados' }));
  await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ description: '1 desativado(s); 1 não puderam ser desativados.' })));
});
