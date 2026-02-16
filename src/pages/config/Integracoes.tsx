import React from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plug, Database, Cloud, Sparkles, ExternalLink, Info, CheckCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const integracoes = [
  {
    id: 'supabase',
    nome: 'Lovable Cloud',
    descricao: 'Banco de dados PostgreSQL, autenticação e storage',
    status: 'conectado',
    icon: Database,
    docUrl: 'https://docs.lovable.dev/features/cloud',
  },
  {
    id: 'gemini',
    nome: 'Lovable AI (Gemini)',
    descricao: 'Biometria facial e auditoria inteligente',
    status: 'conectado',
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
    if (integracao.status === 'conectado') {
      toast({
        title: `${integracao.nome} ativo`,
        description: `A integração ${integracao.nome} está funcionando corretamente.`,
      });
    } else {
      toast({
        title: 'Disponível',
        description: `${integracao.nome} está disponível para configuração. Acesse Relatórios > Resumo para exportar dados.`,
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
                  As integrações com Lovable Cloud e AI estão ativas neste projeto, proporcionando 
                  persistência de dados em nuvem, autenticação de usuários, validação biométrica 
                  e análises inteligentes.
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
                    className={int.status === 'conectado' ? 'bg-emerald-600 hover:bg-emerald-600' : ''}
                  >
                    {int.status === 'conectado' ? (
                      <span className="flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Conectado
                      </span>
                    ) : 'Disponível'}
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
                    {int.status === 'conectado' ? 'Ver Status' : 'Configurar'}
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
