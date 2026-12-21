import React from 'react';
import { PostgrestClient } from '@supabase/postgrest-js';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RepConfig from '@/pages/config/RepConfig';

type Configuration = Record<string, unknown> | null;
type RpcBody = {
  p_organization_id: string;
  p_company_id: string;
  p_expected: Configuration;
  p_expected_is_sql_null: boolean;
  p_next: Record<string, unknown>;
};
type RequestRecord = { method: string; url: URL; body?: RpcBody };

const mocks = vi.hoisted(() => ({
  company: { id: 'company-a', nome: 'Unidade', rep_config: {} as Configuration },
  organizationId: 'org-a',
  toast: vi.fn(),
  invoke: vi.fn(),
}));

let client: PostgrestClient;
let requests: RequestRecord[];
let database: { id: string; organizationId: string; config: Configuration; jsonNull: boolean };
let allowUpdate: boolean;
let serverAddedValues: Record<string, unknown> | null;
let waitForUpdate: Promise<void> | null;
let releaseUpdate: (() => void) | null;

vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/TenantAccessLinks', () => ({ TenantAccessLinks: () => null }));
vi.mock('@/components/GeofenceMap', () => ({ GeofenceMap: () => null }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: mocks.organizationId, activeOrganization: null }) }));
vi.mock('@/hooks/useOrganizationCompanies', () => ({ useOrganizationCompanies: () => ({
  companies: [mocks.company], activeCompany: mocks.company, activeCompanyId: mocks.company.id,
  selectCompany: vi.fn(), loading: false,
}) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/services/kioskDeviceService', () => ({ getKioskDeviceCredentials: () => null, deactivateKioskDevice: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  rpc: (name: string, args: RpcBody) => client.rpc(name, args),
  from: (table: string) => table === 'companies'
    ? client.from(table)
    : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { plan: 'pro' } }) }) }) },
} }));

function reply(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

async function syntheticFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input));
  const method = init?.method || 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  requests.push({ method, url, body });
  if (method === 'GET') {
    const sameScope = url.searchParams.get('id') === `eq.${database.id}`
      && url.searchParams.get('organization_id') === `eq.${database.organizationId}`;
    const text = database.config === null
      ? (database.jsonNull ? 'null' : null)
      : JSON.stringify(database.config);
    return reply(sameScope ? [{ rep_config_text: text }] : []);
  }
  if (method !== 'POST' || url.pathname !== '/rpc/compare_and_set_company_rep_config') {
    throw new Error(`Requisição inesperada: ${method} ${url.pathname}`);
  }
  if (waitForUpdate) await waitForUpdate;
  const sameScope = body.p_company_id === database.id && body.p_organization_id === database.organizationId;
  const sameNullKind = body.p_expected_is_sql_null === (database.config === null && !database.jsonNull);
  const sameConfig = JSON.stringify(body.p_expected) === JSON.stringify(database.config);
  if (!allowUpdate || !sameScope || !sameNullKind || !sameConfig) return reply([]);
  database.config = { ...body.p_next, ...serverAddedValues };
  database.jsonNull = false;
  serverAddedValues = null;
  return reply([{ rep_config: database.config }]);
}

function configure(initial: Configuration, jsonNull = false) {
  mocks.company.rep_config = initial;
  database.config = initial === null ? null : structuredClone(initial);
  database.jsonNull = jsonNull;
}

async function save() {
  const button = screen.getByRole('button', { name: 'Salvar' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

const updates = () => requests.filter(({ method }) => method === 'POST');
const successToast = () => mocks.toast.mock.calls.some(([message]) => message.title === 'Regras atualizadas');
const disposableUrl = process.env.PONTO_REP_DISPOSABLE_URL;
const disposableMarker = process.env.PONTO_REP_DISPOSABLE_MARKER;
const disposableToken = process.env.PONTO_REP_DISPOSABLE_TOKEN;
const otherToken = process.env.PONTO_REP_DISPOSABLE_OTHER_TOKEN;
const operatorToken = process.env.PONTO_REP_DISPOSABLE_OPERATOR_TOKEN;
const serviceToken = process.env.PONTO_REP_DISPOSABLE_SERVICE_TOKEN;
const fixture = {
  orgA: '20000000-0000-4000-8000-000000000011',
  orgB: '20000000-0000-4000-8000-000000000012',
  companyA: '30000000-0000-4000-8000-000000000011',
  companyB: '30000000-0000-4000-8000-000000000012',
  companyC: '30000000-0000-4000-8000-000000000013',
  sqlNull: '30000000-0000-4000-8000-000000000014',
  jsonNull: '30000000-0000-4000-8000-000000000015',
  large: '30000000-0000-4000-8000-000000000016',
};

function disposableEndpoint() {
  const endpoint = new URL(disposableUrl!);
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)) {
    throw new Error('O teste de integração exige um PostgREST local e descartável.');
  }
  return endpoint.origin;
}

function disposableClient(token?: string, capture = false) {
  return new PostgrestClient(disposableEndpoint(), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    fetch: async (input, init) => {
      if (capture) requests.push({
        method: init?.method || 'GET',
        url: new URL(String(input)),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return globalThis.fetch(input, init);
    },
  });
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  mocks.organizationId = 'org-a';
  mocks.company = { id: 'company-a', nome: 'Unidade', rep_config: {} };
  mocks.toast.mockReset();
  mocks.invoke.mockReset().mockResolvedValue({ data: [], error: null });
  requests = [];
  database = { id: 'company-a', organizationId: 'org-a', config: {}, jsonNull: false };
  allowUpdate = true;
  serverAddedValues = null;
  waitForUpdate = null;
  releaseUpdate = null;
  client = new PostgrestClient('https://synthetic.invalid', { fetch: syntheticFetch });
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('salvamento de Jornada e dispositivos', () => {
  it('preserva chaves, usa a resposta salva como nova base e permite nova edição', async () => {
    const original = {
      fullscreenAuto: true,
      detalheExterno: { texto: 'Matriz, & % " (á)', lista: [1, { ativa: true }] },
      livenessMinConfidence: 37,
      faceMatchThreshold: 42,
    };
    configure(original);
    serverAddedValues = { detalheExterno: { texto: 'retornado pelo servidor' }, livenessMinConfidence: 38 };
    render(<RepConfig />);
    fireEvent.click(screen.getByRole('switch', { name: 'Tela cheia automática' }));
    await save();
    await waitFor(() => expect(successToast()).toBe(true));

    const first = updates()[0];
    expect(first.url.pathname).toBe('/rpc/compare_and_set_company_rep_config');
    expect(first.url.search).toBe('');
    expect(first.body).toMatchObject({ p_organization_id: 'org-a', p_company_id: 'company-a', p_expected: original, p_expected_is_sql_null: false });
    expect(first.body?.p_next).toMatchObject({
      detalheExterno: original.detalheExterno,
      fullscreenAuto: false,
      livenessMinConfidence: 37,
      faceMatchThreshold: 42,
    });
    const firstSaved = structuredClone(database.config);

    fireEvent.click(screen.getByRole('switch', { name: 'Som de confirmação' }));
    await save();
    await waitFor(() => expect(updates()).toHaveLength(2));
    await waitFor(() => expect(mocks.toast.mock.calls.filter(([message]) => message.title === 'Regras atualizadas')).toHaveLength(2));
    const second = updates()[1];
    expect(second.body?.p_expected).toEqual(firstSaved);
    expect(second.body?.p_next).toMatchObject({
      detalheExterno: { texto: 'retornado pelo servidor' },
      livenessMinConfidence: 38,
      faceMatchThreshold: 42,
      somConfirmacao: false,
    });
  });

  it('informa erro quando nenhuma linha é atualizada e não mostra sucesso', async () => {
    configure({ outraChave: 'valor' });
    allowUpdate = false;
    render(<RepConfig />);
    await save();
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Configurações não foram salvas', variant: 'destructive',
      description: expect.stringContaining('verifique seu acesso'),
    })));
    expect(successToast()).toBe(false);
    expect(database.config).toEqual({ outraChave: 'valor' });
  });

  it('rejeita conflito com outra alteração e preserva os dados atuais do servidor', async () => {
    const original = { chaveExterna: { versao: 1 } };
    configure(original);
    render(<RepConfig />);
    database.config = { chaveExterna: { versao: 2 }, novaChave: 'não sobrescrever' };
    fireEvent.click(screen.getByRole('switch', { name: 'Som de confirmação' }));
    await save();
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Configurações não foram salvas', variant: 'destructive',
      description: expect.stringContaining('alteradas'),
    })));
    expect(updates()[0].body?.p_expected).toEqual(original);
    expect(database.config).toEqual({ chaveExterna: { versao: 2 }, novaChave: 'não sobrescrever' });
    expect(successToast()).toBe(false);
  });

  it.each([
    { label: 'NULL SQL', jsonNull: false },
    { label: 'null JSON', jsonNull: true },
  ])('identifica $label e salva com a comparação correta sem criar limiares', async ({ jsonNull }) => {
    configure(null, jsonNull);
    render(<RepConfig />);
    await save();
    await waitFor(() => expect(successToast()).toBe(true));
    expect(requests[0].url.searchParams.get('select')).toBe('rep_config_text:rep_config::text');
    const first = updates()[0];
    expect(first.url.search).toBe('');
    expect(first.body?.p_expected).toBeNull();
    expect(first.body?.p_expected_is_sql_null).toBe(!jsonNull);
    expect(first.body?.p_next).not.toHaveProperty('livenessMinConfidence');
    expect(first.body?.p_next).not.toHaveProperty('faceMatchThreshold');
    const saved = structuredClone(database.config);
    fireEvent.click(screen.getByRole('switch', { name: 'Som de confirmação' }));
    await save();
    await waitFor(() => expect(updates()).toHaveLength(2));
    expect(updates()[1].body?.p_expected).toEqual(saved);
  });

  it('interrompe a gravação se null mudar para objeto antes da verificação', async () => {
    configure(null);
    database.config = { outraTela: true };
    render(<RepConfig />);
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Configurações alteradas', variant: 'destructive',
    })));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(updates()).toHaveLength(0);
  });

  it.each([false, true])('rejeita alteração após verificar null (null JSON: %s)', async (jsonNull) => {
    configure(null, jsonNull);
    render(<RepConfig />);
    const button = screen.getByRole('button', { name: 'Salvar' });
    await waitFor(() => expect(button).toBeEnabled());
    database.config = { outraTela: 'alteração concorrente' };
    fireEvent.click(button);
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Configurações não foram salvas', variant: 'destructive',
    })));
    expect(database.config).toEqual({ outraTela: 'alteração concorrente' });
    expect(successToast()).toBe(false);
  });

  it('mantém a última base salva ao trocar de estabelecimento e voltar', async () => {
    configure({ externa: 'empresa A', fullscreenAuto: true });
    const companyA = mocks.company;
    const { rerender } = render(<RepConfig />);
    fireEvent.click(screen.getByRole('switch', { name: 'Tela cheia automática' }));
    await save();
    await waitFor(() => expect(successToast()).toBe(true));
    const savedA = structuredClone(database.config);

    mocks.company = { id: 'company-b', nome: 'Unidade B', rep_config: { externa: 'empresa B' } };
    database = { id: 'company-b', organizationId: 'org-a', config: { externa: 'empresa B' }, jsonNull: false };
    rerender(<RepConfig />);
    expect(screen.getByRole('switch', { name: 'Tela cheia automática' })).toBeChecked();

    mocks.company = companyA;
    database = { id: 'company-a', organizationId: 'org-a', config: savedA, jsonNull: false };
    rerender(<RepConfig />);
    expect(screen.getByRole('switch', { name: 'Tela cheia automática' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'Som de confirmação' }));
    await save();
    await waitFor(() => expect(mocks.toast.mock.calls.filter(([message]) => message.title === 'Regras atualizadas')).toHaveLength(2));
    expect(updates()[1].body?.p_expected).toEqual(savedA);
    expect(database.config).toMatchObject({ externa: 'empresa A', fullscreenAuto: false, somConfirmacao: false });
  });

  it('mantém as alterações feitas enquanto aguarda a resposta e bloqueia envio duplicado', async () => {
    configure({ externa: true });
    waitForUpdate = new Promise((resolve) => { releaseUpdate = resolve; });
    render(<RepConfig />);
    await save();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled());
    fireEvent.click(screen.getByRole('switch', { name: 'Som de confirmação' }));
    await act(async () => { releaseUpdate?.(); });
    await waitFor(() => expect(successToast()).toBe(true));
    waitForUpdate = null;
    await save();
    await waitFor(() => expect(updates()).toHaveLength(2));
    expect(updates()[1].body?.p_next.somConfirmacao).toBe(false);
    expect(database.config).toMatchObject({ externa: true, somConfirmacao: false });
  });

  it.each([
    { scenario: 'troca de estabelecimento', organizationId: 'org-a' },
    { scenario: 'troca de organização e estabelecimento', organizationId: 'org-b' },
  ])('identifica o estabelecimento salvo após $scenario', async ({ organizationId }) => {
    configure({ externa: 'empresa A' });
    mocks.company.nome = 'Unidade A';
    waitForUpdate = new Promise((resolve) => { releaseUpdate = resolve; });
    const { rerender } = render(<RepConfig />);
    await save();
    await waitFor(() => expect(updates()).toHaveLength(1));

    mocks.organizationId = organizationId;
    mocks.company = { id: 'company-b', nome: 'Unidade B', rep_config: { externa: 'empresa B' } };
    rerender(<RepConfig />);
    await act(async () => { releaseUpdate?.(); });
    await waitFor(() => expect(successToast()).toBe(true));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Regras atualizadas', description: expect.stringContaining('Unidade A'),
    }));

    waitForUpdate = null;
    database = { id: 'company-b', organizationId, config: { externa: 'empresa B' }, jsonNull: false };
    await save();
    await waitFor(() => expect(mocks.toast.mock.calls.filter(([message]) => message.title === 'Regras atualizadas')).toHaveLength(2));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Regras atualizadas', description: expect.stringContaining('Unidade B'),
    }));
    expect(updates()[1].body).toMatchObject({
      p_company_id: 'company-b', p_organization_id: organizationId, p_expected: { externa: 'empresa B' },
    });
    expect(updates()[1].url.search).toBe('');
    expect(database.config).toMatchObject({ externa: 'empresa B' });
  });

  it.skipIf(!disposableUrl || !disposableMarker || !disposableToken)('integra a tela ao PostgREST descartável com duas gravações e um conflito', async () => {
    client = disposableClient(disposableToken, true);
    const marker = await client.from('ponto_rep_test_marker').select('token').eq('token', disposableMarker!).maybeSingle();
    expect(marker.error).toBeNull();
    expect(marker.data?.token).toBe(disposableMarker);

    const initial = { externa: { texto: 'matriz & filial' }, livenessMinConfidence: 37, faceMatchThreshold: 42 };
    mocks.organizationId = fixture.orgA;
    mocks.company = { id: fixture.companyA, nome: 'Unidade sintética', rep_config: initial };
    const read = async () => client.from('companies').select('rep_config')
      .eq('organization_id', mocks.organizationId).eq('id', mocks.company.id).single();

    render(<RepConfig />);
    fireEvent.click(screen.getByRole('switch', { name: 'Tela cheia automática' }));
    await save();
    await waitFor(() => expect(successToast()).toBe(true));
    fireEvent.click(screen.getByRole('switch', { name: 'Som de confirmação' }));
    await save();
    await waitFor(() => expect(mocks.toast.mock.calls.filter(([message]) => message.title === 'Regras atualizadas')).toHaveLength(2));
    const current = await read();
    expect(current.error).toBeNull();
    expect(current.data?.rep_config).toMatchObject({
      ...initial, fullscreenAuto: false, somConfirmacao: false,
    });

    const changed = { ...current.data!.rep_config, outraTela: { versao: 2 } };
    const concurrent = await client.from('companies').update({ rep_config: changed })
      .eq('organization_id', mocks.organizationId).eq('id', mocks.company.id).select('rep_config');
    expect(concurrent.error).toBeNull();
    expect(concurrent.data).toHaveLength(1);
    fireEvent.click(screen.getByRole('switch', { name: 'Retorno automático' }));
    await save();
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Configurações não foram salvas', variant: 'destructive',
    })));
    expect((await read()).data?.rep_config).toEqual(changed);
    expect(mocks.toast.mock.calls.filter(([message]) => message.title === 'Regras atualizadas')).toHaveLength(2);
    expect(updates()).toHaveLength(3);
    for (const request of updates()) {
      expect(request.url.pathname).toBe('/rpc/compare_and_set_company_rep_config');
      expect(request.url.search).toBe('');
    }
  });

  it.skipIf(!disposableUrl || !disposableMarker || !disposableToken || !otherToken || !operatorToken || !serviceToken)(
    'confere autenticação, RLS, concorrência, null e corpo extenso no PostgREST', async () => {
      const owner = disposableClient(disposableToken, true);
      const marker = await owner.from('ponto_rep_test_marker').select('token').eq('token', disposableMarker!).maybeSingle();
      expect(marker.error).toBeNull();
      expect(marker.data?.token).toBe(disposableMarker);
      const args = {
        p_organization_id: fixture.orgA, p_company_id: fixture.companyC,
        p_expected: { versao: 1 }, p_expected_is_sql_null: false,
        p_next: { versao: 2, oculta: 'mantida' },
      };
      const invoke = (api: PostgrestClient, payload: object) => api.rpc('compare_and_set_company_rep_config', payload);
      expect((await invoke(disposableClient(), args)).error).not.toBeNull();
      expect((await invoke(disposableClient(serviceToken), args)).error).not.toBeNull();
      for (const token of [otherToken, operatorToken]) {
        const denied = await invoke(disposableClient(token), args);
        expect(denied.error).toBeNull();
        expect(denied.data).toEqual([]);
      }
      const crossTenant = await invoke(owner, {
        ...args, p_organization_id: fixture.orgB, p_company_id: fixture.companyB, p_expected: { versao: 1 },
      });
      expect(crossTenant.error).toBeNull();
      expect(crossTenant.data).toEqual([]);
      const wrongScope = await invoke(owner, { ...args, p_organization_id: fixture.orgB });
      expect(wrongScope.data).toEqual([]);

      const [one, two] = await Promise.all([
        invoke(owner, { ...args, p_next: { versao: 2, escolha: 'um' } }),
        invoke(owner, { ...args, p_next: { versao: 2, escolha: 'dois' } }),
      ]);
      expect(one.error).toBeNull();
      expect(two.error).toBeNull();
      expect([one.data.length, two.data.length].sort()).toEqual([0, 1]);

      for (const [companyId, isSqlNull] of [[fixture.sqlNull, true], [fixture.jsonNull, false]] as const) {
        const nullArgs = { ...args, p_company_id: companyId, p_expected: null, p_next: { salvo: true } };
        const wrong = await invoke(owner, { ...nullArgs, p_expected_is_sql_null: !isSqlNull });
        expect(wrong.error).toBeNull();
        expect(wrong.data).toEqual([]);
        const right = await invoke(owner, { ...nullArgs, p_expected_is_sql_null: isSqlNull });
        expect(right.error).toBeNull();
        expect(right.data).toEqual([{ rep_config: { salvo: true } }]);
      }

      const large = { localizacao: { latitude: -23.5, longitude: -46.6 }, externa: 'x'.repeat(20000) };
      const largeResult = await invoke(owner, {
        ...args, p_company_id: fixture.large, p_expected: large, p_next: { ...large, salva: true },
      });
      expect(largeResult.error).toBeNull();
      expect(largeResult.data).toHaveLength(1);
      const rpcRequests = requests.filter(({ method, url }) => method === 'POST' && url.pathname.startsWith('/rpc/'));
      expect(rpcRequests.length).toBeGreaterThan(0);
      expect(rpcRequests.every(({ url }) => url.search === '')).toBe(true);
      expect(rpcRequests.at(-1)?.body?.p_expected).toEqual(large);
    },
  );
});
