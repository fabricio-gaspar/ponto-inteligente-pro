import { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { browserApiUrl } from '@/services/tenantHostname';

export default function MasterPassword() {
  const { user } = useAuth();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setSuccess(false);
    if (!user?.email || password.length < 10 || password !== confirmation || password === current) {
      setMessage('Confira os campos. A nova senha deve ter pelo menos 10 caracteres, ser diferente da atual e coincidir com a confirmação.');
      return;
    }
    setBusy(true);
    try {
      const verifier = createClient(browserApiUrl(import.meta.env.VITE_SUPABASE_URL), import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const check = await verifier.auth.signInWithPassword({ email: user.email, password: current });
      if (check.error || check.data.user?.id !== user.id) {
        setMessage('Não foi possível confirmar sua senha atual.');
        return;
      }
      const result = await supabase.auth.updateUser({ password });
      if (result.error) throw result.error;
      setCurrent('');
      setPassword('');
      setConfirmation('');
      setSuccess(true);
      setMessage('Senha alterada com sucesso.');
    } catch {
      setMessage('Não foi possível alterar a senha. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="master-panel">
    <div className="master-panel__heading"><div><p>SEGURANÇA</p><h2>Alterar minha senha</h2><span>Confirme sua senha atual para escolher uma nova.</span></div></div>
    <form onSubmit={submit} className="master-form">
      <label htmlFor="master-current-password">Senha atual</label>
      <input id="master-current-password" type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} />
      <label htmlFor="master-new-password">Nova senha</label>
      <input id="master-new-password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} />
      <label htmlFor="master-confirm-password">Confirmar nova senha</label>
      <input id="master-confirm-password" type="password" autoComplete="new-password" minLength={10} required value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      {message && <p role={success ? 'status' : 'alert'}>{message}</p>}
      <button className="master-button master-button--primary" disabled={busy} type="submit">{busy ? 'Salvando...' : 'Alterar senha'}</button>
    </form>
  </section>;
}
