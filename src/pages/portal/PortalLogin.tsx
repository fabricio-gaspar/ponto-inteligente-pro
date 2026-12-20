import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePortal } from '@/contexts/PortalContext';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Fingerprint, Loader2, Eye, EyeOff } from 'lucide-react';
import { resolvePontoHost } from '@/services/tenantHostname';
import { useTenantBranding } from '@/hooks/useTenantBranding';

export default function PortalLogin() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = usePortal();
  const host = resolvePontoHost(window.location.hostname);
  const hostSlug = host.kind === 'organization' ? host.slug : '';
  const { branding, unavailable, pending } = useTenantBranding();
  const [organizationSlug, setOrganizationSlug] = useState(hostSlug);
  const [identificador, setIdentificador] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
      organizationSlug.trim().toLowerCase(),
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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[hsl(220,25%,10%)] via-[hsl(220,30%,15%)] to-[hsl(215,35%,12%)] p-4">
      <div className="w-full max-w-md">
        {/* Logo / Branding */}
        <div className="text-center mb-8">
          {branding?.logo ? <img src={branding.logo} alt={`Logotipo de ${branding.name}`} className="mx-auto mb-4 h-16 max-w-40 object-contain" /> : <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[hsl(200,98%,39%)] to-[hsl(198,93%,50%)] mb-4">
            <Fingerprint className="w-8 h-8 text-white" />
          </div>}
          {branding && <p className="text-sm font-semibold text-white mb-1">{branding.name}</p>}
          <h1 className="text-2xl font-bold text-white tracking-tight">Portal do Funcionário</h1>
          <p className="text-sm text-[hsl(215,20%,55%)] mt-1">Acesse seus dados de forma rápida e segura</p>
        </div>

        {/* Login Card */}
        <div className="bg-[hsl(220,25%,16%)] border border-[hsl(215,20%,25%)] rounded-2xl p-8 shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              {hostSlug ? <p className="text-sm text-[hsl(215,20%,65%)]">{unavailable ? 'Empresa indisponível neste endereço.' : pending ? 'Identificando empresa...' : 'Empresa identificada pelo endereço'}</p> : <>
              <Label className="text-sm text-[hsl(215,20%,65%)]">Código da empresa</Label>
              <Input
                value={organizationSlug}
                onChange={(event) => setOrganizationSlug(event.target.value)}
                placeholder="Ex: minha-empresa"
                autoComplete="organization"
                autoFocus
                className="h-12 bg-[hsl(220,25%,12%)] border-[hsl(215,20%,25%)] text-white placeholder:text-[hsl(215,20%,40%)] focus-visible:ring-[hsl(200,98%,39%)]"
              />
              </>}
            </div>
            <div className="space-y-2">
              <Label className="text-sm text-[hsl(215,20%,65%)]">Número Identificador</Label>
              <Input
                value={identificador}
                onChange={(e) => setIdentificador(e.target.value)}
                placeholder="Ex: 131"
                autoComplete="username"
                className="h-12 bg-[hsl(220,25%,12%)] border-[hsl(215,20%,25%)] text-white placeholder:text-[hsl(215,20%,40%)] focus-visible:ring-[hsl(200,98%,39%)]"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm text-[hsl(215,20%,65%)]">Senha</Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Senha fornecida pelo RH"
                  autoComplete="current-password"
                  className="h-12 bg-[hsl(220,25%,12%)] border-[hsl(215,20%,25%)] text-white placeholder:text-[hsl(215,20%,40%)] focus-visible:ring-[hsl(200,98%,39%)] pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(215,20%,45%)] hover:text-white transition-colors"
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
              className="w-full h-12 bg-gradient-to-r from-[hsl(200,98%,39%)] to-[hsl(198,93%,45%)] hover:from-[hsl(200,98%,35%)] hover:to-[hsl(198,93%,40%)] text-white font-semibold text-sm rounded-xl shadow-lg shadow-[hsl(200,98%,39%,0.25)]"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Entrar'}
            </Button>
          </form>
        </div>

        <p className="text-center text-xs text-[hsl(215,20%,40%)] mt-6">
          PontoWeb Pro &bull; Portal do Funcionário
        </p>
      </div>
    </div>
  );
}
