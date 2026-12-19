import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { JourneyDayPanel } from '@/components/ponto/JourneyDayPanel';
import type { TimecardDayRow } from '@/services/timecardService';
import type { JourneyDay } from '../../supabase/functions/_shared/journey-days';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
afterEach(() => { cleanup(); invoke.mockReset(); });

const scope = { organizationId: 'org', companyId: 'empresa', employeeId: 'funcionario', startsOn: '2026-11-01', endsOn: '2026-11-30' };
const row = { dateObj: scope.startsOn, ex50: '01:30', ex70: '', ex100: '', faltas: '' } as TimecardDayRow;
function openPanel(closed = false) {
  const client = new QueryClient({defaultOptions: {queries: {retry: false}}});
  render(<QueryClientProvider client={client}><JourneyDayPanel scope={scope} rows={[row]} closed={closed} /></QueryClientProvider>);
  fireEvent.click(screen.getByText('DSR e banco de horas'));
}
it('salva o crédito confirmado do cartão e exibe o movimento mensal', async () => {
  let days: JourneyDay[] = [];
  invoke.mockImplementation(async (_, { body }) => {
    if (body.action === 'journey-list') return {data: days, error: null};
    if (body.action === 'bank-statement') return {data: {opening: 0, credits: days.length ? 35 : 0, used: 0, closing: days.length ? 35 : 0, history: []}, error: null};
    expect(body).toMatchObject({...scope, action: 'journey-save', day: {date: row.dateObj, revision: 0, credit50: 35}});
    days = [{ ...body.day, revision: 1 }];
    return {data: {revision: 1}, error: null};
  });
  openPanel();
  fireEvent.change(await screen.findByLabelText('Extra 50% para o banco (min)'), {target: {value: '35'}});
  fireEvent.change(screen.getByLabelText('Justificativa'), {target: {value: 'Crédito autorizado'}});
  fireEvent.click(screen.getByRole('button', {name: 'Salvar lançamento'}));
  expect(await screen.findByText('Lançamento salvo.')).toBeInTheDocument();
  expect(screen.getByText(/Saldo do mês 0h35/)).toBeInTheDocument();
});
it('mostra o mês fechado somente para consulta', async () => {
  invoke.mockImplementation(async (_, {body}) => ({data: body.action === 'bank-statement' ? {opening: 0, credits: 0, used: 0, closing: 0, history: []} : [], error: null}));
  openPanel(true);
  expect(await screen.findByLabelText('Justificativa')).toBeDisabled();
  expect(screen.queryByRole('button', {name: 'Salvar lançamento'})).toBeNull();
});
it('impede crédito acima das extras do dia antes do envio', async () => {
  invoke.mockImplementation(async (_, {body}) => ({data: body.action === 'bank-statement' ? {opening: 0, credits: 0, used: 0, closing: 0, history: []} : [], error: null}));
  openPanel();
  fireEvent.change(await screen.findByLabelText('Extra 50% para o banco (min)'), {target: {value: '91'}});
  fireEvent.change(screen.getByLabelText('Justificativa'), {target: {value: 'Revisão'}});
  fireEvent.click(screen.getByRole('button', {name: 'Salvar lançamento'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Crédito de banco excede');
  expect(invoke.mock.calls.filter(([, args]) => args.body.action === 'journey-save')).toHaveLength(0);
});
