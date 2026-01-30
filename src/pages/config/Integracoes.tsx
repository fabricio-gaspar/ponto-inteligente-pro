import React from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plug, Database, Cloud, Sparkles, ExternalLink, Info } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const integracoes = [
  {
    id: 'supabase',
    nome: 'Lovable Cloud',
    descricao: 'Banco de dados PostgreSQL, autenticação e storage',
    status: 'pendente',
    icon: Database,
    docUrl: 'https://docs.lovable.dev/features/cloud',
  },
  {
    id: 'gemini',
    nome: 'Lovable AI (Gemini)',
    descricao: 'Biometria facial e auditoria inteligente',
    status: 'pendente',
    icon: Sparkles,
    docUrl: 'https://docs.lovable.dev/features/ai',
  },
  {
    id: 'folha',
    nome: 'Sistema de Folha',
    descricao: 'Exportação para sistemas de folha de pagamento',
    status: 'disponivel',
    icon: Cloud,
    docUrl: 'https://docs.lovable.dev',
  },
];

export default function Integracoes() {
  const { toast } = useToast();

  const handleConfigure = (integracao: typeof integracoes[0]) => {
    if (integracao.status === 'pendente') {
      toast({
        title: 'Integração não configurada',
        description: `Para habilitar ${integracao.nome}, você precisa ativar o Lovable Cloud no projeto. Solicite ao desenvolvedor para habilitar esta funcionalidade.`,
      });
    } else {
      toast({
        title: 'Configuração',
        description: `Abrindo configurações de ${integracao.nome}...`,
      });
    }
  };

  const handleOpenDocs = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Integrações</h1>
          <p className="text-muted-foreground">
            Conecte com sistemas externos e habilite funcionalidades avançadas
          </p>
        </div>

        <Card className="border-dashed bg-muted/30">
          <CardContent className="pt-4">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium mb-1">Sobre as Integrações</p>
                <p className="text-muted-foreground">
                  As integrações com Lovable Cloud e AI permitem funcionalidades avançadas como 
                  persistência de dados em nuvem, autenticação de usuários, validação biométrica 
                  e análises inteligentes. Para habilitar essas funcionalidades, o Lovable Cloud 
                  precisa ser ativado no projeto.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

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
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleConfigure(int)}
                  >
                    <Plug className="w-4 h-4 mr-2" />
                    {int.status === 'conectado' ? 'Gerenciar' : 'Configurar'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenDocs(int.docUrl)}
                  >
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
