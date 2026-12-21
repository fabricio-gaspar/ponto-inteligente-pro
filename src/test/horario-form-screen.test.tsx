import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import HorarioForm from '@/pages/cadastros/HorarioForm';

Element.prototype.scrollIntoView = vi.fn();
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const state = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), get: vi.fn(), toast: vi.fn(), id: undefined as string | undefined }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => ({ id: state.id }) }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/databaseService', () => ({ getScheduleById: state.get, createSchedule: state.create, updateSchedule: state.update }));
vi.mock('@/components/horarios/ScheduleTemplatePicker', () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.resetAllMocks(); state.id = undefined; });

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

it.each([null, { tipos_dia: { dias_uteis: { faixas: [{ acima_de: 0, coluna: 100 }] } } }])(
  'preserva a configuração legada de extras ao salvar um horário: %s', async (legacy) => {
    state.id = 'schedule';
    state.get.mockResolvedValue({ id: 'schedule', numero: '1', descricao: 'Horário existente', tipo: 'SEMANAL', desativado: false, config: { dias: [] }, horas_extras_config: legacy });
    state.update.mockResolvedValue({});
    render(<HorarioForm />);
    await screen.findByDisplayValue('Horário existente');
    expect(screen.queryByRole('button', { name: /configurações de horas extras/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(state.update).toHaveBeenCalled());
    expect(state.update.mock.calls[0][1]).not.toHaveProperty('horas_extras_config');
  },
);
