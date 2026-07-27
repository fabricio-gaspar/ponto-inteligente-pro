import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Database, Cloud, Sparkles, ExternalLink, Info, CheckCircle, XCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';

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
  const [loadingGemini, setLoadingGemini] = useState(false);
  const [commercialState, setCommercialState] = useState(() => getCommercialPlanState());

  // Carregar estado do geminiEnabled da rep_config
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase.from('companies').select('rep_config').limit(1).maybeSingle();
      if (data?.rep_config) {
        const rc = data.rep_config as Record<string, unknown>;
        setCommercialState(getCommercialPlanState({ plan: rc?.plan as string | null, repConfig: rc }));
        if (typeof rc.geminiEnabled === 'boolean') {
          setEnabled(prev => ({ ...prev, gemini: rc.geminiEnabled }));
        }
      }
    };
    load();
  }, []);

  const handleToggle = async (id: string, checked: boolean) => {
    const integ = integracoesList.find(i => i.id === id);

    if (id === 'gemini' && !isFeatureEnabled(commercialState, 'gemini')) {
      toast({ title: 'Plano não habilita Gemini', description: getFeatureAccessMessage('gemini'), variant: 'destructive' });
      return;
    }

    // Toggle Gemini persiste na rep_config
    if (id === 'gemini') {
      setLoadingGemini(true);
      try {
        const { data: company } = await supabase.from('companies').select('id, rep_config').limit(1).maybeSingle();
        if (company) {
          const merged = { ...((company.rep_config as Record<string, unknown>) || {}), geminiEnabled: checked };
          await supabase.from('companies').update({ rep_config: merged as Record<string, unknown> }).eq('id', company.id);
        }
        setEnabled(prev => ({ ...prev, [id]: checked }));
        toast({
          title: checked ? `${integ?.nome} ativado` : `${integ?.nome} desativado`,
          description: checked
            ? 'Verificação facial por IA ativada. Os candidatos locais serão confirmados pelo Gemini.'
            : 'Modo local puro ativado. O reconhecimento usará apenas o algoritmo local (histograma, pHash, bordas).',
          variant: checked ? 'default' : 'destructive',
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Falha ao salvar.';
        toast({ title: 'Erro', description: message, variant: 'destructive' });
      } finally {
        setLoadingGemini(false);
      }
      return;
    }

    setEnabled(prev => ({ ...prev, [id]: checked }));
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
                          disabled={((int.id === 'gemini' && loadingGemini) || (int.id === 'gemini' && !isFeatureEnabled(commercialState, 'gemini')))}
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
