import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KioskMode } from '@/components/kiosk/KioskMode';

const mocks = vi.hoisted(() => ({
  company: { id: 'company', nome: 'Empresa Exemplo', rep_config: { exigirMatriculaQuiosque: false, biometriaAtiva: true } },
  cacheAllEmployees: vi.fn(),
  getUserMedia: vi.fn(),
  getOfflinePunches: vi.fn(),
  getUnsyncedPunches: vi.fn(),
  recordSecurePunch: vi.fn(),
  invoke: vi.fn(),
  eq: vi.fn(),
  rows: [] as Array<{ id: string; timestamp: string; type: string; idempotency_key: string | null }>,
  historyError: false,
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/hooks/useSystemConfig', () => ({ useSystemConfig: () => ({ config: { systemTitle: 'Ponto', timezone: 'America/Sao_Paulo' } }) }));
vi.mock('@/contexts/OrganizationContext', () => ({
  useOrganization: () => ({ activeOrganization: { nome: 'Empresa Exemplo', timezone: 'America/Sao_Paulo' }, activeOrganizationId: 'org' }),
}));
vi.mock('@/hooks/useOrganizationCompanies', () => ({
  useOrganizationCompanies: () => ({ activeCompany: mocks.company, activeCompanyId: 'company', loading: false }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      let selection = '';
      const query = {
        select: (value: string) => { selection = value; return query; },
        eq: (field: string, value: string) => { mocks.eq(field, value); return query; },
        gte: () => query,
        lt: () => query,
        order: () => query,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(
          selection === 'id' ? { data: [], error: null } :
            { data: mocks.rows, error: mocks.historyError ? new Error('indisponível') : null },
        ).then(resolve, reject),
      };
      return query;
    },
    functions: { invoke: mocks.invoke },
  },
}));
vi.mock('@/services/offlineStorage', () => ({
  cacheEmployee: vi.fn(), getConfig: vi.fn(), getEmployeeByMatricula: vi.fn(),
  getSyncStatus: vi.fn(async () => ({ pending: 0 })), getTodayPunches: mocks.getOfflinePunches,
  getUnsyncedPunches: mocks.getUnsyncedPunches, saveConfig: vi.fn(),
}));
vi.mock('@/services/syncService', () => ({
  cacheAllEmployees: mocks.cacheAllEmployees, startSyncLoop: vi.fn(), stopSyncLoop: vi.fn(),
}));
vi.mock('@/services/securePunchService', () => ({ queueOfflinePunch: vi.fn(), recordSecurePunch: mocks.recordSecurePunch }));
vi.mock('@/components/kiosk/FacialIdentification', () => ({
  FacialIdentification: ({ onIdentified }: { onIdentified: (employee: { employeeId: string; employeeName: string; companyId: string }) => void }) => (
    <button onClick={() => onIdentified({ employeeId: 'employee', employeeName: 'Ana Silva', companyId: 'company' })}>Simular identificação facial</button>
  ),
}));
vi.mock('@/components/kiosk/BiometricLiveness', () => ({
  BiometricLiveness: ({ employeeName, onVerified, onRetryIdentification }: { employeeName: string; onVerified: (id: string, scores: { faceConfidence: number; livenessConfidence: number }, frame: string) => void; onRetryIdentification?: () => void }) => (
    <div><span>{employeeName}</span><button onClick={() => onVerified('session', { faceConfidence: 99, livenessConfidence: 99 }, 'frame')}>Simular validação facial</button>{onRetryIdentification && <button onClick={onRetryIdentification}>Simular nova tentativa</button>}</div>
  ),
}));

beforeEach(() => {
  mocks.company.rep_config = { exigirMatriculaQuiosque: false, biometriaAtiva: true };
  mocks.getUserMedia.mockResolvedValue({ getTracks: () => [] });
  mocks.getOfflinePunches.mockResolvedValue([]);
  mocks.getUnsyncedPunches.mockResolvedValue([]);
  mocks.invoke.mockResolvedValue({ error: null });
  mocks.rows = [];
  mocks.historyError = false;
  mocks.recordSecurePunch.mockResolvedValue({
    punch: { id: 'punch-2', employee_id: 'employee', organization_id: 'org', timestamp: '2026-12-15T17:43:00.000Z', type: 'SAIDA', idempotency_key: 'key-2' },
    receipt: { number: '123', payloadHash: 'hash' },
  });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: mocks.getUserMedia } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function startFace() {
  fireEvent.click(screen.getByRole('button', { name: 'Registrar ponto' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Simular identificação facial' }));
}

it('abre a câmera sem exibir nomes nem carregar fotos de funcionários no quiosque', async () => {
  render(<KioskMode />);
  expect(screen.getByRole('heading', { name: 'Olá!' })).toBeInTheDocument();
  expect(screen.getByText('Empresa Exemplo')).toBeInTheDocument();
  expect(screen.queryByText(/Ana Silva/)).not.toBeInTheDocument();
  await startFace();
  expect(mocks.getUserMedia).toHaveBeenCalledOnce();
  expect(mocks.cacheAllEmployees).not.toHaveBeenCalled();
  expect(screen.queryByText(/Ana Silva/)).not.toBeInTheDocument();
  expect(mocks.recordSecurePunch).not.toHaveBeenCalled();
});

it('mostra somente as marcações do funcionário após validar e apaga os dados ao concluir', async () => {
  mocks.rows = [
    { id: 'yesterday', timestamp: '2026-12-15T02:00:00.000Z', type: 'ENTRADA', idempotency_key: null },
    { id: 'punch-1', timestamp: '2026-12-15T11:29:00.000Z', type: 'ENTRADA', idempotency_key: 'key-1' },
    { id: 'punch-2', timestamp: '2026-12-15T17:43:00.000Z', type: 'SAIDA', idempotency_key: 'key-2' },
  ];
  render(<KioskMode />);
  await startFace();
  fireEvent.click(screen.getByRole('button', { name: 'Simular validação facial' }));
  expect(await screen.findByRole('heading', { name: 'Olá, Ana!' })).toBeInTheDocument();
  expect(await screen.findByText('08:29')).toBeInTheDocument();
  expect(screen.getByText('14:43', { selector: '.employee-clock-card__step-time' })).toBeInTheDocument();
  expect(screen.queryByText('23:00')).not.toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Marcações da jornada' }).children).toHaveLength(2);
  expect(mocks.eq).toHaveBeenCalledWith('organization_id', 'org');
  expect(mocks.eq).toHaveBeenCalledWith('employee_id', 'employee');
  expect(mocks.recordSecurePunch).toHaveBeenCalledWith(expect.objectContaining({ employeeId: 'employee', biometricSessionId: 'session' }));
  fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
  expect(screen.getByRole('heading', { name: 'Olá!' })).toBeInTheDocument();
  expect(screen.queryByText(/Ana Silva/)).not.toBeInTheDocument();
  expect(screen.queryByText('08:29')).not.toBeInTheDocument();
});

it('informa quando o histórico não carrega e mantém a confirmação da batida atual', async () => {
  mocks.historyError = true;
  render(<KioskMode />);
  await startFace();
  fireEvent.click(screen.getByRole('button', { name: 'Simular validação facial' }));
  expect(await screen.findByText(/não foi possível carregar as demais marcações/i)).toBeInTheDocument();
  expect(screen.getByText('14:43', { selector: '.employee-clock-card__step-time' })).toBeInTheDocument();
  expect(screen.getByText('Ponto registrado')).toBeInTheDocument();
});

it('descarta a consulta atrasada quando o funcionário conclui e o quiosque volta ao início', async () => {
  let release!: (value: unknown[]) => void;
  const pending = new Promise<unknown[]>((resolve) => { release = resolve; });
  mocks.getUnsyncedPunches.mockReturnValue(pending);
  mocks.rows = [{ id: 'punch-1', timestamp: '2026-12-15T11:29:00.000Z', type: 'ENTRADA', idempotency_key: 'key-1' }];
  render(<KioskMode />);
  await startFace();
  fireEvent.click(screen.getByRole('button', { name: 'Simular validação facial' }));
  expect(await screen.findByText('Carregando as demais marcações do dia…')).toBeInTheDocument();
  expect(screen.getByText('14:43', { selector: '.employee-clock-card__step-time' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
  await act(async () => { release([]); await pending; });
  expect(screen.getByRole('heading', { name: 'Olá!' })).toBeInTheDocument();
  expect(screen.queryByText(/Ana Silva/)).not.toBeInTheDocument();
  expect(screen.queryByText('08:29')).not.toBeInTheDocument();
});

it('mantém a matrícula quando a empresa escolhe solicitá-la', () => {
  mocks.company.rep_config.exigirMatriculaQuiosque = true;
  render(<KioskMode />);
  expect(screen.getByPlaceholderText('Matrícula')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Registrar ponto' })).not.toBeInTheDocument();
});

it('mostra erro quando a permissão de câmera é negada', async () => {
  mocks.getUserMedia.mockRejectedValue(new DOMException('Negado', 'NotAllowedError'));
  render(<KioskMode />);
  fireEvent.click(screen.getByRole('button', { name: 'Registrar ponto' }));
  await waitFor(() => expect(screen.getByText(/permita o acesso à câmera/i)).toBeInTheDocument());
});

it('ao repetir uma validação sem matrícula, identifica a pessoa novamente',async()=>{
  render(<KioskMode/>);await startFace();fireEvent.click(screen.getByRole('button',{name:'Simular nova tentativa'}));
  expect(await screen.findByRole('button',{name:'Simular identificação facial'})).toBeInTheDocument();
  expect(mocks.getUserMedia).toHaveBeenCalledTimes(2);expect(mocks.recordSecurePunch).not.toHaveBeenCalled();
});
