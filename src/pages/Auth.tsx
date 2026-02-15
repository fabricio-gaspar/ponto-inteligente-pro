import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Clock, LogIn, UserPlus, Mail, Lock, User } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function Auth() {
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupNome, setSignupNome] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    });
    setLoading(false);
    if (error) {
      toast({ title: 'Erro ao entrar', description: error.message, variant: 'destructive' });
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupPassword.length < 6) {
      toast({ title: 'Senha fraca', description: 'A senha deve ter pelo menos 6 caracteres.', variant: 'destructive' });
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

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[hsl(220,18%,14%)] relative overflow-hidden">
      {/* Subtle background pattern */}
      <div className="absolute inset-0 opacity-5">
        <div className="absolute inset-0" style={{
          backgroundImage: 'radial-gradient(circle at 25% 25%, hsl(187 52% 55% / 0.15) 0%, transparent 50%), radial-gradient(circle at 75% 75%, hsl(187 52% 55% / 0.1) 0%, transparent 50%)',
        }} />
      </div>

      <div className="relative z-10 w-full max-w-[400px] px-4 space-y-6">
        {/* Logo area */}
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-lg bg-primary flex items-center justify-center">
            <Clock className="w-9 h-9 text-primary-foreground" />
          </div>
          <div className="text-center">
            <h1 className="text-xl font-semibold text-white tracking-wide">PontoWeb Pro</h1>
            <p className="text-[11px] text-white/40 uppercase tracking-[0.2em] mt-1">REP-P Digital • Controle de Ponto</p>
          </div>
        </div>

        {/* Card */}
        <div className="bg-white rounded shadow-2xl overflow-hidden">
          <Tabs defaultValue="login">
            {/* Tab header */}
            <div className="border-b border-border">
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
            </div>

            {/* Login */}
            <TabsContent value="login" className="mt-0">
              <form onSubmit={handleLogin} className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="login-email" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="seu@email.com"
                      value={loginEmail}
                      onChange={e => setLoginEmail(e.target.value)}
                      required
                      className="pl-10 h-9 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="login-password" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Senha</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="••••••"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      required
                      className="pl-10 h-9 text-sm"
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-9 text-[13px] font-medium" disabled={loading}>
                  {loading ? 'Entrando...' : 'Entrar'}
                </Button>
              </form>
            </TabsContent>

            {/* Signup */}
            <TabsContent value="signup" className="mt-0">
              <form onSubmit={handleSignup} className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-nome" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Nome Completo</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="signup-nome"
                      placeholder="Seu nome"
                      value={signupNome}
                      onChange={e => setSignupNome(e.target.value)}
                      required
                      className="pl-10 h-9 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-email" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="seu@email.com"
                      value={signupEmail}
                      onChange={e => setSignupEmail(e.target.value)}
                      required
                      className="pl-10 h-9 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-password" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Senha</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                    <Input
                      id="signup-password"
                      type="password"
                      placeholder="Mínimo 6 caracteres"
                      value={signupPassword}
                      onChange={e => setSignupPassword(e.target.value)}
                      required
                      minLength={6}
                      className="pl-10 h-9 text-sm"
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-9 text-[13px] font-medium" disabled={loading}>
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
        <p className="text-center text-[10px] text-white/30">
          v2.0 • Lovable Cloud
        </p>
      </div>
    </div>
  );
}
