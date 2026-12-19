import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import HorarioForm from '@/pages/cadastros/HorarioForm';

Element.prototype.scrollIntoView = vi.fn();
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const state = vi.hoisted(() => ({ create: vi.fn(), toast: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => ({}) }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/databaseService', () => ({ getScheduleById: vi.fn(), createSchedule: state.create, updateSchedule: vi.fn() }));
vi.mock('@/components/horarios', () => ({ HorasExtrasConfigDialog: () => null }));
vi.mock('@/components/horarios/ScheduleTemplatePicker', () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('recalcula a carga ao marcar folga e ao apagar uma saída', async () => {
  render(<HorarioForm />);
  const row = await screen.findByRole('row', { name: /Segunda-feira/ });
  const fields = within(row).getAllByRole('textbox');
  expect(fields[4]).toHaveValue('09:00');
  fireEvent.click(within(row).getByRole('checkbox'));
  expect(fields[4]).toHaveValue('00:00');
  fireEvent.click(within(row).getByRole('checkbox'));
  expect(fields[4]).toHaveValue('09:00');
  fireEvent.change(fields[1], { target: { value: '' } });
  expect(fields[4]).toHaveValue('05:00');
});

it('não salva escala cíclica com data base inexistente', async () => {
  render(<HorarioForm />);
  await screen.findByRole('heading', { name: 'HORÁRIO' });
  const textboxes = screen.getAllByRole('textbox');
  fireEvent.change(textboxes[0], { target: { value: '987' } });
  fireEvent.change(textboxes[1], { target: { value: 'Teste' } });
  fireEvent.click(screen.getByRole('combobox'));
  fireEvent.click(await screen.findByRole('option', { name: 'Escala Cíclica' }));
  fireEvent.change(screen.getByLabelText(/Data Base/), { target: { value: '31/02/2027' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Data base inválida' })));
  expect(state.create).not.toHaveBeenCalled();
});
