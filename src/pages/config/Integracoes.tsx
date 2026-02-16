import React, { useState } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Plug, Database, Cloud, Sparkles, ExternalLink, Info, CheckCircle, XCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Integracao {
  id: string;
  nome: string;
  descricao: string;
  icon: React.ComponentType<{ className?: string }>;
  docUrl: string;
  canToggle: boolean;
}

const integracoesList: Integracao[] = [
  {
    id: 'supabase',
    nome: 'Lovable Cloud',
    descricao: 'Banco de dados PostgreSQL, autenticação e storage',
    icon: Database,
    docUrl: 'https://docs.lovable.dev/features/cloud',
    canToggle: true,
  },
  {
    id: 'gemini',
    nome: 'Lovable AI (Gemini)',
    descricao: 'Biometria facial e auditoria inteligente',
    icon: Sparkles,
    docUrl: 'https://docs.lovable.dev/features/ai',
    canToggle: true,
  },
  {
    id: 'folha',
    nome: 'Sistema de Folha',
    descricao: 'Exportação para sistemas de folha de pagamento',
    icon: Cloud,
    docUrl: 'https://docs.lovable.dev',
    canToggle: false,
  },
];

export default function Integracoes() {
  const { toast } = useToast();
  const [enabled, setEnabled] = useState<Record<string, boolean>>({
    supabase: true,
    gemini: true,
    folha: false,
  });

  const handleToggle = (id: string, checked: boolean) => {
    setEnabled(prev => ({ ...prev, [id]: checked }));
    const integ = integracoesList.find(i => i.id === id);
    toast({
      title: checked ? `${integ?.nome} ativado` : `${integ?.nome} desativado`,
      description: checked
        ? `A integração ${integ?.nome} foi ativada com sucesso.`
        : `A integração ${integ?.nome} foi desativada. Funcionalidades dependentes podem ser afetadas.`,
      variant: checked ? 'default' : 'destructive',
    });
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
                  Use os botões para ativar ou desativar cada integração conforme necessário.
                  Desativar uma integração pode afetar funcionalidades que dependem dela.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4">
          {integracoesList.map((int) => {
            const isOn = enabled[int.id] ?? false;
            return (
              <Card key={int.id} className={!isOn && int.canToggle ? 'opacity-60' : ''}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${isOn ? 'bg-primary/10' : 'bg-muted'}`}>
                        <int.icon className={`w-5 h-5 ${isOn ? 'text-primary' : 'text-muted-foreground'}`} />
                      </div>
                      <div>
                        <CardTitle className="text-lg">{int.nome}</CardTitle>
                        <CardDescription>{int.descricao}</CardDescription>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge
                        variant={isOn ? 'default' : 'secondary'}
                        className={isOn ? 'bg-emerald-600 hover:bg-emerald-600' : 'bg-destructive/15 text-destructive hover:bg-destructive/15'}
                      >
                        {isOn ? (
                          <span className="flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" />
                            Ativo
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <XCircle className="w-3 h-3" />
                            Inativo
                          </span>
                        )}
                      </Badge>
                      {int.canToggle && (
                        <Switch
                          checked={isOn}
                          onCheckedChange={(checked) => handleToggle(int.id, checked)}
                        />
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2">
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
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}
