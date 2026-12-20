import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import './master.css';

export default function MasterLogin() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { document.title = 'WF Ponto | Painel Master'; }, []);
  if (loading) return <div className="master-wait" role="status">Carregando acesso...</div>;
  if (user) return <Navigate to="/master" replace />;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      setPassword('');
      navigate('/master', { replace: true });
    } catch {
      setError('Não foi possível entrar. Confira seu e-mail e sua senha.');
    } finally { setBusy(false); }
  }

  return <div className="master-login">
    <div className="master-login__visual" aria-hidden="true">
      <div className="master-login__visual-inner"><div className="master-symbol"><Building2 size={23} /></div>
        <p className="master-login__eyebrow">WF PONTO · GESTÃO DE PONTO</p>
        <h2>Seu negócio,<br /><span>sob controle.</span></h2>
        <p>Uma visão clara da sua operação, dos seus clientes e das oportunidades de crescimento.</p>
        <div className="master-login__visual-footer"><ShieldCheck size={19} /> Acesso exclusivo à equipe da plataforma</div>
      </div>
    </div>
    <main className="master-login__form-wrap"><div className="master-login__form">
      <div className="master-brand"><span className="master-symbol"><Building2 size={20} /></span><span>WF<span>Ponto</span><small>PAINEL MASTER</small></span></div>
      <div className="master-login__heading"><p>BOAS-VINDAS</p><h1>Entre na sua conta</h1><span>Use seu acesso autorizado para administrar a plataforma.</span></div>
      <form onSubmit={submit} className="master-form">
        <label htmlFor="master-email">E-mail</label><div className="master-input-icon"><Mail size={18} /><input id="master-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required placeholder="seu@email.com" /></div>
        <label htmlFor="master-password">Senha</label><div className="master-input-icon"><LockKeyhole size={18} /><input id="master-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required placeholder="Sua senha" /></div>
        {error && <p className="master-form-error" role="alert">{error}</p>}
        <button className="master-button master-button--primary master-login__submit" type="submit" disabled={busy}>{busy ? 'Entrando...' : 'Entrar no painel'} <ArrowRight size={17} /></button>
      </form>
      <p className="master-login__hint">Precisa recuperar o acesso? <a href="#/auth?recuperar=1">Use a recuperação de senha</a>.</p>
      <p className="master-login__caption">Acesso restrito a pessoas autorizadas pela WF Ponto.</p>
    </div></main>
  </div>;
}
