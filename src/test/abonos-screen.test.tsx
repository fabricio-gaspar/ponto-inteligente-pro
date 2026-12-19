import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Abonos from '@/pages/movimentacoes/Abonos';

const state = vi.hoisted(() => ({ employees: vi.fn(), list: vi.fn(), update: vi.fn(), cancel: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/databaseService', () => ({ getEmployees: state.employees }));
vi.mock('@/services/attendanceOccurrenceService', () => ({ listAttendanceOccurrences: state.list, createAttendanceOccurrence: vi.fn(), updateAttendanceOccurrence: state.update, cancelAttendanceOccurrence: state.cancel }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('exibe datas civis sem retroceder e mantém o formulário aberto se salvar falhar', async () => {
  state.employees.mockResolvedValue([{ id: '1', nome: 'Pessoa', ativo: true }]);
  state.list.mockResolvedValue([{ id: 'x', employee_id: '1', starts_on: '2026-12-25', status: 'approved', occurrence_type: 'absence_credit', minutes_credit: 60, reason: 'Teste' }]);
  state.update.mockRejectedValue(new Error('período fechado'));
  render(<Abonos />);
  expect(await screen.findByText('25/12/2026')).toBeInTheDocument();
  expect(screen.getByText(/não movimenta o banco de horas/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Editar abono de Pessoa' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Erro ao salvar', description: 'período fechado' })));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('apresenta erro de carregamento e permite tentar novamente', async () => {
  state.employees.mockRejectedValueOnce(new Error('falha')).mockResolvedValueOnce([]);
  state.list.mockResolvedValue([]);
  render(<Abonos />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar');
  expect(screen.getByRole('button', { name: /Novo Abono/ })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText('Nenhum abono encontrado')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Novo Abono/ })).toBeEnabled();
});

it('recusa duração zerada sem enviar alteração', async () => {
  state.employees.mockResolvedValue([{ id: '1', nome: 'Pessoa', ativo: true }]);
  state.list.mockResolvedValue([{ id: 'x', employee_id: '1', starts_on: '2026-12-25', status: 'approved', occurrence_type: 'absence_credit', minutes_credit: 60, reason: 'Teste' }]);
  render(<Abonos />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar abono de Pessoa' }));
  fireEvent.change(screen.getByDisplayValue('01:00'), { target: { value: '00:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Horas inválidas' }));
  expect(state.update).not.toHaveBeenCalled();
});
