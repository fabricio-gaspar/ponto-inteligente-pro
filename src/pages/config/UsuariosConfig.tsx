import React from 'react';
import { AppLayout } from '@/components/layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Shield, Lock, Users, Crown, Eye, Pencil, Info } from 'lucide-react';

const profiles = [
  {
    name: 'Administrador',
    icon: Crown,
    description: 'Acesso total ao sistema, incluindo configurações e exclusão de dados',
    permissions: ['Todos os módulos', 'Gerenciar usuários', 'Configurações', 'Excluir dados', 'Relatórios completos'],
    color: 'text-destructive',
  },
  {
    name: 'Gestor',
    icon: Pencil,
    description: 'Gerencia funcionários, horários e aprova justificativas',
    permissions: ['Cadastros', 'Movimentações', 'Cartão Ponto', 'Relatórios', 'Aprovar justificativas'],
    color: 'text-primary',
  },
  {
    name: 'Operador',
    icon: Eye,
    description: 'Apenas visualização de relatórios e marcações',
    permissions: ['Visualizar funcionários', 'Visualizar batidas', 'Relatórios (somente leitura)'],
    color: 'text-muted-foreground',
  },
];

export default function UsuariosConfig() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Shield className="w-6 h-6" /> Controle de Acesso
          </h1>
          <p className="text-muted-foreground">Perfis de usuário e permissões do sistema</p>
        </div>

        <Alert>
          <Info className="w-4 h-4" />
          <AlertTitle>Autenticação Necessária</AlertTitle>
          <AlertDescription>
            O controle de acesso requer a implementação de autenticação de usuários. 
            Abaixo estão os perfis planejados que serão ativados quando a autenticação for habilitada.
          </AlertDescription>
        </Alert>

        <div className="grid gap-6">
          {profiles.map(profile => (
            <Card key={profile.name}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <profile.icon className={`w-5 h-5 ${profile.color}`} />
                  {profile.name}
                </CardTitle>
                <CardDescription>{profile.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {profile.permissions.map(perm => (
                    <Badge key={perm} variant="secondary">{perm}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Lock className="w-5 h-5" /> Próximos Passos</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <p>Para ativar o controle de acesso completo, será necessário:</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>Habilitar autenticação (login/senha) no sistema</li>
              <li>Criar tabela de usuários vinculada aos perfis acima</li>
              <li>Implementar middleware de verificação de permissões</li>
              <li>Proteger rotas sensíveis conforme o perfil do usuário logado</li>
            </ol>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
