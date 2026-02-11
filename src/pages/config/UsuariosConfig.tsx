import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Shield, UserPlus, Crown, Pencil, Eye, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';

type AppRole = 'admin' | 'gestor' | 'operador';

interface UserRow {
  user_id: string;
  nome: string;
  email: string;
  role: AppRole;
  created_at: string;
}

const roleConfig: Record<AppRole, { label: string; icon: React.ElementType; color: string; desc: string }> = {
  admin: { label: 'Administrador', icon: Crown, color: 'text-destructive', desc: 'Acesso total' },
  gestor: { label: 'Gestor', icon: Pencil, color: 'text-primary', desc: 'Cadastros e movimentações' },
  operador: { label: 'Operador', icon: Eye, color: 'text-muted-foreground', desc: 'Somente leitura' },
};

export default function UsuariosConfig() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteNome, setInviteNome] = useState('');
  const [inviteRole, setInviteRole] = useState<AppRole>('operador');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviting, setInviting] = useState(false);
  const { toast } = useToast();
  const { user: currentUser } = useAuth();

  useEffect(() => { loadUsers(); }, []);

  const loadUsers = async () => {
    setLoading(true);
    const { data: profiles } = await supabase.from('profiles').select('*');
    const { data: roles } = await supabase.from('user_roles').select('*');

    if (profiles && roles) {
      const roleMap = new Map(roles.map((r: any) => [r.user_id, r.role]));
      const userRows: UserRow[] = profiles.map((p: any) => ({
        user_id: p.user_id,
        nome: p.nome || p.email,
        email: p.email,
        role: (roleMap.get(p.user_id) as AppRole) || 'operador',
        created_at: p.created_at,
      }));
      setUsers(userRows);
    }
    setLoading(false);
  };

  const handleChangeRole = async (userId: string, newRole: AppRole) => {
    const { error } = await supabase.from('user_roles').update({ role: newRole }).eq('user_id', userId);
    if (error) {
      toast({ title: 'Erro', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Perfil atualizado' });
      loadUsers();
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail || !invitePassword || invitePassword.length < 6) {
      toast({ title: 'Dados inválidos', description: 'Preencha email e senha (mín. 6 caracteres).', variant: 'destructive' });
      return;
    }
    setInviting(true);
    const { data, error } = await supabase.auth.signUp({
      email: inviteEmail,
      password: invitePassword,
      options: { data: { nome: inviteNome } },
    });
    if (error) {
      toast({ title: 'Erro ao criar usuário', description: error.message, variant: 'destructive' });
    } else if (data.user) {
      // Update role if not default
      if (inviteRole !== 'operador') {
        await supabase.from('user_roles').update({ role: inviteRole }).eq('user_id', data.user.id);
      }
      toast({ title: 'Usuário criado!', description: `${inviteEmail} foi adicionado como ${roleConfig[inviteRole].label}.` });
      setShowInvite(false);
      setInviteEmail(''); setInviteNome(''); setInvitePassword(''); setInviteRole('operador');
      loadUsers();
    }
    setInviting(false);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Shield className="w-6 h-6" /> Controle de Acesso
            </h1>
            <p className="text-muted-foreground">Gerencie usuários e permissões do sistema</p>
          </div>
          <Button onClick={() => setShowInvite(true)}>
            <UserPlus className="w-4 h-4 mr-2" />Novo Usuário
          </Button>
        </div>

        <Separator />

        {/* Role cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {(Object.entries(roleConfig) as [AppRole, typeof roleConfig.admin][]).map(([key, cfg]) => (
            <Card key={key} className="shadow-sm">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3 mb-2">
                  <cfg.icon className={`w-5 h-5 ${cfg.color}`} />
                  <h3 className="font-semibold">{cfg.label}</h3>
                </div>
                <p className="text-sm text-muted-foreground">{cfg.desc}</p>
                <Badge variant="secondary" className="mt-2">{users.filter(u => u.role === key).length} usuário(s)</Badge>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Users table */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Users className="w-5 h-5" />Usuários Cadastrados</CardTitle>
            <CardDescription>{users.length} usuário(s) no sistema</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center py-8 text-muted-foreground">Carregando...</p>
            ) : users.length === 0 ? (
              <div className="text-center py-12">
                <Users className="w-16 h-16 mx-auto mb-4 text-muted-foreground/20" />
                <p className="text-lg font-medium text-muted-foreground">Nenhum usuário cadastrado</p>
                <p className="text-sm text-muted-foreground">Clique em "Novo Usuário" para adicionar.</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Nome</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Perfil</TableHead>
                    <TableHead>Desde</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map(u => (
                    <TableRow key={u.user_id} className="hover:bg-muted/30">
                      <TableCell className="font-medium">{u.nome}</TableCell>
                      <TableCell className="text-muted-foreground">{u.email}</TableCell>
                      <TableCell>
                        <Select
                          value={u.role}
                          onValueChange={(v) => handleChangeRole(u.user_id, v as AppRole)}
                          disabled={u.user_id === currentUser?.id}
                        >
                          <SelectTrigger className="w-[160px] h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="admin">
                              <span className="flex items-center gap-2"><Crown className="w-3.5 h-3.5 text-destructive" />Administrador</span>
                            </SelectItem>
                            <SelectItem value="gestor">
                              <span className="flex items-center gap-2"><Pencil className="w-3.5 h-3.5 text-primary" />Gestor</span>
                            </SelectItem>
                            <SelectItem value="operador">
                              <span className="flex items-center gap-2"><Eye className="w-3.5 h-3.5 text-muted-foreground" />Operador</span>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(u.created_at).toLocaleDateString('pt-BR')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Invite Dialog */}
      <Dialog open={showInvite} onOpenChange={setShowInvite}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo Usuário</DialogTitle>
            <DialogDescription>Crie uma conta de acesso ao sistema</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Nome Completo</Label>
              <Input value={inviteNome} onChange={e => setInviteNome(e.target.value)} placeholder="Nome do usuário" />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="email@empresa.com" />
            </div>
            <div className="space-y-2">
              <Label>Senha Inicial</Label>
              <Input type="password" value={invitePassword} onChange={e => setInvitePassword(e.target.value)} placeholder="Mínimo 6 caracteres" minLength={6} />
            </div>
            <div className="space-y-2">
              <Label>Perfil de Acesso</Label>
              <Select value={inviteRole} onValueChange={v => setInviteRole(v as AppRole)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Administrador</SelectItem>
                  <SelectItem value="gestor">Gestor</SelectItem>
                  <SelectItem value="operador">Operador</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInvite(false)}>Cancelar</Button>
            <Button onClick={handleInvite} disabled={inviting}>
              {inviting ? 'Criando...' : 'Criar Usuário'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
