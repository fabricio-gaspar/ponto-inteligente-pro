import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ org: 'org-synthetic', getEmployees: vi.fn(), getCompanies: vi.fn(), getEdits: vi.fn(), saveEdits: vi.fn(), generate: vi.fn(), createOccurrence: vi.fn(), cancelOccurrence: vi.fn(), closures: vi.fn(), close: vi.fn(), reopen: vi.fn(), toast: vi.fn(), from: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: mocks.org, canManage: false }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'synthetic-user' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/hooks/useSystemConfig', () => ({ useSystemConfig: () => ({ config: {} }) }));
vi.mock('@/services/databaseService', () => ({ getEmployees: mocks.getEmployees, getCompanies: mocks.getCompanies, getTimecardEdits: mocks.getEdits, getCompanyById: async () => ({ nome: 'Empresa Sintética' }), saveTimecardEdits: mocks.saveEdits }));
vi.mock('@/services/timecardService', () => ({ generateTimecard: mocks.generate }));
vi.mock('@/services/periodClosureService', () => ({ getPeriodClosureStatus: mocks.closures, closeCompanyPeriod: mocks.close, reopenCompanyPeriod: mocks.reopen }));
vi.mock('@/services/commercialAccessService', () => ({ requireCommercialFeature: async () => {} }));
vi.mock('@/services/exportService', () => ({ exportEspelhoCSV: vi.fn() }));
vi.mock('@/services/attendanceOccurrenceService', () => ({ cancelAttendanceOccurrence: mocks.cancelOccurrence, createAttendanceOccurrence: mocks.createOccurrence }));
vi.mock('@/components/ponto/JourneyDayPanel', () => ({ JourneyDayPanel: () => null }));
vi.mock('@/components/ponto/FuncionarioInfoCard', () => ({ FuncionarioInfoCard: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from } }));

import Espelho from '@/pages/relatorios/Espelho';
import CartaoPonto from '@/pages/CartaoPonto';
import FuncionariosDemitidos from '@/pages/cadastros/FuncionariosDemitidos';

const employees = [
  { id: 'a', nome: 'Ana Sintética', empresa_id: 'company', cpf: '000', matricula: '001', ativo: true },
  { id: 'b', nome: 'Bia Sintética', empresa_id: 'company', cpf: '001', matricula: '002', ativo: false, data_admissao: '2024-01-01', data_demissao: '2025-05-10', motivo_demissao: 'Término sintético' },
];
const row = { dateObj: '2026-12-10', day: '10', weekday: 'Qui', dayOfWeek: 4, e1: '08:00', s1: '12:00', e2: '13:00', s2: '17:00', e3: '18:00', s3: '19:00', additionalPunches: ['20:00'], punchCount: 7, justificativa: { tipo: 'ATESTADO', observacao: 'Teste sintético' }, normais: '08:00', faltas: '00:00', ex50: '01:00', ex70: '00:00', ex100: '00:00', folga: false, occurrences: [] };
const card = (id: string, year = new Date().getFullYear(), month = new Date().getMonth() + 1) => ({ employee: employees.find(e => e.id === id), rows: [row], summary: { normais: '08:00', faltas: '00:00', ex50: '01:00', ex70: '00:00', ex100: '00:00' }, year, month });

beforeEach(() => {
  mocks.org = 'org-synthetic';
  mocks.getEmployees.mockResolvedValue(employees);
  mocks.getCompanies.mockResolvedValue([{ id: 'company', nome: 'Empresa Sintética' }]);
  mocks.getEdits.mockReset().mockResolvedValue(null);
  mocks.saveEdits.mockReset().mockResolvedValue(undefined);
  mocks.generate.mockImplementation(async (id, year, month) => card(id, year, month));
  mocks.createOccurrence.mockReset().mockResolvedValue({});
  mocks.cancelOccurrence.mockReset().mockResolvedValue(undefined);
  mocks.closures.mockReset().mockResolvedValue([]);
  mocks.close.mockReset();
  mocks.reopen.mockReset();
  mocks.toast.mockReset();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('interfaces com dados sintéticos', () => {
  it('avisa que o espelho de período fechado é uma visualização recalculada', async () => {
    mocks.closures.mockResolvedValue([{ id: 'closure', status: 'closed', snapshot_hash: 'hash', closed_at: '2026-01-01' }]);
    render(<MemoryRouter><Espelho /></MemoryRouter>);
    expect(await screen.findByRole('note')).toHaveTextContent('pode divergir do fechamento arquivado');
  });
  it.each(['cartão', 'espelho'])('%s descarta dados da organização anterior durante troca e falha', async (page) => {
    let reject!: (error: Error) => void;
    mocks.getEmployees.mockImplementation(() => mocks.org === 'org-synthetic' ? Promise.resolve(employees) : new Promise((_resolve, rejectPromise) => { reject = rejectPromise; }));
    const view = () => <MemoryRouter>{page === 'cartão' ? <CartaoPonto /> : <Espelho />}</MemoryRouter>;
    const rendered = render(view());
    expect(await screen.findByText('Demais marcações: 20:00')).toBeInTheDocument();
    mocks.org = 'org-outra';
    rendered.rerender(view());
    expect(screen.queryByText('Demais marcações: 20:00')).not.toBeInTheDocument();
    expect(screen.queryByText('Ana Sintética')).not.toBeInTheDocument();
    await waitFor(() => expect(reject).toBeDefined());
    await act(async () => reject(new Error('Falha nova organização')));
    if (page === 'espelho') expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar funcionários');
    else {
      await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não foi possível carregar funcionários' })));
      expect(screen.getByTitle('Salvar alterações')).toBeDisabled();
    }
    expect(screen.queryByText('Demais marcações: 20:00')).not.toBeInTheDocument();
  });
  it('espelho informa falha no carregamento inicial', async () => {
    mocks.getEmployees.mockRejectedValueOnce(new Error('Falha sintética'));
    render(<MemoryRouter><Espelho /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar funcionários e empresas');
    expect(screen.queryByText('Carregando...')).not.toBeInTheDocument();
  });
  it('espelho já aberto segue novo funcionário encaminhado e rejeita identificador inválido', async () => {
    function Navigation() {
      const navigate = useNavigate();
      return <><button onClick={() => navigate('/espelho', { state: { employeeId: 'b' } })}>Abrir Bia</button><button onClick={() => navigate('/espelho', { state: { employeeId: 'fora' } })}>Abrir inválido</button></>;
    }
    render(<MemoryRouter initialEntries={['/espelho']}><Navigation /><Routes><Route path="/espelho" element={<Espelho />} /></Routes></MemoryRouter>);
    expect(await screen.findByText('Ana Sintética', { selector: 'span.font-semibold' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Abrir Bia'));
    expect(await screen.findByText('Bia Sintética', { selector: 'span.font-semibold' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Abrir inválido'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Funcionário não encontrado');
    expect(screen.queryByText('Bia Sintética', { selector: 'span.font-semibold' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled();
  });
  it('cartão bloqueia gravação durante troca de funcionário e após erro de leitura', async () => {
    let rejectRead!: (error: Error) => void;
    mocks.getEdits.mockImplementation((id: string) => id === 'b' ? new Promise((_resolve, reject) => { rejectRead = reject; }) : Promise.resolve({ manualEdits: [{ dateObj: '2026-12-10', field: 'e1', value: '09:00' }], flagOverrides: [], justificativas: [] }));
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    const save = screen.getByTitle('Salvar alterações');
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Próximo funcionário' }));
    await waitFor(() => expect(rejectRead).toBeDefined());
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(mocks.saveEdits).not.toHaveBeenCalled();
    await act(async () => rejectRead(new Error('Falha sintética')));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não foi possível carregar o cartão' })));
    expect(save).toBeDisabled();
    expect(mocks.saveEdits).not.toHaveBeenCalled();
  });
  it('cartão bloqueia gravação durante troca de mês até carregar o período selecionado', async () => {
    let resolveRead!: (value: null) => void;
    mocks.getEdits.mockImplementation((_id: string, _year: number, month: number) => month === new Date().getMonth() + 1 ? Promise.resolve(null) : new Promise(resolve => { resolveRead = resolve; }));
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    const save = screen.getByTitle('Salvar alterações');
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(resolveRead).toBeDefined());
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(mocks.saveEdits).not.toHaveBeenCalled();
    await act(async () => resolveRead(null));
    await waitFor(() => expect(save).toBeEnabled());
  });
  it('resposta tardia da inclusão diária não substitui o cartão do novo funcionário', async () => {
    let finishRefresh!: (value: ReturnType<typeof card>) => void;
    let aCalls = 0;
    mocks.generate.mockImplementation((id, year, month) => {
      if (id === 'a' && ++aCalls > 1) return new Promise(resolve => { finishRefresh = resolve; });
      const result = card(id, year, month);
      return Promise.resolve(id === 'b' ? { ...result, rows: [{ ...row, e1: '09:37' }] } : result);
    });
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    fireEvent.contextMenu(screen.getByText('08:00'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Atestado Médico' }));
    await waitFor(() => expect(finishRefresh).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: 'Próximo funcionário' }));
    expect(await screen.findByText('09:37')).toBeInTheDocument();
    await act(async () => finishRefresh(card('a')));
    expect(screen.getByText('09:37')).toBeInTheDocument();
  });
  it('operação em lote concluída após troca de mês não fecha o novo diálogo nem troca o cartão', async () => {
    let finishCreate!: () => void;
    mocks.createOccurrence.mockImplementation(() => new Promise(resolve => { finishCreate = () => resolve({}); }));
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    fireEvent.click(screen.getByTitle('Registrar Férias/Afastamento em lote'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Aplicar/ }));
    await waitFor(() => expect(finishCreate).toBeDefined());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    fireEvent.click(screen.getByTitle('Registrar Férias/Afastamento em lote'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => finishCreate());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('cancelamento pendente não remove justificativa nem recarrega outro funcionário', async () => {
    let finishCancel!: () => void;
    mocks.cancelOccurrence.mockImplementation(() => new Promise(resolve => { finishCancel = () => resolve(undefined); }));
    mocks.generate.mockImplementation(async (id, year, month) => ({ ...card(id, year, month), rows: [{ ...row, occurrences: [{ id: `occ-${id}`, occurrence_type: 'vacation', minutes_credit: 0, reason: 'Férias sintéticas' }] }] }));
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Motivo sintético válido');
    try {
      render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
      await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
      fireEvent.contextMenu(screen.getByText('08:00'));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Remover justificativa' }));
      await waitFor(() => expect(finishCancel).toBeDefined());
      fireEvent.click(screen.getByRole('button', { name: 'Próximo funcionário' }));
      await waitFor(() => expect(mocks.generate).toHaveBeenCalledWith('b', expect.any(Number), expect.any(Number)));
      await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
      const calls = mocks.generate.mock.calls.length;
      await act(async () => finishCancel());
      expect(mocks.generate).toHaveBeenCalledTimes(calls);
      expect(screen.getByText('Férias', { selector: '[class*="border-purple"]' })).toBeInTheDocument();
    } finally { prompt.mockRestore(); }
  });
  it('fechamento tardio invalida o cartão de outro funcionário da mesma empresa', async () => {
    let finishClose!: (value: unknown) => void;
    mocks.close.mockImplementation(() => new Promise(resolve => { finishClose = resolve; }));
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    fireEvent.click(screen.getByTitle('Fechar período para toda a empresa'));
    fireEvent.click(screen.getByRole('button', { name: 'Próximo funcionário' }));
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    await act(async () => finishClose({ closure: { id: 'closure', closed_at: '2026-01-01' }, snapshotHash: 'hash' }));
    expect(screen.getByTitle('Salvar alterações')).toBeDisabled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Atualize o cartão' }));
  });
  it('reabertura tardia não altera fechamento do novo período', async () => {
    let finishReopen!: () => void;
    mocks.closures.mockResolvedValue([{ id: 'closure', status: 'closed', snapshot_hash: 'hash', closed_at: '2026-01-01' }]);
    mocks.reopen.mockImplementation(() => new Promise(resolve => { finishReopen = () => resolve({}); }));
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Motivo sintético de reabertura');
    try {
      render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
      await waitFor(() => expect(screen.getByTitle('Reabrir período fechado')).toBeEnabled());
      fireEvent.click(screen.getByTitle('Reabrir período fechado'));
      fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
      await waitFor(() => expect(screen.getByTitle('Reabrir período fechado')).toBeEnabled());
      await act(async () => finishReopen());
      expect(screen.getByTitle('Reabrir período fechado')).toBeInTheDocument();
    } finally { prompt.mockRestore(); }
  });
  it('retorno ao mesmo funcionário durante operação exige atualizar o cartão', async () => {
    let finishCreate!: () => void;
    mocks.createOccurrence.mockImplementation(() => new Promise(resolve => { finishCreate = () => resolve({}); }));
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    fireEvent.contextMenu(screen.getByText('08:00'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Atestado Médico' }));
    await waitFor(() => expect(finishCreate).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: 'Próximo funcionário' }));
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Funcionário anterior' }));
    await waitFor(() => expect(screen.getByTitle('Salvar alterações')).toBeEnabled());
    await act(async () => finishCreate());
    expect(screen.getByTitle('Salvar alterações')).toBeDisabled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Atualize o cartão' }));
  });
  it('espelho seleciona funcionário encaminhado e mostra marcações e alertas', async () => {
    render(<MemoryRouter initialEntries={[{ pathname: '/espelho', state: { employeeId: 'b' } }]}><Routes><Route path="/espelho" element={<Espelho />} /></Routes></MemoryRouter>);
    expect(await screen.findByText('Bia Sintética', { selector: 'span.font-semibold' })).toBeInTheDocument();
    expect(mocks.generate).toHaveBeenCalledWith('b', expect.any(Number), expect.any(Number));
    expect(screen.getByText('Atestado: Teste sintético')).toBeInTheDocument();
    expect(screen.getByText('Marcação sem par: conferir entrada ou saída ausente')).toBeInTheDocument();
    expect(screen.getByText('Demais marcações: 20:00')).toBeInTheDocument();
    expect(screen.getByText('18:00')).toBeInTheDocument();
  });
  it('espelho não apresenta outro funcionário se o encaminhado estiver fora da organização', async () => {
    render(<MemoryRouter initialEntries={[{ pathname: '/espelho', state: { employeeId: 'fora' } }]}><Routes><Route path="/espelho" element={<Espelho />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Funcionário não encontrado');
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it('espelho informa erro de leitura e impede exportar dados inexistentes', async () => {
    mocks.generate.mockRejectedValue(new Error('Falha sintética de leitura'));
    render(<MemoryRouter><Espelho /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha sintética de leitura');
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled();
  });
  it('cartão mostra evidências e troca de funcionário recalcula o cartão', async () => {
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    expect(await screen.findByText('Demais marcações: 20:00')).toBeInTheDocument();
    expect(screen.getByText('Atestado: Teste sintético')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Próximo funcionário' }));
    await waitFor(() => expect(mocks.generate).toHaveBeenCalledWith('b', expect.any(Number), expect.any(Number)));
  });
  it('cartão informa falha de leitura em vez de apresentar marcações antigas', async () => {
    mocks.generate.mockRejectedValue(new Error('Falha sintética no cartão'));
    render(<MemoryRouter><CartaoPonto /></MemoryRouter>);
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não foi possível carregar o cartão' })));
    expect(screen.queryByText('Demais marcações: 20:00')).not.toBeInTheDocument();
    expect(screen.getByTitle('Salvar alterações')).toBeDisabled();
  });
  it('histórico lista desligamento e abre espelho do funcionário correto', async () => {
    mocks.from.mockImplementation((table: string) => {
      const result = table === 'employees' ? [employees[1]] : table === 'companies' ? [{ id: 'company', nome: 'Empresa Sintética' }] : [{ id: 'h1', matricula: '002', ativo: false, data_admissao: '2024-01-01', data_demissao: '2025-05-10', motivo_demissao: 'Término sintético', recorded_at: '2025-05-10T12:00:00Z', source: 'change' }];
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'not']) query[method] = () => query;
      query.order = async () => ({ data: result, error: null });
      return query;
    });
    render(<MemoryRouter initialEntries={['/demitidos']}><Routes><Route path="/demitidos" element={<FuncionariosDemitidos />} /><Route path="/relatorios/espelho" element={<Espelho />} /></Routes></MemoryRouter>);
    fireEvent.click(await screen.findByTitle('Ver Histórico'));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Desligamento: 10\/05\/2025/)).toHaveTextContent('Término sintético');
    fireEvent.click(within(dialog).getByRole('button', { name: /Ver Espelho de Ponto/ }));
    expect(await screen.findByText('Bia Sintética', { selector: 'span.font-semibold' })).toBeInTheDocument();
    expect(mocks.generate).toHaveBeenCalledWith('b', expect.any(Number), expect.any(Number));
  });
  it('histórico informa falha de consulta sem mostrar registros inventados', async () => {
    mocks.from.mockImplementation((table: string) => {
      const result = table === 'employees' ? [employees[1]] : [{ id: 'company', nome: 'Empresa Sintética' }];
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'not']) query[method] = () => query;
      query.order = async () => table === 'employee_employment_history'
        ? { data: null, error: { message: 'Erro sintético' } }
        : { data: result, error: null };
      return query;
    });
    render(<MemoryRouter><FuncionariosDemitidos /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle('Ver Histórico'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o histórico');
  });
  it('reativação sem linha confirmada exibe erro e mantém o histórico aberto', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    mocks.from.mockImplementation((table: string) => {
      const result = table === 'employees' ? [employees[1]] : table === 'companies' ? [{ id: 'company', nome: 'Empresa Sintética' }] : [];
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'not', 'update']) query[method] = () => query;
      query.order = async () => ({ data: result, error: null });
      query.maybeSingle = async () => ({ data: null, error: null });
      return query;
    });
    try {
      render(<MemoryRouter><FuncionariosDemitidos /></MemoryRouter>);
      fireEvent.click(await screen.findByTitle('Ver Histórico'));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: /Reativar Funcionário/ }));
      await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Erro', description: 'Funcionário não encontrado ou já reativado.' })));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    } finally {
      confirm.mockRestore();
    }
  });
});
