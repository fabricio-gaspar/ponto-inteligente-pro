import React from 'react';
import { PeriodExports } from '@/components/config/PeriodExports';
import { AppLayout } from '@/components/layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Database, Cloud, ScanFace, Info, CheckCircle, Clock3 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useOrganizationCompanies } from '@/hooks/useOrganizationCompanies';

interface IntegrationCard {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'configuration' | 'planned';
  statusLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  details: string;
}

const integrations: IntegrationCard[] = [
  {
    id: 'supabase',
    name: 'Supabase',
    description: 'PostgreSQL, autenticação, RLS, Storage e Edge Functions',
    status: 'active',
    statusLabel: 'Infraestrutura utilizada',
    icon: Database,
    details: 'A aplicação usa o Supabase como infraestrutura principal. A implantação de migrations e funções é controlada pelo pipeline de entrega.',
  },
  {
    id: 'aws-liveness',
    name: 'AWS Face Liveness',
    description: 'Vivacidade e comparação facial 1:1 com decisão no servidor',
    status: 'configuration',
    statusLabel: 'Verificação necessária',
    icon: ScanFace,
    details: 'A integração está implementada, mas somente fica operacional quando as credenciais, a região e a função IAM são configuradas no ambiente Supabase.',
  },
  {
    id: 'payroll',
    name: 'Folha de pagamento',
    description: 'Arquivos e APIs específicas por fornecedor de folha',
    status: 'planned',
    statusLabel: 'Requer homologação',
    icon: Cloud,
    details: 'O lote JSON da competência fechada é usado com a ferramenta de apontamentos para preencher a planilha original do Phoenix. A importação deve ser homologada e conferida pelo escritório.',
  },
];

const statusStyle: Record<IntegrationCard['status'], string> = {
  active: 'bg-emerald-600 hover:bg-emerald-600',
  configuration: 'bg-amber-500 hover:bg-amber-500 text-black',
  planned: 'bg-muted text-muted-foreground hover:bg-muted',
};

export default function Integracoes() {
  const {
    companies,
    activeCompanyId,
    selectCompany,
    loading,
  } = useOrganizationCompanies();

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Integrações</h1>
          <p className="text-muted-foreground">
            Informações sobre integrações e arquivos do estabelecimento
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            <Label>Estabelecimento</Label>
            <Select
              value={activeCompanyId}
              onValueChange={selectCompany}
              disabled={loading || companies.length === 0}
            >
              <SelectTrigger className="mt-2 max-w-md">
                <SelectValue placeholder="Selecione o estabelecimento" />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        <Card className="border-dashed bg-muted/30">
          <CardContent className="pt-4">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
              <p className="text-sm text-muted-foreground">
                Esta tela informa as integrações disponíveis, mas não verifica a conexão em tempo real.
                Confirme a configuração e faça testes antes de utilizá-las.
              </p>
            </div>
          </CardContent>
        </Card>

        {activeCompanyId && <PeriodExports key={activeCompanyId} companyId={activeCompanyId} />}
        <div className="grid gap-4">
          {integrations.map((integration) => (
            <Card key={integration.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="rounded-lg bg-primary/10 p-2">
                      <integration.icon className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{integration.name}</CardTitle>
                      <CardDescription>{integration.description}</CardDescription>
                    </div>
                  </div>
                  <Badge className={statusStyle[integration.status]}>
                    {integration.status === 'active'
                      ? <CheckCircle className="mr-1 h-3 w-3" />
                      : <Clock3 className="mr-1 h-3 w-3" />}
                    {integration.statusLabel}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{integration.details}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}
