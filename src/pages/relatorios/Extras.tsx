import { downloadBlob } from '@/services/downloadBlob';
import { toast as exportToast } from 'sonner';
const reportExportError = (cause: unknown) => exportToast.error(cause instanceof Error ? cause.message : 'Exportação não realizada.');
import { requireCommercialFeature } from '@/services/commercialAccessService';
import React, { useState, useMemo, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Clock, Download, User, Calendar, TrendingUp, AlertCircle } from 'lucide-react';
import { getEmployees } from '@/services/databaseService';
import { csvRow } from '@/services/exportService';
import { generateTimecard, getExtrasBreakdown, getTotalsByDayType } from '@/services/timecardService';
import { toMins, toHHMM } from '@/services/calculationEngine';
import { Employee } from '@/types';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export default function Extras() {
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedEmployee, setSelectedEmployee] = useState<string>('todos');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [extrasData, setExtrasData] = useState<any[]>([]);
  const [employeeState, setEmployeeState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reportState, setReportState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reportError, setReportError] = useState('');
  const [loadedScope, setLoadedScope] = useState('');
  const { toast } = useToast();
  
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const calendarYear = new Date().getFullYear();
  const years = Array.from({ length: Math.max(1, calendarYear + 2 - 2023) }, (_, index) => calendarYear + 1 - index);
  const reportScope = `${selectedYear}-${selectedMonth}-${selectedEmployee}`;
  const reportReady = employeeState === 'ready' && reportState === 'ready' && loadedScope === reportScope;

  useEffect(() => {
    let active = true;
    void getEmployees().then((result) => {
      if (!active) return;
      setEmployees(result);
      setEmployeeState('ready');
    }).catch(() => {
      if (!active) return;
      setEmployeeState('error');
      setReportError('Não foi possível carregar os funcionários. Tente novamente.');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (employeeState !== 'ready') return () => { active = false; };
    const loadExtras = async () => {
      setReportState('loading');
      setReportError('');
      setExtrasData([]);
      const targetEmployees = selectedEmployee === 'todos' ? employees.filter(e => e.ativo) : employees.filter(e => e.id === selectedEmployee);
      try {
        const results = [];
        for (const emp of targetEmployees) {
          const timecard = await generateTimecard(emp.id, selectedYear, selectedMonth);
          if (!timecard) throw new Error('Cartão de ponto indisponível.');
          results.push({ id: emp.id, nome: emp.nome, matricula: emp.matricula, breakdown: getExtrasBreakdown(timecard), byDayType: getTotalsByDayType(timecard) });
          if (!active) return;
        }
        if (!active) return;
        setExtrasData(results);
        setLoadedScope(reportScope);
        setReportState('ready');
      } catch {
        if (!active) return;
        setReportError('Não foi possível calcular as horas extras deste período. Tente novamente.');
        setReportState('error');
      }
    };
    void loadExtras();
    return () => { active = false; };
  }, [employeeState, employees, selectedMonth, selectedYear, selectedEmployee, reportScope]);

  const totals = useMemo(() => {
    let ex50 = 0, ex70 = 0, ex100 = 0;
    extrasData.forEach(e => { ex50 += e.breakdown.minutos.ex50; ex70 += e.breakdown.minutos.ex70; ex100 += e.breakdown.minutos.ex100; });
    return { ex50: toHHMM(ex50), ex70: toHHMM(ex70), ex100: toHHMM(ex100), total: toHHMM(ex50 + ex70 + ex100) };
  }, [extrasData]);

  const byDayTypeSummary = useMemo(() => {
    const summary: Record<string, { extras: number }> = { UTIL: { extras: 0 }, SABADO: { extras: 0 }, DOMINGO: { extras: 0 }, FERIADO: { extras: 0 }, FOLGA: { extras: 0 } };
    extrasData.forEach(e => { Object.entries(e.byDayType).forEach(([tipo, values]: any) => { if (summary[tipo] && values) summary[tipo].extras += toMins(values.extras); }); });
    return Object.entries(summary).map(([tipo, data]) => ({
      tipo, extras: toHHMM(data.extras),
      label: { UTIL: 'Dias Úteis', SABADO: 'Sábados', DOMINGO: 'Domingos', FERIADO: 'Feriados', FOLGA: 'Folgas' }[tipo],
    }));
  }, [extrasData]);

  const handleExport = async () => {
    if (!reportReady || extrasData.length === 0) return;
    try {
      await requireCommercialFeature('exportacao');
    const rows = [
      csvRow(['Funcionário', 'Matrícula', 'Ex.50%', 'Ex.70%', 'Ex.100%', 'Total'], ';'),
      ...extrasData.map(e => csvRow([e.nome, e.matricula, e.breakdown.ex50, e.breakdown.ex70, e.breakdown.ex100, e.breakdown.total], ';')),
      csvRow(['TOTAIS', '', totals.ex50, totals.ex70, totals.ex100, totals.total], ';'),
    ];
    const csv = rows.join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `horas_extras_${meses[selectedMonth - 1]}_${selectedYear}.csv`);
    toast({ title: 'Exportação concluída', description: `Horas extras de ${extrasData.length} funcionários exportadas com sucesso.` });
    } catch (cause) { reportExportError(cause); }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-2xl font-bold text-foreground">Horas Extras</h1><p className="text-muted-foreground">Relatório de horas extras por percentual e tipo de dia</p></div>
          <Button variant="outline" onClick={handleExport} disabled={!reportReady || extrasData.length === 0}><Download className="w-4 h-4 mr-2" />Exportar</Button>
        </div>
        
        <Card><CardContent className="pt-4"><div className="flex flex-wrap gap-4 items-end">
          <div className="space-y-1.5"><label className="text-sm font-medium">Funcionário</label><Select value={selectedEmployee} onValueChange={setSelectedEmployee}><SelectTrigger className="w-[250px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos"><span className="flex items-center gap-2"><User className="w-4 h-4" />Todos os funcionários</span></SelectItem>{employees.filter(e => e.ativo).map(emp => (<SelectItem key={emp.id} value={emp.id}>{emp.nome}</SelectItem>))}</SelectContent></Select></div>
          <div className="space-y-1.5"><label className="text-sm font-medium">Mês</label><Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}><SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger><SelectContent>{meses.map((mes, i) => (<SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>))}</SelectContent></Select></div>
          <div className="space-y-1.5"><label className="text-sm font-medium">Ano</label><Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}><SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger><SelectContent>{years.map(ano => (<SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>))}</SelectContent></Select></div>
        </div></CardContent></Card>

        {reportError && <p role="alert" className="text-sm text-destructive">{reportError}</p>}
        {(employeeState === 'loading' || (employeeState === 'ready' && reportState !== 'error' && !reportReady)) && <p role="status" className="text-muted-foreground">Calculando horas extras...</p>}
        {reportReady && extrasData.length === 0 && <p className="text-muted-foreground">Nenhum funcionário ativo para o período selecionado.</p>}
        {reportReady && extrasData.length > 0 && <>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Extras 50%</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-yellow-600">{totals.ex50}</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Extras 70%</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-orange-600">{totals.ex70}</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Extras 100%</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-red-600">{totals.ex100}</p></CardContent></Card>
          <Card className="bg-success/10"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-success">Total Geral</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-success">{totals.total}</p></CardContent></Card>
        </div>

        <Card><CardHeader><CardTitle className="flex items-center gap-2"><Calendar className="w-5 h-5" />Extras por Tipo de Dia</CardTitle><CardDescription>Distribuição conforme a regra da empresa vigente em cada data</CardDescription></CardHeader>
          <CardContent><div className="grid grid-cols-2 md:grid-cols-5 gap-4">{byDayTypeSummary.map(item => (<div key={item.tipo} className="text-center p-4 bg-muted/30 rounded-lg"><p className="text-xs text-muted-foreground uppercase mb-1">{item.label}</p><p className="text-xl font-bold">{item.extras}</p></div>))}</div></CardContent>
        </Card>

        <Card><CardHeader><CardTitle className="flex items-center gap-2"><Clock className="w-5 h-5" />Detalhamento por Funcionário</CardTitle></CardHeader>
          <CardContent>
            {extrasData.length === 0 ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground"><div className="text-center"><Clock className="w-16 h-16 mx-auto mb-4 opacity-20" /><p className="text-lg font-medium">Nenhum dado encontrado</p><p className="text-sm">Selecione um período com registros de ponto.</p></div></div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow className="bg-muted/50"><TableHead>Funcionário</TableHead><TableHead>Matrícula</TableHead><TableHead className="text-center bg-yellow-100 dark:bg-yellow-900/30">50%</TableHead><TableHead className="text-center bg-orange-100 dark:bg-orange-900/30">70%</TableHead><TableHead className="text-center bg-red-100 dark:bg-red-900/30">100%</TableHead><TableHead className="text-center bg-success/10">Total</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {extrasData.map((emp) => (
                      <TableRow key={emp.id}>
                        <TableCell className="font-medium">{emp.nome}</TableCell><TableCell>{emp.matricula}</TableCell>
                        <TableCell className="text-center text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20">{emp.breakdown.ex50}</TableCell>
                        <TableCell className="text-center text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20">{emp.breakdown.ex70}</TableCell>
                        <TableCell className="text-center text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20">{emp.breakdown.ex100}</TableCell>
                        <TableCell className="text-center font-medium text-success bg-success/5">{emp.breakdown.total}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/50 font-bold">
                      <TableCell colSpan={2} className="text-right">TOTAIS:</TableCell>
                      <TableCell className="text-center text-yellow-700 bg-yellow-100 dark:bg-yellow-900/30">{totals.ex50}</TableCell>
                      <TableCell className="text-center text-orange-700 bg-orange-100 dark:bg-orange-900/30">{totals.ex70}</TableCell>
                      <TableCell className="text-center text-red-700 bg-red-100 dark:bg-red-900/30">{totals.ex100}</TableCell>
                      <TableCell className="text-center text-success bg-success/10">{totals.total}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
        </>}

        <Card className="border-dashed"><CardContent className="pt-4"><div className="flex items-start gap-3"><AlertCircle className="w-5 h-5 text-muted-foreground flex-shrink-0 mt-0.5" /><div className="text-sm text-muted-foreground"><p className="font-medium mb-1">Sobre o cálculo de extras</p><p>O administrador pode programar os percentuais em <strong>Configurações → Cálculo de extras</strong>. Cada regra entra em vigor na data escolhida.</p></div></div></CardContent></Card>
      </div>
    </AppLayout>
  );
}
