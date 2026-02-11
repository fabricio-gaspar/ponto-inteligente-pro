import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Database, Download, Upload, RefreshCw, HardDrive, Users, Clock, Building2, FileUp, AlertTriangle } from 'lucide-react';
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
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  useEffect(() => { loadStats(); }, []);

  const loadStats = async () => {
    const [emp, comp, pnch, sched] = await Promise.all([
      supabase.from('employees').select('id', { count: 'exact', head: true }),
      supabase.from('companies').select('id', { count: 'exact', head: true }),
      supabase.from('punches').select('id', { count: 'exact', head: true }),
      supabase.from('schedules').select('id', { count: 'exact', head: true }),
    ]);
    setStats({ employees: emp.count || 0, companies: comp.count || 0, punches: pnch.count || 0, schedules: sched.count || 0 });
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
        data: { employees: employees.data || [], companies: companies.data || [], punches: punches.data || [], schedules: schedules.data || [], holidays: holidays.data || [] },
      };
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `pontowebpro_backup_${new Date().toISOString().split('T')[0]}.json`; a.click(); URL.revokeObjectURL(url);
      toast({ title: 'Backup exportado', description: 'O arquivo JSON foi gerado com sucesso.' });
    } catch (err: any) {
      toast({ title: 'Erro na exportação', description: err.message, variant: 'destructive' });
    } finally { setExporting(false); }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith('.json')) {
      toast({ title: 'Arquivo inválido', description: 'Selecione um arquivo .json', variant: 'destructive' });
      return;
    }
    setImportFile(file);
    setShowConfirm(true);
  };

  const handleImport = async () => {
    if (!importFile) return;
    setShowConfirm(false);
    setImporting(true);
    setImportProgress(0);

    try {
      const text = await importFile.text();
      const data = JSON.parse(text);

      if (!data.system || !data.data) {
        throw new Error('Arquivo de backup inválido. Verifique se é um backup gerado pelo PontoWeb Pro.');
      }

      const tables = ['companies', 'schedules', 'employees', 'holidays', 'punches'] as const;
      const totalTables = tables.length;
      let imported = { companies: 0, schedules: 0, employees: 0, holidays: 0, punches: 0 };

      for (let i = 0; i < tables.length; i++) {
        const table = tables[i];
        const rows = data.data[table];
        if (rows && rows.length > 0) {
          // Remove foto_base64 and logotipo_base64 to keep size manageable
          const cleanRows = rows.map((row: any) => {
            const { foto_base64, logotipo_base64, ...rest } = row;
            return rest;
          });
          const { error } = await supabase.from(table).upsert(cleanRows, { onConflict: 'id' });
          if (error) console.error(`Error importing ${table}:`, error);
          else imported[table] = cleanRows.length;
        }
        setImportProgress(((i + 1) / totalTables) * 100);
      }

      toast({
        title: 'Backup restaurado!',
        description: `Importados: ${imported.companies} empresas, ${imported.employees} funcionários, ${imported.schedules} horários, ${imported.holidays} feriados, ${imported.punches} batidas.`,
      });
      loadStats();
    } catch (err: any) {
      toast({ title: 'Erro na importação', description: err.message, variant: 'destructive' });
    } finally {
      setImporting(false);
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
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
          <p className="text-muted-foreground">Estatísticas, exportação e restauração de dados</p>
        </div>

        <Separator />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statItems.map(item => (
            <Card key={item.label} className="shadow-sm hover:shadow-md transition-shadow">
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

        <Card className="shadow-sm">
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

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Download className="w-5 h-5" />Exportar Dados</CardTitle>
              <CardDescription>Gere um backup completo em JSON</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button onClick={handleExport} disabled={exporting} size="lg" className="w-full">
                <Download className="w-4 h-4 mr-2" />
                {exporting ? 'Exportando...' : 'Exportar Backup JSON'}
              </Button>
              <p className="text-xs text-muted-foreground">
                Inclui funcionários, empresas, batidas, horários e feriados.
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-sm border-primary/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Upload className="w-5 h-5 text-primary" />Importar Backup</CardTitle>
              <CardDescription>Restaure dados a partir de um arquivo JSON</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleFileSelect} />
              <Button onClick={() => fileInputRef.current?.click()} disabled={importing} size="lg" variant="outline" className="w-full border-primary/30 hover:bg-primary/5">
                <FileUp className="w-4 h-4 mr-2" />
                {importing ? 'Importando...' : 'Selecionar Arquivo JSON'}
              </Button>
              {importing && (
                <div className="space-y-2">
                  <Progress value={importProgress} className="h-2" />
                  <p className="text-xs text-muted-foreground text-center">{Math.round(importProgress)}% concluído</p>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                O arquivo deve ser um backup gerado pelo PontoWeb Pro. Dados existentes com mesmo ID serão atualizados.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <AlertDialog open={showConfirm} onOpenChange={setShowConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning" /> Confirmar Importação
            </AlertDialogTitle>
            <AlertDialogDescription>
              Arquivo: <strong>{importFile?.name}</strong><br />
              Dados existentes com o mesmo ID serão sobrescritos. Esta ação não pode ser desfeita. Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleImport}>Importar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
