import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Clock, Lock } from 'lucide-react';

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
      navigate('/dashboard', { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[hsl(220,18%,14%)] relative overflow-hidden">
      <div className="absolute inset-0 opacity-5">
        <div className="absolute inset-0" style={{
          backgroundImage: 'radial-gradient(circle at 25% 25%, hsl(187 52% 55% / 0.15) 0%, transparent 50%), radial-gradient(circle at 75% 75%, hsl(187 52% 55% / 0.1) 0%, transparent 50%)',
        }} />
      </div>

      <div className="relative z-10 w-full max-w-[400px] px-4 space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-lg bg-primary flex items-center justify-center">
            <Clock className="w-9 h-9 text-primary-foreground" />
          </div>
          <div className="text-center">
            <h1 className="text-xl font-semibold text-white tracking-wide">Redefinir Senha</h1>
            <p className="text-[11px] text-white/40 uppercase tracking-[0.2em] mt-1">Digite sua nova senha</p>
          </div>
        </div>

        <div className="bg-white rounded shadow-2xl overflow-hidden">
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-password" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Nova Senha</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input
                  id="new-password"
                  type="password"
                  placeholder="Mínimo 10 caracteres"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={10}
                  className="pl-10 h-9 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password" className="text-[11px] font-bold uppercase text-muted-foreground tracking-wide">Confirmar Senha</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input
                  id="confirm-password"
                  type="password"
                  placeholder="Repita a nova senha"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  required
                  minLength={10}
                  className="pl-10 h-9 text-sm"
                />
              </div>
            </div>
            <Button type="submit" className="w-full h-9 text-[13px] font-medium" disabled={loading}>
              {loading ? 'Redefinindo...' : 'Redefinir Senha'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleBackToLogin}
              className="w-full h-8 text-[12px] font-normal text-muted-foreground"
            >
              Voltar para o login
            </Button>
          </form>
        </div>

        <p className="text-center text-[10px] text-white/30">v2.0 • Lovable Cloud</p>
      </div>
    </div>
  );
}
