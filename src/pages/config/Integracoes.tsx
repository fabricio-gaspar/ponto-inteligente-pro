import React from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plug, Database, Cloud, Sparkles, ExternalLink } from 'lucide-react';

const integracoes = [
  {
    id: 'supabase',
    nome: 'Supabase (Lovable Cloud)',
    descricao: 'Banco de dados PostgreSQL, autenticação e storage',
    status: 'pendente',
    icon: Database,
  },
  {
    id: 'gemini',
    nome: 'Lovable AI (Gemini)',
    descricao: 'Biometria facial e auditoria inteligente',
    status: 'pendente',
    icon: Sparkles,
  },
  {
    id: 'folha',
    nome: 'Sistema de Folha',
    descricao: 'Exportação para sistemas de folha de pagamento',
    status: 'disponivel',
    icon: Cloud,
  },
];

export default function Integracoes() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Integrações</h1>
          <p className="text-muted-foreground">
            Conecte com sistemas externos e habilite funcionalidades avançadas
          </p>
        </div>

        <div className="grid gap-4">
          {integracoes.map((int) => (
            <Card key={int.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10">
                      <int.icon className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{int.nome}</CardTitle>
                      <CardDescription>{int.descricao}</CardDescription>
                    </div>
                  </div>
                  <Badge
                    variant={int.status === 'conectado' ? 'default' : 'secondary'}
                  >
                    {int.status === 'conectado'
                      ? 'Conectado'
                      : int.status === 'pendente'
                      ? 'Não configurado'
                      : 'Disponível'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm">
                    <Plug className="w-4 h-4 mr-2" />
                    {int.status === 'conectado' ? 'Gerenciar' : 'Configurar'}
                  </Button>
                  <Button variant="ghost" size="sm">
                    <ExternalLink className="w-4 h-4 mr-2" />
                    Documentação
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}
