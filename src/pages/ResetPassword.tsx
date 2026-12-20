import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { resolvePontoHost } from '@/services/tenantHostname';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { ArrowRight, Building2, LockKeyhole, ShieldCheck } from 'lucide-react';
import './master/master.css';

export default function ResetPassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleBackToLogin = async () => {
    await supabase.auth.signOut();
    navigate('/auth', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 10) {
      toast({ title: 'Senha fraca', description: 'A senha deve ter pelo menos 10 caracteres.', variant: 'destructive' });
      return;
    }
    if (password !== confirm) {
      toast({ title: 'Senhas diferentes', description: 'A confirmação não confere com a nova senha.', variant: 'destructive' });
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      toast({ title: 'Erro', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Senha redefinida!', description: 'Sua senha foi alterada com sucesso.' });
      navigate(resolvePontoHost(window.location.hostname).kind === 'master' ? '/master' : '/auth', { replace: true });
    }
  };

  return (
    <div className="master-login">
      <div className="master-login__visual" aria-hidden="true">
        <div className="master-login__visual-inner">
          <div className="master-symbol"><Building2 size={23} /></div>
          <p className="master-login__eyebrow">WF PONTO · GESTÃO DE PONTO</p>
          <h2>Seu negócio,<br /><span>sob controle.</span></h2>
          <p>Uma visão clara da sua operação, dos seus clientes e das oportunidades de crescimento.</p>
          <div className="master-login__visual-footer"><ShieldCheck size={19} /> Acesso seguro à plataforma</div>
        </div>
      </div>
      <main className="master-login__form-wrap">
        <div className="master-login__form">
          <div className="master-brand"><span className="master-symbol"><Building2 size={20} /></span><span>WF<span>Ponto</span><small>GESTÃO DE PONTO</small></span></div>
          <div className="master-login__heading"><p>RECUPERAÇÃO DE ACESSO</p><h1>Redefinir senha</h1><span>Digite sua nova senha para recuperar o acesso.</span></div>
          <form onSubmit={handleSubmit} className="master-form">
            <label htmlFor="new-password">Nova senha</label>
            <div className="master-input-icon">
              <LockKeyhole size={18} />
              <input id="new-password" type="password" autoComplete="new-password" placeholder="Mínimo 10 caracteres" value={password} onChange={e => setPassword(e.target.value)} required minLength={10} />
            </div>
            <label htmlFor="confirm-password">Confirmar senha</label>
            <div className="master-input-icon">
              <LockKeyhole size={18} />
              <input id="confirm-password" type="password" autoComplete="new-password" placeholder="Repita a nova senha" value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={10} />
            </div>
            <button type="submit" className="master-button master-button--primary master-login__submit" disabled={loading}>
              {loading ? 'Redefinindo...' : 'Redefinir Senha'} <ArrowRight size={17} />
            </button>
          </form>
          <p className="master-login__hint"><button type="button" onClick={handleBackToLogin}>Voltar para o login</button></p>
          <p className="master-login__caption">Gestão de jornada</p>
        </div>
      </main>
    </div>
  );
}
