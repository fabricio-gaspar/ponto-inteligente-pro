import { FormEvent, useEffect, useRef, useState } from 'react';
import { browserApiUrl } from '@/services/tenantHostname';

type Props = {
  organizationSlug: string;
  companyId: string;
  onComplete: () => void;
  onCancel: () => void;
};

type LoginResponse = {
  success: boolean;
  token?: string;
  employee?: { empresa_id: string; must_change_password?: boolean };
};
type Term = { term: string; version: string; termHash: string };
class PortalRequestError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

async function request<T>(action: string, data: Record<string, unknown> = {}, token?: string): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(`${browserApiUrl(import.meta.env.VITE_SUPABASE_URL)}/functions/v1/employee-portal`, {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { 'x-portal-token': token } : {}) },
      body: JSON.stringify({ action, ...data }),
    });
  } catch {
    throw new PortalRequestError('Não foi possível confirmar a resposta do servidor.');
  } finally { window.clearTimeout(timeout); }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new PortalRequestError(typeof result?.error === 'string' ? result.error : 'Erro ao comunicar com o servidor.', response.status);
  if (!result || typeof result !== 'object') throw new Error('Resposta inválida do servidor.');
  return result as T;
}

export function KioskBiometricConsent(props: Props) {
  return <ConsentFlow key={JSON.stringify([props.organizationSlug, props.companyId])} {...props} />;
}

function ConsentFlow({ organizationSlug, companyId, onComplete, onCancel }: Props) {
  const [step, setStep] = useState<'login' | 'password' | 'loading-term' | 'term'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [term, setTerm] = useState<Term | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const token = useRef<string | null>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const lastActivity = useRef(Date.now());

  useEffect(() => {
    const lifecycle = generation;
    const sessionRef = token;
    const current = ++lifecycle.current;
    return () => {
      if (lifecycle.current === current) lifecycle.current++;
      const session = sessionRef.current;
      sessionRef.current = null;
      if (session) void request('logout', {}, session).catch(() => {});
    };
  }, []);

  const logout = async () => {
    const session = token.current;
    token.current = null;
    if (session) await request('logout', {}, session);
  };
  const loadTerm = async (session: string, current: number) => {
    const result = await request<Term>('consentimento', {}, session);
    if (typeof result.term !== 'string' || !result.term || typeof result.version !== 'string' || !result.version || !/^[0-9a-f]{64}$/.test(result.termHash)) {
      throw new Error('O termo de consentimento não está disponível.');
    }
    if (generation.current === current) { setTerm(result); setStep('term'); setPassword(''); }
  };
  const run = async (operation: (current: number) => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    const current = generation.current;
    setBusy(true); setError('');
    try { await operation(current); }
    catch (cause) {
      if (generation.current === current) setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.');
    } finally {
      inFlight.current = false;
      if (generation.current === current) setBusy(false);
    }
  };
  const login = (event: FormEvent) => {
    event.preventDefault();
    void run(async (current) => {
      const result = await request<LoginResponse>('login', { organizationSlug, companyId, sessionScope: 'kiosk_biometric', identificador: identifier, senha: password });
      if (generation.current !== current) {
        if (result.token) void request('logout', {}, result.token).catch(() => {});
        return;
      }
      if (result.token) token.current = result.token;
      if (!result.success || !result.token || !result.employee) {
        await logout().catch(() => {});
        throw new Error('Não foi possível iniciar a sessão.');
      }
      if (result.employee.empresa_id !== companyId) {
        await logout().catch(() => {});
        if (generation.current === current) setPassword('');
        throw new Error('Este funcionário não pertence à empresa deste quiosque.');
      }
      if (result.employee.must_change_password) setStep('password');
      else { setStep('loading-term'); await loadTerm(result.token, current); }
    });
  };
  const changePassword = (event: FormEvent) => {
    event.preventDefault();
    void run(async (current) => {
      if (newPassword.length < 10 || new TextEncoder().encode(newPassword).length > 72 || newPassword !== confirmation || newPassword === password) {
        throw new Error('Use uma nova senha diferente, com ao menos 10 caracteres e no máximo 72 bytes, e confirme-a.');
      }
      const session = token.current;
      if (!session) throw new Error('Sessão encerrada.');
      const result = await request<{ success: boolean }>('alterar-senha', { senha: password, novaSenha: newPassword }, session);
      if (!result.success) throw new Error('Não foi possível alterar a senha.');
      if (generation.current !== current) return;
      setPassword(''); setNewPassword(''); setConfirmation(''); setStep('loading-term');
      await loadTerm(session, current);
    });
  };
  const accept = (event: FormEvent) => {
    event.preventDefault();
    void run(async (current) => {
      const session = token.current;
      if (!session || !checked || !password || !term) throw new Error('Confirme sua escolha e senha.');
      let result: { success: boolean };
      try {
        result = await request<{ success: boolean }>('consentir-biometria', { senha: password, confirmed: true, termVersion: term.version, termHash: term.termHash }, session);
      } catch (cause) {
        if (cause instanceof PortalRequestError && (!cause.status || cause.status >= 500)) {
          setPassword(''); setChecked(false);
          await logout().catch(() => {});
          if (generation.current === current) setStep('login');
          throw Object.assign(new Error('Não foi possível confirmar se sua escolha foi registrada. Peça ao responsável para verificar antes de tentar novamente.'), { cause });
        }
        if (cause instanceof PortalRequestError && cause.status === 409) {
          setPassword(''); setChecked(false); setStep('loading-term');
          throw Object.assign(new Error('O termo foi atualizado. Carregue novamente e leia o texto antes de confirmar.'), { cause });
        }
        throw cause;
      }
      if (!result.success) throw new Error('Não foi possível registrar o consentimento.');
      if (generation.current !== current) return;
      setPassword('');
      // O aceite já foi registrado; a falha de rede no logout não deve permitir repeti-lo.
      await logout().catch(() => {});
      if (generation.current === current) onComplete();
    });
  };
  const cancel = () => {
    void run(async (current) => {
      setPassword(''); setNewPassword(''); setConfirmation('');
      await logout().catch(() => {});
      if (generation.current === current) onCancel();
    });
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!inFlight.current && Date.now() - lastActivity.current >= 120000) onCancel();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [onCancel]);

  return <main className="terminal-face-stage" onPointerDown={() => { lastActivity.current = Date.now(); }} onKeyDown={() => { lastActivity.current = Date.now(); }}><section className="w-full max-w-xl space-y-4 rounded-2xl border border-white/20 bg-white/5 p-6" aria-busy={busy}>
    <h2 className="text-xl font-bold">Consentimento biométrico</h2>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Aguarde...</p>}
    {step === 'login' && <form onSubmit={login} autoComplete="off" className="space-y-3">
      <label className="block">Número identificador<input className="block w-full rounded border p-2" autoComplete="off" required value={identifier} onChange={e => setIdentifier(e.target.value)} /></label>
      <label className="block">Senha pessoal<input className="block w-full rounded border p-2" type="password" autoComplete="off" required value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="rounded border px-4 py-2" disabled={busy} type="submit">Entrar</button>
    </form>}
    {step === 'password' && <form onSubmit={changePassword} autoComplete="off" className="space-y-3">
      <p>Troque sua senha inicial para continuar.</p>
      <label className="block">Nova senha<input className="block w-full rounded border p-2" type="password" autoComplete="new-password" required value={newPassword} onChange={e => setNewPassword(e.target.value)} /></label>
      <label className="block">Confirme a nova senha<input className="block w-full rounded border p-2" type="password" autoComplete="new-password" required value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
      <button className="rounded border px-4 py-2" disabled={busy} type="submit">Alterar senha</button>
    </form>}
    {step === 'loading-term' && !busy && <button className="rounded border px-4 py-2" type="button" onClick={() => void run(async current => {
      const session = token.current;
      if (!session) throw new Error('Sessão encerrada.');
      await loadTerm(session, current);
    })}>Tentar carregar termo novamente</button>}
    {step === 'term' && term && <form onSubmit={accept} autoComplete="off" className="space-y-3">
      <p>Versão: {term.version}</p><div className="whitespace-pre-wrap">{term.term}</div>
      <p>Se não autorizar, procure o responsável para orientação sobre outro meio de registro.</p>
      <label className="flex gap-2"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />Li o termo e autorizo o uso da minha biometria.</label>
      <label className="block">Confirme sua senha pessoal<input className="block w-full rounded border p-2" type="password" autoComplete="off" required value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="rounded border px-4 py-2" type="submit" disabled={busy || !checked || !password}>Autorizar biometria</button>
    </form>}
    <button className="rounded border px-4 py-2" type="button" disabled={busy} onClick={cancel}>{step === 'term' ? 'Recusar e sair' : 'Cancelar'}</button>
  </section></main>;
}

export default KioskBiometricConsent;
