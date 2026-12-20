import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { resolvePontoHost } from '@/services/tenantHostname';
import { usePortal } from '@/contexts/PortalContext';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Fingerprint, Loader2, Eye, EyeOff } from 'lucide-react';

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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[hsl(210,12%,10%)] via-[hsl(210,12%,15%)] to-[hsl(210,12%,12%)] p-4">
      <div className="w-full max-w-md">
        {/* Logo / Branding */}
        <div className="text-center mb-8">
          {branding?.logo ? <img src={branding.logo} alt={`Logotipo de ${branding.name}`} className="mx-auto mb-4 h-16 max-w-40 object-contain" /> :
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[hsl(210,12%,39%)] to-[hsl(210,12%,50%)] mb-4"><Fingerprint className="w-8 h-8 text-white" /></div>}
          {branding && <p className="text-white font-semibold">{branding.name}</p>}
          <h1 className="text-2xl font-bold text-white tracking-tight">Portal do Funcionário</h1>
          <p className="text-sm text-[hsl(210,12%,55%)] mt-1">Acesse seus dados de forma rápida e segura</p>
        </div>

        {/* Login Card */}
        <div className="bg-[hsl(210,12%,16%)] border border-[hsl(210,12%,25%)] rounded-2xl p-8 shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-5">
            {hostSlug ? <p role="status" className="text-sm text-white">{unavailable ? 'Empresa indisponível neste endereço.' : pending ? 'Identificando empresa...' : 'Empresa identificada pelo endereço'}</p> :
            <div className="space-y-2">
              <Label className="text-sm text-[hsl(210,12%,65%)]">Código da empresa</Label>
              <Input
                value={organizationSlug}
                onChange={(event) => setOrganizationSlug(event.target.value)}
                placeholder="Ex: minha-empresa"
                autoComplete="organization"
                autoFocus
                className="h-12 bg-[hsl(210,12%,12%)] border-[hsl(210,12%,25%)] text-white placeholder:text-[hsl(210,12%,40%)] focus-visible:ring-[hsl(210,12%,39%)]"
              />
            </div>}
            <div className="space-y-2">
              <Label className="text-sm text-[hsl(210,12%,65%)]">Número Identificador</Label>
              <Input
                value={identificador}
                onChange={(e) => setIdentificador(e.target.value)}
                placeholder="Ex: 131"
                autoComplete="username"
                className="h-12 bg-[hsl(210,12%,12%)] border-[hsl(210,12%,25%)] text-white placeholder:text-[hsl(210,12%,40%)] focus-visible:ring-[hsl(210,12%,39%)]"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm text-[hsl(210,12%,65%)]">Senha</Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Senha fornecida pelo RH"
                  autoComplete="current-password"
                  className="h-12 bg-[hsl(210,12%,12%)] border-[hsl(210,12%,25%)] text-white placeholder:text-[hsl(210,12%,40%)] focus-visible:ring-[hsl(210,12%,39%)] pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(210,12%,45%)] hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-[hsl(0,72%,50%,0.15)] border border-[hsl(0,72%,50%,0.3)] text-[hsl(0,84%,70%)] text-sm rounded-lg p-3">
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading || pending || unavailable}
              className="w-full h-12 bg-gradient-to-r from-[hsl(210,12%,39%)] to-[hsl(210,12%,45%)] hover:from-[hsl(210,12%,35%)] hover:to-[hsl(210,12%,40%)] text-white font-semibold text-sm rounded-xl shadow-lg shadow-[hsl(210,12%,39%,0.25)]"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Entrar'}
            </Button>
          </form>
        </div>

        <p className="text-center text-xs text-[hsl(210,12%,40%)] mt-6">
          WF Ponto &bull; Portal do Funcionário
        </p>
      </div>
    </div>
  );
}
