import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Feriados from '@/pages/cadastros/Feriados';

const state = vi.hoisted(() => ({ organization: 'a', get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/databaseService', () => ({ getHolidays: state.get, getCompanies: async () => [], createHoliday: state.create, updateHoliday: state.update, deleteHoliday: state.remove }));
afterEach(() => { cleanup(); vi.clearAllMocks(); state.organization = 'a'; });

it('não rotula datas não classificadas como nacionais nem oferece tipo que não é salvo', async () => {
  state.get.mockResolvedValue([{ id: '1', data: '2026-12-25', descricao: 'Natal' }]);
  render(<Feriados />);
  expect(await screen.findByText('25 de dezembro de 2026')).toBeInTheDocument();
  expect(screen.getByText('Toda a organização')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Novo Feriado/i }));
  expect(screen.queryByRole('combobox', { name: /tipo/i })).not.toBeInTheDocument();
  expect(screen.getByText(/não classifica pontos facultativos/i)).toBeInTheDocument();
});

it('descarta resposta atrasada da organização anterior', async () => {
  let finishOld!: (value: unknown) => void;
  state.get.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockResolvedValueOnce([{ id: '2', data: '2026-12-25', descricao: 'Empresa B' }]);
  const page = render(<Feriados />);
  await waitFor(() => expect(state.get).toHaveBeenCalledTimes(1));
  state.organization = 'b';
  page.rerender(<Feriados />);
  expect(await screen.findByText('Empresa B')).toBeInTheDocument();
  finishOld([{ id: '1', data: '2026-01-01', descricao: 'Empresa A' }]);
  await waitFor(() => expect(screen.queryByText('Empresa A')).not.toBeInTheDocument());
  expect(screen.getByText('Empresa B')).toBeInTheDocument();
});

it('distingue falha de consulta de uma lista vazia e permite tentar novamente', async () => {
  state.get.mockRejectedValueOnce(new Error('indisponível')).mockResolvedValueOnce([]);
  render(<Feriados />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os feriados');
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText('Nenhum feriado encontrado')).toBeInTheDocument();
});
