import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Database, Download, RefreshCw, HardDrive, Users, Clock, Building2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { getSyncStatus } from '@/services/offlineStorage';

interface DbStats {
  employees: number;
  companies: number;
  punches: number;
  schedules: number;
}

export default function BackupConfig() {
  const [stats, setStats] = useState<DbStats>({ employees: 0, companies: 0, punches: 0, schedules: 0 });
  const [syncPending, setSyncPending] = useState(0);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    const [emp, comp, pnch, sched] = await Promise.all([
      supabase.from('employees').select('id', { count: 'exact', head: true }),
      supabase.from('companies').select('id', { count: 'exact', head: true }),
      supabase.from('punches').select('id', { count: 'exact', head: true }),
      supabase.from('schedules').select('id', { count: 'exact', head: true }),
    ]);
    setStats({
      employees: emp.count || 0,
      companies: comp.count || 0,
      punches: pnch.count || 0,
      schedules: sched.count || 0,
    });

    try {
      const status = await getSyncStatus();
      setSyncPending(status.pending);
      setLastSync(status.lastSync || null);
    } catch {}
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const [employees, companies, punches, schedules, holidays] = await Promise.all([
        supabase.from('employees').select('*'),
        supabase.from('companies').select('*'),
        supabase.from('punches').select('id, employee_id, timestamp, type, hash, lat, lng, synced, nsr, locked, device_id, created_at'),
        supabase.from('schedules').select('*'),
        supabase.from('holidays').select('*'),
      ]);

      const exportData = {
        exportedAt: new Date().toISOString(),
        system: 'PontoWeb Pro',
        data: {
          employees: employees.data || [],
          companies: companies.data || [],
          punches: punches.data || [],
          schedules: schedules.data || [],
          holidays: holidays.data || [],
        },
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pontowebpro_backup_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);

      toast({ title: 'Backup exportado', description: 'O arquivo JSON foi gerado com sucesso.' });
    } catch (err: any) {
      toast({ title: 'Erro na exportação', description: err.message, variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };

  const statItems = [
    { label: 'Funcionários', value: stats.employees, icon: Users },
    { label: 'Empresas', value: stats.companies, icon: Building2 },
    { label: 'Batidas', value: stats.punches, icon: Clock },
    { label: 'Horários', value: stats.schedules, icon: HardDrive },
  ];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Database className="w-6 h-6" /> Backup e Dados
          </h1>
          <p className="text-muted-foreground">Estatísticas do banco de dados e exportação</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statItems.map(item => (
            <Card key={item.label}>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{item.label}</p>
                    <p className="text-3xl font-bold">{item.value.toLocaleString('pt-BR')}</p>
                  </div>
                  <item.icon className="w-8 h-8 text-muted-foreground/40" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><RefreshCw className="w-5 h-5" />Sincronização Offline</CardTitle>
            <CardDescription>Status de sincronização entre dispositivos e servidor</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Batidas pendentes:</span>
              <Badge variant={syncPending > 0 ? 'destructive' : 'secondary'}>{syncPending}</Badge>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Última sincronização:</span>
              <span className="text-sm">{lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'Nunca'}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Download className="w-5 h-5" />Exportar Dados</CardTitle>
            <CardDescription>Gere um backup completo em JSON de todos os dados do sistema</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleExport} disabled={exporting} size="lg">
              <Download className="w-4 h-4 mr-2" />
              {exporting ? 'Exportando...' : 'Exportar Backup JSON'}
            </Button>
            <p className="text-sm text-muted-foreground mt-2">
              Inclui funcionários, empresas, batidas, horários e feriados. As fotos (base64) não são incluídas para reduzir o tamanho do arquivo.
            </p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
