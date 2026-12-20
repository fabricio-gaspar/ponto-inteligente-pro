import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { resolvePontoHost } from '@/services/tenantHostname';
import { usePortal } from '@/contexts/PortalContext';
import { ArrowRight, Building2, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';
import '../master/master.css';

export default function PortalLogin() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = usePortal();
  const host = resolvePontoHost(window.location.hostname);
  const hostSlug = host.kind === 'organization' ? host.slug : '';
  const { branding, pending, unavailable } = useTenantBranding();
  const [organizationSlug, setOrganizationSlug] = useState(hostSlug);
  const [identificador, setIdentificador] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => { document.title = branding?.name ? `${branding.name} | WF Ponto` : 'WF Ponto | Portal do Funcionário'; }, [branding?.name]);

  React.useEffect(() => {
    if (isAuthenticated) navigate('/portal/dashboard');
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationSlug.trim() || !identificador.trim() || !senha) {
      setError('Informe a empresa, seu identificador e a senha');
      return;
    }
    setLoading(true);
    setError('');
    const result = await login(
      (branding?.slug || organizationSlug).trim().toLowerCase(),
      identificador.trim(),
      senha,
    );
    setLoading(false);
    if (result.success) {
      navigate('/portal/dashboard');
    } else {
      setError(result.error || 'Erro ao fazer login');
    }
  };

  return (
    <div className="master-login">
      <div className="master-login__visual" aria-hidden="true">
        <div className="master-login__visual-inner">
          <div className="master-symbol"><Building2 size={23} /></div>
          <p className="master-login__eyebrow">WF PONTO · GESTÃO DE PONTO</p>
          <h2>Seu ponto,<br /><span>sob controle.</span></h2>
          <p>Acesse seus dados de forma rápida e segura.</p>
          <div className="master-login__visual-footer"><ShieldCheck size={19} /> Portal do Funcionário</div>
        </div>
      </div>
      <main className="master-login__form-wrap"><div className="master-login__form">
        <div className="master-brand"><span className="master-symbol"><Building2 size={20} /></span><span>WF<span>Ponto</span><small>PORTAL DO FUNCIONÁRIO</small></span></div>
        <div className="master-login__heading">
          <p>BOAS-VINDAS</p>
          <h1>Portal do Funcionário</h1>
          <span>Informe seus dados para entrar.</span>
        </div>
        {branding && <div className="mb-4 flex items-center gap-3">
          {branding.logo && <img src={branding.logo} alt={`Logotipo de ${branding.name}`} className="max-h-16 max-w-40 object-contain" />}
          <span className="text-sm font-semibold text-slate-700">{branding.name}</span>
        </div>}
        <form onSubmit={handleSubmit} className="master-form">
          {hostSlug ? (unavailable || pending ? <p role="status" className="master-form-note">{unavailable ? 'Empresa indisponível neste endereço.' : 'Identificando empresa...'}</p> : null) : <>
            <label htmlFor="portal-organization">Código da empresa</label>
            <div className="master-input-icon"><Building2 size={18} aria-hidden="true" /><input id="portal-organization" value={organizationSlug} onChange={(event) => setOrganizationSlug(event.target.value)} placeholder="Ex: minha-empresa" autoComplete="organization" autoFocus /></div>
          </>}
          <label htmlFor="portal-identificador">Número Identificador</label>
          <div className="master-input-icon"><UserRound size={18} aria-hidden="true" /><input id="portal-identificador" value={identificador} onChange={(e) => setIdentificador(e.target.value)} placeholder="Ex: 131" autoComplete="username" /></div>
          <label htmlFor="portal-senha">Senha</label>
          <div className="master-input-icon"><LockKeyhole size={18} aria-hidden="true" /><input id="portal-senha" type={showPassword ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha fornecida pelo RH" autoComplete="current-password" style={{ paddingRight: '48px' }} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-slate-500">
              {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </button>
          </div>
          {error && <p className="master-form-error" role="alert">{error}</p>}
          <button type="submit" disabled={loading || pending || unavailable} className="master-button master-button--primary master-login__submit">{loading ? 'Entrando...' : 'Entrar'} <ArrowRight size={17} aria-hidden="true" /></button>
        </form>
      </div></main>
    </div>
  );
}
