import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Shield, UserPlus, Users, UserX, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization, type OrganizationRole } from '@/contexts/OrganizationContext';

type MembershipRole = Exclude<OrganizationRole, 'platform_admin'>;

interface UserRow {
  user_id: string;
  nome: string;
  email: string;
  role: MembershipRole;
  ativo: boolean;
  created_at: string;
}

const roleLabels: Record<MembershipRole, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  manager: 'Gestor',
  operator: 'Operador',
  auditor: 'Auditor',
};

export default function UsuariosConfig() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [usersOrganization, setUsersOrganization] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<MembershipRole>('operator');
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const loadSequence = useRef(0);
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const { activeOrganization, activeOrganizationId, activeRole } = useOrganization();

  const invoke = useCallback(async <T,>(
    action: string,
    values: Record<string, unknown> = {},
  ): Promise<T> => {
    if (!activeOrganizationId) throw new Error('Selecione uma organização.');
    const { data, error } = await supabase.functions.invoke<T>('access-admin', {
      body: { action, organizationId: activeOrganizationId, ...values },
    });
    if (error) {
      let message = error.message;
      try {
        const response = (error as { context?: Response }).context;
        const details = await response?.clone().json() as { error?: unknown } | undefined;
        if (typeof details?.error === 'string' && details.error.trim()) message = details.error;
      } catch {
        // Preserve the generic message when no structured response is available.
      }
      throw new Error(message);
    }
    return data as T;
  }, [activeOrganizationId]);

  const loadUsers = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setUsers([]);
    setUsersOrganization(activeOrganizationId);
    if (!activeOrganizationId) { setLoading(false); return; }
    setLoading(true);
    try {
      const members = await invoke<UserRow[]>('list');
      if (sequence === loadSequence.current) setUsers(members);
    } catch (cause) {
      if (sequence === loadSequence.current) toast({
        title: 'Falha ao carregar acessos',
        description: cause instanceof Error ? cause.message : 'Erro inesperado.',
        variant: 'destructive',
      });
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [activeOrganizationId, invoke, toast]);

  useEffect(() => {
    void loadUsers();
    return () => { loadSequence.current += 1; };
  }, [loadUsers]);

  const handleChangeRole = async (userId: string, role: MembershipRole) => {
    setSaving(true);
    try {
      await invoke('change-role', { userId, role });
      toast({ title: 'Perfil atualizado' });
      await loadUsers();
    } catch (cause) {
      toast({
        title: 'Perfil não alterado',
        description: cause instanceof Error ? cause.message : 'Erro inesperado.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim().includes('@')) {
      toast({ title: 'Informe um e-mail válido', variant: 'destructive' });
      return;
    }
    if (!inviteConfirmed) { toast({ title: 'Confirme o convite antes de enviar', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const result = await invoke<{ invitationSent: boolean }>('invite', {
        email: inviteEmail,
        name: inviteName,
        role: inviteRole,
        confirmed: inviteConfirmed,
      });
      toast({
        title: result.invitationSent ? 'Convite enviado' : 'Usuário vinculado',
        description: `${inviteEmail} foi adicionado à organização ativa.`,
      });
      setShowInvite(false);
      setInviteConfirmed(false);
      setInviteEmail('');
      setInviteName('');
      setInviteRole('operator');
      await loadUsers();
    } catch (cause) {
      toast({
        title: 'Convite não concluído',
        description: cause instanceof Error ? cause.message : 'Erro inesperado.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (member: UserRow) => {
    if (!window.confirm(`Desativar o acesso de ${member.nome}?`)) return;
    setSaving(true);
    try {
      await invoke('deactivate', { userId: member.user_id });
      toast({ title: 'Acesso desativado' });
      await loadUsers();
    } catch (cause) {
      toast({
        title: 'Acesso não alterado',
        description: cause instanceof Error ? cause.message : 'Erro inesperado.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const mayGrantOwner = ['owner', 'platform_admin'].includes(activeRole || '');

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <Shield className="h-6 w-6" /> Controle de Acesso
            </h1>
            <p className="text-muted-foreground">
              Usuários vinculados a {activeOrganization?.nome || 'organização ativa'}
            </p>
          </div>
          <Button onClick={() => setShowInvite(true)}>
            <UserPlus className="mr-2 h-4 w-4" /> Convidar usuário
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" /> Membros
            </CardTitle>
            <CardDescription>
              Os perfis são exclusivos desta organização e não concedem acesso a outros clientes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || usersOrganization !== activeOrganizationId ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Perfil</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-16">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((member) => (
                    <TableRow key={member.user_id}>
                      <TableCell className="font-medium">{member.nome}</TableCell>
                      <TableCell>{member.email}</TableCell>
                      <TableCell>
                        <Select
                          value={member.role}
                          onValueChange={(value) =>
                            void handleChangeRole(member.user_id, value as MembershipRole)}
                          disabled={
                            saving || !member.ativo
                            || member.user_id === currentUser?.id
                            || (member.role === 'owner' && !mayGrantOwner)
                          }
                        >
                          <SelectTrigger className="w-44">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(roleLabels).map(([role, label]) => (
                              <SelectItem
                                key={role}
                                value={role}
                                disabled={role === 'owner' && !mayGrantOwner}
                              >
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Badge variant={member.ativo ? 'default' : 'secondary'}>
                          {member.ativo ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {member.ativo && member.user_id !== currentUser?.id && (
                          <div>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={saving || (member.role === 'owner' && !mayGrantOwner)}
                              onClick={() => void handleDeactivate(member)}
                              aria-label={`Desativar acesso de ${member.nome}`}
                              aria-describedby={member.role === 'owner' && !mayGrantOwner ? `owner-restriction-${member.user_id}` : undefined}
                              title={member.role === 'owner' && !mayGrantOwner
                                ? 'Somente um proprietário ou administrador da plataforma pode desativar um proprietário.'
                                : 'Desativar acesso'}
                            >
                              <UserX className="h-4 w-4 text-destructive" />
                            </Button>
                            {member.role === 'owner' && !mayGrantOwner && (
                              <span id={`owner-restriction-${member.user_id}`} className="block text-xs text-muted-foreground">
                                Somente um proprietário ou administrador da plataforma pode desativar um proprietário.
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={showInvite} onOpenChange={setShowInvite}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Convidar usuário</DialogTitle>
            <DialogDescription>
              O usuário receberá um convite seguro; nenhuma senha é criada ou compartilhada pelo administrador.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="invite-name">Nome</Label>
              <Input id="invite-name" value={inviteName} onChange={(event) => setInviteName(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-email">E-mail</Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(event) => { setInviteEmail(event.target.value); setInviteConfirmed(false); }}
                placeholder="usuario@empresa.com"
              />
            </div>
            <div className="space-y-2">
              <Label>Perfil na organização</Label>
              <Select value={inviteRole} onValueChange={(value) => { setInviteRole(value as MembershipRole); setInviteConfirmed(false); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(roleLabels).map(([role, label]) => (
                    <SelectItem
                      key={role}
                      value={role}
                      disabled={role === 'owner' && !mayGrantOwner}
                    >
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={inviteConfirmed} onChange={e => setInviteConfirmed(e.target.checked)} />Confirmo convidar {inviteEmail || 'este e-mail'} para {activeOrganization?.nome} como {roleLabels[inviteRole]}.</label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInvite(false)}>Cancelar</Button>
            <Button onClick={() => void handleInvite()} disabled={saving || !inviteConfirmed}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Enviar convite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
