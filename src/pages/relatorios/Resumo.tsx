import { toast as exportToast } from 'sonner';
const reportExportError = (cause: unknown) => exportToast.error(cause instanceof Error ? cause.message : 'Exportação não realizada.');
import { requireCommercialFeature } from '@/services/commercialAccessService';
import React, { useState, useMemo, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { BarChart3, Download, Users, Building2, Printer, Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { getEmployees, getCompanies, getDepartamentos } from '@/services/databaseService';
import { csvRow } from '@/services/exportService';
import { generateTimecard, TimecardResult } from '@/services/timecardService';
import { toMins, toHHMM } from '@/services/calculationEngine';
import { Employee, Company } from '@/types';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useSystemConfig } from '@/hooks/useSystemConfig';

interface EmployeeSummary {
  id: string; nome: string; matricula: string; departamento: string;
  normais: string; ex50: string; ex70: string; ex100: string; totalExtras: string; faltas: string;
  situacao: string; // '', 'Férias', 'Afastado', 'Férias (parcial)', etc.
  diasJustificados: number;
}

function getSituacaoFromTimecard(timecard: TimecardResult | null): { situacao: string; diasJustificados: number } {
  if (!timecard) return { situacao: '', diasJustificados: 0 };
  
  const justificativas: Record<string, number> = {};
  let totalDias = 0;
  
  timecard.rows.forEach(row => {
    if (row.justificativa?.tipo) {
      const tipo = row.justificativa.tipo;
      justificativas[tipo] = (justificativas[tipo] || 0) + 1;
      totalDias++;
    }
  });
  
  if (totalDias === 0) return { situacao: '', diasJustificados: 0 };
  
  const tipos = Object.keys(justificativas);
  const diasUteis = timecard.rows.filter(r => !r.folga || r.justificativa).length;
  const parcial = totalDias < diasUteis;
  
  if (tipos.length === 1) {
    const label = tipos[0];
    return { 
      situacao: parcial ? `${label} (${totalDias}d)` : label, 
      diasJustificados: totalDias 
    };
  }
  
  // Multiple types
  const labels = tipos.map(t => `${t} (${justificativas[t]}d)`).join(', ');
  return { situacao: labels, diasJustificados: totalDias };
}

export default function Resumo() {
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedDepartamento, setSelectedDepartamento] = useState<string>('todos');
  const [openDeptCombo, setOpenDeptCombo] = useState(false);
  const [selectedEmpresa, setSelectedEmpresa] = useState<string>('todas');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [departamentos, setDepartamentos] = useState<string[]>([]);
  const [summaries, setSummaries] = useState<EmployeeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const { config: systemConfig } = useSystemConfig();
  
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  useEffect(() => {
    const load = async () => {
      const [emps, comps, deps] = await Promise.all([getEmployees(), getCompanies(), getDepartamentos()]);
      setEmployees(emps);
      setCompanies(comps);
      setDepartamentos(deps);
      setLoading(false);
    };
    load();
  }, []);

  useEffect(() => {
    if (loading) return;
    const loadSummaries = async () => {
      let filteredEmployees = employees.filter(e => e.ativo);
      if (selectedDepartamento !== 'todos') filteredEmployees = filteredEmployees.filter(e => e.departamento === selectedDepartamento);
      if (selectedEmpresa !== 'todas') filteredEmployees = filteredEmployees.filter(e => e.empresa_id === selectedEmpresa);
      
      const results: EmployeeSummary[] = [];
      for (const emp of filteredEmployees) {
        const timecard = await generateTimecard(emp.id, selectedYear, selectedMonth);
        const { situacao, diasJustificados } = getSituacaoFromTimecard(timecard);
        results.push({
          id: emp.id, nome: emp.nome, matricula: emp.matricula, departamento: emp.departamento || '-',
          normais: timecard?.summary.normais || '00:00', ex50: timecard?.summary.ex50 || '00:00',
          ex70: timecard?.summary.ex70 || '00:00', ex100: timecard?.summary.ex100 || '00:00',
          totalExtras: timecard?.summary.totalExtras || '00:00', faltas: timecard?.summary.faltas || '00:00',
          situacao, diasJustificados,
        });
      }
      setSummaries(results);
    };
    loadSummaries();
  }, [employees, selectedMonth, selectedYear, selectedDepartamento, selectedEmpresa, loading]);

  const totals = useMemo(() => {
    let normais = 0, ex50 = 0, ex70 = 0, ex100 = 0, faltas = 0;
    summaries.forEach(s => { normais += toMins(s.normais); ex50 += toMins(s.ex50); ex70 += toMins(s.ex70); ex100 += toMins(s.ex100); faltas += toMins(s.faltas); });
    return { normais: toHHMM(normais), ex50: toHHMM(ex50), ex70: toHHMM(ex70), ex100: toHHMM(ex100), totalExtras: toHHMM(ex50 + ex70 + ex100), faltas: toHHMM(faltas) };
  }, [summaries]);

  const handleExport = async () => {
    try {
      await requireCommercialFeature('exportacao');
    const rows = [
      csvRow(['Funcionário', 'Matrícula', 'Departamento', 'Situação', 'Normais', 'Ex.50%', 'Ex.70%', 'Ex.100%', 'Total Extras', 'Faltas'], ';'),
      ...summaries.map(s => csvRow([s.nome, s.matricula, s.departamento, s.situacao || 'Normal', s.normais, s.ex50, s.ex70, s.ex100, s.totalExtras, s.faltas], ';')),
      csvRow(['TOTAIS', '', '', '', totals.normais, totals.ex50, totals.ex70, totals.ex100, totals.totalExtras, totals.faltas], ';'),
    ];
    const csv = rows.join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `resumo_${meses[selectedMonth - 1]}_${selectedYear}.csv`; a.click(); URL.revokeObjectURL(url);
    toast({ title: 'Exportação concluída', description: `Resumo de ${summaries.length} funcionários exportado com sucesso.` });
    } catch (cause) { reportExportError(cause); }
  };

  const getSituacaoBadge = (situacao: string) => {
    if (!situacao) return null;
    const lower = situacao.toLowerCase();
    if (lower.includes('férias')) return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800 text-xs whitespace-nowrap">{situacao}</Badge>;
    if (lower.includes('atestado') || lower.includes('afast')) return <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800 text-xs whitespace-nowrap">{situacao}</Badge>;
    return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800 text-xs whitespace-nowrap">{situacao}</Badge>;
  };
  
  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Print-only header with logo */}
        <div className="hidden print:block border-b-2 border-black pb-3 mb-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              {systemConfig.logo ? (
                <img src={systemConfig.logo} alt="Logo" className="w-16 h-16 object-contain rounded border" />
              ) : (
                <div className="w-16 h-16 bg-muted flex items-center justify-center rounded border">
                  <span className="text-xs text-muted-foreground font-bold">LOGO</span>
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide">RESUMO MENSAL</h1>
                <p className="text-sm text-muted-foreground">Totais consolidados por funcionário</p>
              </div>
            </div>
            <div className="text-right text-xs">
              <p className="font-semibold">Período: {meses[selectedMonth - 1]} / {selectedYear}</p>
              <p className="text-muted-foreground">Sistema de Ponto Eletrônico</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between print:hidden">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><BarChart3 className="w-6 h-6" />Resumo Mensal</h1>
            <p className="text-muted-foreground">Totais consolidados por funcionário e departamento</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExport}><Download className="w-4 h-4 mr-2" />Exportar Excel</Button>
            <Button variant="outline" onClick={() => void requireCommercialFeature('exportacao').then(() => window.print()).catch(reportExportError)}><Printer className="w-4 h-4 mr-2" />Imprimir</Button>
          </div>
        </div>
        
        <Separator className="print:hidden" />
        
        <Card>
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="space-y-1.5"><label className="text-sm font-medium">Mês</label><Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}><SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger><SelectContent>{meses.map((mes, i) => (<SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>))}</SelectContent></Select></div>
              <div className="space-y-1.5"><label className="text-sm font-medium">Ano</label><Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}><SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger><SelectContent>{[2023, 2024, 2025, 2026].map(ano => (<SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>))}</SelectContent></Select></div>
              <div className="space-y-1.5"><label className="text-sm font-medium">Empresa</label><Select value={selectedEmpresa} onValueChange={setSelectedEmpresa}><SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todas"><span className="flex items-center gap-2"><Building2 className="w-4 h-4" />Todas as empresas</span></SelectItem>{companies.map(c => (<SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>))}</SelectContent></Select></div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Departamento</label>
                <Popover open={openDeptCombo} onOpenChange={setOpenDeptCombo}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" aria-expanded={openDeptCombo} className="w-[200px] justify-between font-normal">
                      <span className="flex items-center gap-2 truncate">
                        <Users className="w-4 h-4 shrink-0" />
                        {selectedDepartamento === 'todos' ? 'Todos' : selectedDepartamento}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[200px] p-0">
                    <Command>
                      <CommandInput placeholder="Buscar departamento..." />
                      <CommandList>
                        <CommandEmpty>Nenhum departamento.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem value="todos" onSelect={() => { setSelectedDepartamento('todos'); setOpenDeptCombo(false); }}>
                            <Check className={cn("mr-2 h-4 w-4", selectedDepartamento === 'todos' ? "opacity-100" : "opacity-0")} />
                            Todos
                          </CommandItem>
                          {departamentos.map(d => (
                            <CommandItem key={d} value={d} onSelect={() => { setSelectedDepartamento(d); setOpenDeptCombo(false); }}>
                              <Check className={cn("mr-2 h-4 w-4", selectedDepartamento === d ? "opacity-100" : "opacity-0")} />
                              {d}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><BarChart3 className="w-5 h-5" />Resumo do Período - {meses[selectedMonth - 1]} / {selectedYear}</CardTitle></CardHeader>
          <CardContent>
            {summaries.length === 0 ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground"><div className="text-center"><Users className="w-16 h-16 mx-auto mb-4 opacity-20" /><p className="text-lg font-medium">Nenhum funcionário encontrado</p><p className="text-sm">Ajuste os filtros ou cadastre funcionários.</p></div></div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Funcionário</TableHead>
                      <TableHead>Matrícula</TableHead>
                      <TableHead>Departamento</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="text-center bg-primary/10">Normais</TableHead>
                      <TableHead className="text-center bg-yellow-100 dark:bg-yellow-900/30">Ex.50%</TableHead>
                      <TableHead className="text-center bg-orange-100 dark:bg-orange-900/30">Ex.70%</TableHead>
                      <TableHead className="text-center bg-red-100 dark:bg-red-900/30">Ex.100%</TableHead>
                      <TableHead className="text-center bg-success/10">Total Extras</TableHead>
                      <TableHead className="text-center bg-destructive/10">Faltas</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summaries.map((summary) => (
                      <TableRow key={summary.id} className={cn(summary.situacao && "bg-muted/30")}>
                        <TableCell className="font-medium">{summary.nome}</TableCell>
                        <TableCell>{summary.matricula}</TableCell>
                        <TableCell>{summary.departamento}</TableCell>
                        <TableCell>{summary.situacao ? getSituacaoBadge(summary.situacao) : <span className="text-xs text-muted-foreground">Normal</span>}</TableCell>
                        <TableCell className="text-center font-medium bg-primary/5">{summary.normais}</TableCell>
                        <TableCell className="text-center text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20">{summary.ex50}</TableCell>
                        <TableCell className="text-center text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20">{summary.ex70}</TableCell>
                        <TableCell className="text-center text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20">{summary.ex100}</TableCell>
                        <TableCell className="text-center font-medium text-success bg-success/5">{summary.totalExtras}</TableCell>
                        <TableCell className="text-center text-destructive bg-destructive/5">{summary.faltas}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/50 font-bold">
                      <TableCell colSpan={4} className="text-right">TOTAIS:</TableCell>
                      <TableCell className="text-center bg-primary/10">{totals.normais}</TableCell>
                      <TableCell className="text-center text-yellow-700 bg-yellow-100 dark:bg-yellow-900/30">{totals.ex50}</TableCell>
                      <TableCell className="text-center text-orange-700 bg-orange-100 dark:bg-orange-900/30">{totals.ex70}</TableCell>
                      <TableCell className="text-center text-red-700 bg-red-100 dark:bg-red-900/30">{totals.ex100}</TableCell>
                      <TableCell className="text-center text-success bg-success/10">{totals.totalExtras}</TableCell>
                      <TableCell className="text-center text-destructive bg-destructive/10">{totals.faltas}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
