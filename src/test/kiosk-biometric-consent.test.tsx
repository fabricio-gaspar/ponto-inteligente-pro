import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { KioskBiometricConsent } from '@/components/kiosk/KioskBiometricConsent';

type Call = { action: string; confirmed?: boolean; identificador?: string; termVersion?: string; termHash?: string; sessionScope?: string; companyId?: string };
const calls: Call[] = [];
let company = 'empresa-a';
let mustChange = false;
let complete: Mock<() => void>;
let cancel: Mock<() => void>;
const samplePassword = 'exemplo-pessoal-123';
const replacementPassword = 'outra-senha-456';

beforeEach(() => {
  calls.length = 0; company = 'empresa-a'; mustChange = false;
  complete = vi.fn(); cancel = vi.fn();
  vi.spyOn(Storage.prototype, 'setItem');
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Call;
    calls.push(body);
    const data = body.action === 'login'
      ? { success: true, token: 'token-teste', employee: { empresa_id: company, must_change_password: mustChange } }
      : body.action === 'consentimento'
        ? { term: 'Termo exato\nSegunda linha', version: 'v-teste', termHash: 'a'.repeat(64) }
        : { success: true };
    return { ok: true, json: async () => data };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function mount() {
  return render(<KioskBiometricConsent organizationSlug="organizacao" companyId="empresa-a" onComplete={complete} onCancel={cancel} />);
}
function login() {
  fireEvent.change(screen.getByLabelText('Número identificador'), { target: { value: '123' } });
  fireEvent.change(screen.getByLabelText('Senha pessoal'), { target: { value: samplePassword } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}
function assertNoStorage() { expect(Storage.prototype.setItem).not.toHaveBeenCalled(); }
function actions() { return calls.map(call => call.action); }

describe('consentimento biométrico no quiosque', () => {
  it('exibe o termo retornado e registra o aceite pessoal antes de encerrar a sessão', async () => {
    mount(); login();
    expect(await screen.findByText('Versão: v-teste')).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.textContent === 'Termo exato\nSegunda linha')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Autorizar biometria' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Confirme sua senha pessoal'), { target: { value: samplePassword } });
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar biometria' }));
    await waitFor(() => expect(complete).toHaveBeenCalledOnce());
    expect(actions()).toEqual(['login', 'consentimento', 'consentir-biometria', 'logout']);
    expect(calls[0]).toMatchObject({ sessionScope: 'kiosk_biometric', companyId: 'empresa-a' });
    expect(calls[2].confirmed).toBe(true);
    expect(calls[2].termVersion).toBe('v-teste');
    expect(calls[2].termHash).toBe('a'.repeat(64));
    const requests = vi.mocked(fetch).mock.calls;
    expect(requests.every(([url]) => String(url).endsWith('/functions/v1/employee-portal'))).toBe(true);
    expect(requests.slice(1).every(([, init]) => (init?.headers as Record<string, string>)['x-portal-token'] === 'token-teste')).toBe(true);
    expect(cancel).not.toHaveBeenCalled(); assertNoStorage();
  });
  it('recusa sem consentir nem revogar consentimento anterior', async () => {
    mount(); login();
    await screen.findByText('Versão: v-teste');
    expect(screen.getByText(/procure o responsável para orientação sobre outro meio de registro/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recusar e sair' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    expect(actions()).toEqual(['login', 'consentimento', 'logout']);
    expect(complete).not.toHaveBeenCalled(); assertNoStorage();
  });
  it('encerra sessão de outra empresa antes de consultar termo', async () => {
    company = 'empresa-b'; mount(); login();
    expect(await screen.findByRole('alert')).toHaveTextContent('não pertence');
    expect(actions()).toEqual(['login', 'logout']);
    expect(complete).not.toHaveBeenCalled(); assertNoStorage();
  });
  it('exige troca de senha antes de consultar e confirmar o termo', async () => {
    mustChange = true; mount(); login();
    await screen.findByText('Troque sua senha inicial para continuar.');
    expect(actions()).toEqual(['login']);
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: replacementPassword } });
    fireEvent.change(screen.getByLabelText('Confirme a nova senha'), { target: { value: replacementPassword } });
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }));
    await screen.findByText('Versão: v-teste');
    expect(actions()).toEqual(['login', 'alterar-senha', 'consentimento']);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Confirme sua senha pessoal'), { target: { value: replacementPassword } });
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar biometria' }));
    await waitFor(() => expect(complete).toHaveBeenCalledOnce());
    expect(actions()).toEqual(['login', 'alterar-senha', 'consentimento', 'consentir-biometria', 'logout']);
    assertNoStorage();
  });
  it('impede cancelar enquanto a solicitação de aceite está em andamento', async () => {
    mount(); login();
    await screen.findByText('Versão: v-teste');
    let finish!: (value: unknown) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve as (value: unknown) => void; }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Confirme sua senha pessoal'), { target: { value: samplePassword } });
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar biometria' }));
    const refusal = screen.getByRole('button', { name: 'Recusar e sair' });
    expect(refusal).toBeDisabled();
    fireEvent.click(refusal);
    expect(cancel).not.toHaveBeenCalled();
    finish({ ok: true, json: async () => ({ success: true }) });
    await waitFor(() => expect(complete).toHaveBeenCalledOnce());
    expect(actions()).toEqual(['login', 'consentimento', 'logout']); assertNoStorage();
  });
  it('permite tentar novamente se a consulta do termo falhar', async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => ({ ok: true, json: async () => ({ success: true, token: 'token-teste', employee: { empresa_id: 'empresa-a' } }) } as Response));
    vi.mocked(fetch).mockImplementationOnce(async () => ({ ok: false, json: async () => ({ error: 'Serviço indisponível.' }) } as Response));
    mount(); login();
    expect(await screen.findByRole('alert')).toHaveTextContent('Serviço indisponível.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar carregar termo novamente' }));
    expect(await screen.findByText('Versão: v-teste')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recusar e sair' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    expect(actions()).toEqual(['consentimento', 'logout']); assertNoStorage();
  });
  it('revoga a sessão recebida após a desmontagem durante o login', async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve as (value: unknown) => void; }));
    const view = mount(); login(); view.unmount();
    finish({ ok: true, json: async () => ({ success: true, token: 'token-teste', employee: { empresa_id: 'empresa-a' } }) });
    await waitFor(() => expect(actions()).toEqual(['logout']));
    expect(complete).not.toHaveBeenCalled(); expect(cancel).not.toHaveBeenCalled(); assertNoStorage();
  });
  it('exige nova leitura quando o termo foi atualizado', async () => {
    mount(); login(); await screen.findByText('Versão: v-teste');
    vi.mocked(fetch).mockImplementationOnce(async () => ({ ok: false, status: 409, json: async () => ({ error: 'Termo alterado.' }) } as Response));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Confirme sua senha pessoal'), { target: { value: samplePassword } });
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar biometria' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O termo foi atualizado');
    expect(complete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar carregar termo novamente' }));
    await screen.findByText('Versão: v-teste');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });
  it('não declara sucesso quando a confirmação falha por rede', async () => {
    mount(); login(); await screen.findByText('Versão: v-teste');
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Falha de conexão'));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Confirme sua senha pessoal'), { target: { value: samplePassword } });
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar biometria' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar se sua escolha foi registrada');
    expect(complete).not.toHaveBeenCalled();
    expect(actions()).toEqual(['login', 'consentimento', 'logout']);
    assertNoStorage();
  });
});
