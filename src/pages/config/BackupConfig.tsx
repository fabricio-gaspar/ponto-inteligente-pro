import { useCallback, useEffect, useState } from 'react';
import {
  Building2, Clock, Database, Download, HardDrive, RefreshCw, ShieldCheck, Users,
} from 'lucide-react';
import { AppLayout } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { getSyncStatus } from '@/services/offlineStorage';
import { readAllPages } from '@/services/paginatedRead';
import { downloadBlob } from '@/services/downloadBlob';
import { requireCommercialFeature } from '@/services/commercialAccessService';

interface DbStats {
  employees: number | null;
  companies: number | null;
  punches: number | null;
  schedules: number | null;
}

export default function BackupConfig() {
  const [stats, setStats] = useState<DbStats>({
    employees: null,
    companies: null,
    punches: null,
    schedules: null,
  });
  const [syncPending, setSyncPending] = useState<number | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { activeOrganizationId } = useOrganization();
  const { toast } = useToast();

  const loadStats = useCallback(async () => {
    if (!activeOrganizationId) return;
    const results = await Promise.allSettled([
      supabase.from('employees').select('id', { count: 'exact', head: true })
        .eq('organization_id', activeOrganizationId),
      supabase.from('companies').select('id', { count: 'exact', head: true })
        .eq('organization_id', activeOrganizationId),
      supabase.from('punches').select('id', { count: 'exact', head: true })
        .eq('organization_id', activeOrganizationId),
      supabase.from('schedules').select('id', { count: 'exact', head: true })
        .eq('organization_id', activeOrganizationId),
    ]);
    const count = (result: typeof results[number]): number | null =>
      result.status === 'fulfilled' && !result.value.error ? result.value.count : null;
    setStats({ employees: count(results[0]), companies: count(results[1]), punches: count(results[2]), schedules: count(results[3]) });
    try {
      const status = await getSyncStatus();
      setSyncPending(status.pending);
      setLastSync(status.lastSync || null);
    } catch {
      setSyncPending(null);
      setLastSync(null);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleExport = async () => {
    if (!activeOrganizationId) return;
    setExporting(true);
    try {
      await requireCommercialFeature('exportacao');
      const [employees, companies, punches, schedules, holidays] = await Promise.all([
        readAllPages((from, to) => supabase.from('employees')
          .select('id, empresa_id, horario_id, matricula, nome, cpf, ativo, data_admissao, data_demissao, departamento, funcao, email, telefone, celular, created_at')
          .eq('organization_id', activeOrganizationId).order('id').range(from, to)),
        readAllPages((from, to) => supabase.from('companies').select('*').eq('organization_id', activeOrganizationId).order('id').range(from, to)),
        readAllPages((from, to) => supabase.from('punches')
          .select('id, employee_id, timestamp, type, hash, lat, lng, nsr, locked, device_id, created_at')
          .eq('organization_id', activeOrganizationId).order('id').range(from, to)),
        readAllPages((from, to) => supabase.from('schedules').select('*').eq('organization_id', activeOrganizationId).order('id').range(from, to)),
        readAllPages((from, to) => supabase.from('holidays').select('*').eq('organization_id', activeOrganizationId).order('id').range(from, to)),
      ]);

      const exportData = {
        format: 'ponto-inteligente-pro-tenant-export',
        version: 1,
        organizationId: activeOrganizationId,
        exportedAt: new Date().toISOString(),
        scope: 'partial-administrative-export-not-restorable-backup',
        data: {
          employees, companies, punches, schedules, holidays,
        },
      };
      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json',
      });
      downloadBlob(blob, `ponto_export_${new Date().toISOString().slice(0, 10)}.json`);
      toast({
        title: 'Exportação concluída',
        description: 'Guarde o arquivo em local protegido: ele contém dados pessoais.',
      });
    } catch (cause) {
      toast({
        title: 'Falha na exportação',
        description: cause instanceof Error ? cause.message : 'Não foi possível exportar os dados.',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  const statItems = [
    { label: 'Funcionários', value: stats.employees, icon: Users },
    { label: 'Estabelecimentos', value: stats.companies, icon: Building2 },
    { label: 'Marcações', value: stats.punches, icon: Clock },
    { label: 'Horários', value: stats.schedules, icon: HardDrive },
  ];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Database className="h-6 w-6" /> Dados e continuidade
          </h1>
          <p className="text-muted-foreground">
            Estatísticas e exportação da organização ativa
          </p>
        </div>

        <Separator />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statItems.map((item) => (
            <Card key={item.label}>
              <CardContent className="flex items-center justify-between pt-6">
                <div>
                  <p className="text-sm text-muted-foreground">{item.label}</p>
                  <p className={item.value === null ? "text-base font-semibold" : "text-3xl font-bold"}>{item.value === null ? 'Indisponível' : item.value.toLocaleString('pt-BR')}</p>
                </div>
                <item.icon className="h-8 w-8 text-muted-foreground/40" />
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5" /> Sincronização offline
            </CardTitle>
            <CardDescription>Fila local do navegador usado neste dispositivo</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Marcações pendentes:</span>
              <Badge variant={syncPending !== null && syncPending > 0 ? 'destructive' : 'secondary'}>
                {syncPending === null ? 'indisponível' : syncPending}
              </Badge>
            </div>
            <p className="text-sm">
              Última sincronização:{' '}
              {syncPending === null ? 'indisponível' : lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'não registrada'}
            </p>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Download className="h-5 w-5" /> Exportação administrativa
              </CardTitle>
              <CardDescription>
                Exporta somente dados da organização ativa, sem fotos biométricas ou senhas
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button className="w-full" size="lg" disabled={exporting} onClick={handleExport}>
                <Download className="mr-2 h-4 w-4" />
                {exporting ? 'Exportando…' : 'Exportar JSON'}
              </Button>
              <p className="text-xs text-muted-foreground">
                O arquivo contém dados pessoais e deve ser armazenado com controle de acesso.
                É uma exportação parcial de cinco cadastros, não um backup restaurável.
                Não inclui documentos, auditoria, consentimentos ou fechamentos.
              </p>
            </CardContent>
          </Card>

          <Card className="border-primary/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" /> Restauração protegida
              </CardTitle>
              <CardDescription>
                Restaurações não são executadas diretamente pelo navegador
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Para evitar sobrescrita entre clientes e quebra da trilha de auditoria, a
                restauração deve ser feita a partir de um backup gerenciado e validado da infraestrutura
                em uso, em ambiente controlado e com validação prévia.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
