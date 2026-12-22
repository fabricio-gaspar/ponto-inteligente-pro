import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { resolvePontoHost } from '@/services/tenantHostname';
import { recoveryRedirect } from '@/services/passwordRecovery';
import { tenantPath, validTenantSlug } from '@/services/tenantLinks';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { LogIn, UserPlus, Mail, Lock, User, Building2, ShieldCheck } from 'lucide-react';
import './master/master.css';
import { useAuth } from '@/contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function Auth() {
  const location = useLocation();
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupNome, setSignupNome] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [showReset, setShowReset] = useState(() => new URLSearchParams(location.search).get('recuperar') === '1');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const host = resolvePontoHost(window.location.hostname);
  const requested = host.kind === 'organization' ? host.slug : new URLSearchParams(location.search).get('empresa') || undefined;
  const { branding, pending, unavailable, notFound } = useTenantBranding(validTenantSlug(requested) ? requested : null);
  const destination = validTenantSlug(requested) ? tenantPath(requested, 'gestao') : host.kind === 'master' ? '/master' : '/dashboard';
  const { user } = useAuth();
  useEffect(() => { document.title = branding?.name ? `${branding.name} | WF Ponto` : 'WF Ponto | Acesso'; }, [branding?.name]);
  const recoveryExpired = new URLSearchParams(location.search).get('recuperacao') === 'expirada';

  if (user && !recoveryExpired) {
    return <Navigate to={destination} replace />;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });
      if (error) {
        toast({ title: 'Erro ao entrar', description: error.code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : error.message, variant: 'destructive' });
      } else {
        navigate(destination, { replace: true });
      }
    } catch {
      toast({ title: 'Erro ao entrar', description: 'Não foi possível conectar. Verifique a conexão e tente novamente.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupPassword.length < 10) {
      toast({ title: 'Senha fraca', description: 'A senha deve ter pelo menos 10 caracteres.', variant: 'destructive' });
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email: signupEmail,
      password: signupPassword,
      options: {
        emailRedirectTo: window.location.origin,
        data: { nome: signupNome },
      },
    });
    setLoading(false);
    if (error) {
      toast({ title: 'Erro no cadastro', description: error.message, variant: 'destructive' });
    } else {
      toast({
        title: 'Conta criada!',
        description: 'Verifique seu email para confirmar o cadastro.',
      });
    }
  };

  const companyLogin = host.kind === 'organization';
  return (
    <div className="master-login">
      <div className="master-login__visual" aria-hidden="true"><div className="master-login__visual-inner">
        <div className="master-symbol"><Building2 size={23} /></div>
        <p className="master-login__eyebrow">WF PONTO · GESTÃO DE PONTO</p>
        <h2>Sua jornada,<br /><span>sob controle.</span></h2>
        <p>Uma visão clara da jornada e dos registros da sua equipe.</p>
        <div className="master-login__visual-footer"><ShieldCheck size={19} /> {companyLogin ? 'Acesso exclusivo à empresa' : 'Acesso para pessoas autorizadas'}</div>
      </div></div>
      <main className="master-login__form-wrap">
      <div className="master-login__form">
        <div className="master-brand"><span className="master-symbol"><Building2 size={20} /></span><span>WF<span>Ponto</span><small>{companyLogin ? 'PAINEL DA EMPRESA' : host.kind === 'master' ? 'PAINEL MASTER' : 'ACESSO AO SISTEMA'}</small></span></div>
        <div className="master-login__heading"><p>{showReset ? 'RECUPERAÇÃO DE ACESSO' : 'BOAS-VINDAS'}</p><h1>{showReset ? 'Recuperar senha' : 'Entre na sua conta'}</h1><span>{showReset ? 'Informe seu e-mail para receber as instruções.' : companyLogin ? 'Use seu acesso autorizado para administrar sua empresa.' : 'Use seu acesso autorizado para entrar no sistema.'}</span></div>
        {companyLogin && branding?.name && <div className="flex items-center gap-3" aria-label={`Empresa ${branding.name}`}>
          {branding.logo && <img src={branding.logo} alt="" className="h-10 max-w-28 object-contain" />}
          <p className="text-sm font-semibold text-[#20262c]">{branding.name}</p>
        </div>}


        {recoveryExpired && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Este link de recuperação expirou ou é inválido. Solicite um novo link abaixo.</p>}

        {/* Card */}
        <div>
          <Tabs defaultValue="login">
            {/* Tab header */}
            {!showReset && !requested && host.kind !== 'master' && <div className="border-b border-border">
              <TabsList className="grid w-full grid-cols-2 h-auto p-0 bg-transparent rounded-none">
                <TabsTrigger
                  value="login"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none py-3 text-[13px] font-medium text-muted-foreground data-[state=active]:text-primary gap-2"
                >
                  <LogIn className="w-4 h-4" />Entrar
                </TabsTrigger>
                <TabsTrigger
                  value="signup"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none py-3 text-[13px] font-medium text-muted-foreground data-[state=active]:text-primary gap-2"
                >
                  <UserPlus className="w-4 h-4" />Cadastrar
                </TabsTrigger>
              </TabsList>
            </div>}

            {/* Login */}
            <TabsContent value="login" className="mt-0">
              {!showReset && <form onSubmit={handleLogin} className="master-form">
                <div className="space-y-1.5">
                  <Label htmlFor="login-email" className="text-sm font-medium text-foreground">Email</Label>
                  <div className="master-input-icon">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="seu@email.com"
                      value={loginEmail}
                      onChange={e => setLoginEmail(e.target.value)}
                      required
                      className="pl-10 h-11 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="login-password" className="text-sm font-medium text-foreground">Senha</Label>
                  <div className="master-input-icon">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="••••••"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      required
                      className="pl-10 h-11 text-sm"
                    />
                  </div>
                </div>
                {unavailable && <p role="alert" className="text-sm text-destructive">{notFound ? 'Empresa não encontrada ou indisponível. Confira o endereço completo do painel com o administrador.' : 'Não foi possível identificar a empresa. Confira a conexão e atualize a página.'}</p>}
                <Button type="submit" className="master-button master-button--primary master-login__submit w-full" disabled={loading || pending || unavailable}>
                  {loading ? 'Entrando...' : 'Entrar no painel'}
                </Button>
                <button
                  type="button"
                  onClick={() => setShowReset(true)}
                  className="master-login__hint w-full hover:underline"
                >
                  Esqueci minha senha
                </button>
              </form>}

              {/* Reset password modal */}
              {showReset && (
                <div>
                  <div className="master-form">
                    <Label htmlFor="reset-email">E-mail</Label>
                    <div className="master-input-icon">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                      <Input
                        id="reset-email"
                        type="email"
                        placeholder="Digite seu email"
                        value={resetEmail}
                        onChange={e => setResetEmail(e.target.value)}
                        className="pl-10 h-11 text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1 h-8 text-[12px]"
                        disabled={loading || !resetEmail}
                        onClick={async () => {
                          setLoading(true);
                          const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
                            redirectTo: recoveryRedirect(window.location.origin),
                          });
                          setLoading(false);
                          if (error) {
                            toast({ title: 'Erro', description: error.message, variant: 'destructive' });
                          } else {
                            toast({ title: 'Solicitação recebida', description: 'Se houver uma conta com este e-mail, verifique a caixa de entrada e o spam.' });
                            setShowReset(false);
                            setResetEmail('');
                          }
                        }}
                      >
                        {loading ? 'Enviando...' : 'Enviar'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-[12px]"
                        onClick={() => { setShowReset(false); setResetEmail(''); }}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>

            {/* Signup */}
            <TabsContent value="signup" className="mt-0">
              <form onSubmit={handleSignup} className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-nome" className="text-sm font-medium text-foreground">Nome Completo</Label>
                  <div className="master-input-icon">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="signup-nome"
                      placeholder="Seu nome"
                      value={signupNome}
                      onChange={e => setSignupNome(e.target.value)}
                      required
                      className="pl-10 h-11 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-email" className="text-sm font-medium text-foreground">Email</Label>
                  <div className="master-input-icon">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="seu@email.com"
                      value={signupEmail}
                      onChange={e => setSignupEmail(e.target.value)}
                      required
                      className="pl-10 h-11 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-password" className="text-sm font-medium text-foreground">Senha</Label>
                  <div className="master-input-icon">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="signup-password"
                      type="password"
                      placeholder="Mínimo 10 caracteres"
                      value={signupPassword}
                      onChange={e => setSignupPassword(e.target.value)}
                      required
                      minLength={10}
                      className="pl-10 h-11 text-sm"
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-11 text-sm font-semibold" disabled={loading}>
                  {loading ? 'Criando conta...' : 'Criar Conta'}
                </Button>
                <p className="text-[11px] text-center text-muted-foreground">
                  Você receberá um email de confirmação.
                </p>
              </form>
            </TabsContent>
          </Tabs>
        </div>

        {/* Footer */}
        <p className="master-login__caption">
          WF Ponto · Gestão de jornada
        </p>
      </div>
      </main>
    </div>
  );
}
