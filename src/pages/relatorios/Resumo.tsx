import React, { useState, useMemo } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { BarChart3, Download, Users, Building2 } from 'lucide-react';
import { getEmployees, getCompanies, getDepartamentos } from '@/services/databaseService';
import { generateTimecard, TimecardResult, getExtrasBreakdown } from '@/services/timecardService';
import { toMins, toHHMM } from '@/services/calculationEngine';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

interface EmployeeSummary {
  id: string;
  nome: string;
  matricula: string;
  departamento: string;
  normais: string;
  ex50: string;
  ex70: string;
  ex100: string;
  totalExtras: string;
  faltas: string;
}

export default function Resumo() {
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedDepartamento, setSelectedDepartamento] = useState<string>('todos');
  const [selectedEmpresa, setSelectedEmpresa] = useState<string>('todas');
  const { toast } = useToast();
  
  const employees = getEmployees();
  const companies = getCompanies();
  const departamentos = getDepartamentos();
  
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  
  // CENTRALIZADO: Usa timecardService para todos os funcionários
  const summaries: EmployeeSummary[] = useMemo(() => {
    let filteredEmployees = employees.filter(e => e.ativo);
    
    if (selectedDepartamento !== 'todos') {
      filteredEmployees = filteredEmployees.filter(e => e.departamento === selectedDepartamento);
    }
    
    if (selectedEmpresa !== 'todas') {
      filteredEmployees = filteredEmployees.filter(e => e.empresa_id === selectedEmpresa);
    }
    
    return filteredEmployees.map(emp => {
      const timecard = generateTimecard(emp.id, selectedYear, selectedMonth);
      
      if (!timecard) {
        return {
          id: emp.id,
          nome: emp.nome,
          matricula: emp.matricula,
          departamento: emp.departamento || '-',
          normais: '00:00',
          ex50: '00:00',
          ex70: '00:00',
          ex100: '00:00',
          totalExtras: '00:00',
          faltas: '00:00',
        };
      }
      
      return {
        id: emp.id,
        nome: emp.nome,
        matricula: emp.matricula,
        departamento: emp.departamento || '-',
        normais: timecard.summary.normais,
        ex50: timecard.summary.ex50,
        ex70: timecard.summary.ex70,
        ex100: timecard.summary.ex100,
        totalExtras: timecard.summary.totalExtras,
        faltas: timecard.summary.faltas,
      };
    });
  }, [employees, selectedMonth, selectedYear, selectedDepartamento, selectedEmpresa]);
  
  // Totais gerais
  const totals = useMemo(() => {
    let normais = 0;
    let ex50 = 0;
    let ex70 = 0;
    let ex100 = 0;
    let faltas = 0;
    
    summaries.forEach(s => {
      normais += toMins(s.normais);
      ex50 += toMins(s.ex50);
      ex70 += toMins(s.ex70);
      ex100 += toMins(s.ex100);
      faltas += toMins(s.faltas);
    });
    
    return {
      normais: toHHMM(normais),
      ex50: toHHMM(ex50),
      ex70: toHHMM(ex70),
      ex100: toHHMM(ex100),
      totalExtras: toHHMM(ex50 + ex70 + ex100),
      faltas: toHHMM(faltas),
    };
  }, [summaries]);
  
  const handleExport = () => {
    const rows = [
      ['Funcionário', 'Matrícula', 'Departamento', 'Normais', 'Ex.50%', 'Ex.70%', 'Ex.100%', 'Total Extras', 'Faltas'].join(';'),
      ...summaries.map(s => [
        s.nome,
        s.matricula,
        s.departamento,
        s.normais,
        s.ex50,
        s.ex70,
        s.ex100,
        s.totalExtras,
        s.faltas,
      ].join(';')),
      ['TOTAIS', '', '', totals.normais, totals.ex50, totals.ex70, totals.ex100, totals.totalExtras, totals.faltas].join(';'),
    ];

    const csv = rows.join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resumo_${meses[selectedMonth - 1]}_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    toast({
      title: 'Exportação concluída',
      description: `Resumo de ${summaries.length} funcionários exportado com sucesso.`,
    });
  };
  
  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Resumo Mensal</h1>
            <p className="text-muted-foreground">
              Totais consolidados por funcionário e departamento
            </p>
          </div>
          <Button variant="outline" onClick={handleExport}>
            <Download className="w-4 h-4 mr-2" />
            Exportar Excel
          </Button>
        </div>
        
        {/* Filtros */}
        <Card>
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Mês</label>
                <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {meses.map((mes, i) => (
                      <SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Ano</label>
                <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
                  <SelectTrigger className="w-[100px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[2023, 2024, 2025, 2026].map(ano => (
                      <SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Empresa</label>
                <Select value={selectedEmpresa} onValueChange={setSelectedEmpresa}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">
                      <span className="flex items-center gap-2">
                        <Building2 className="w-4 h-4" />
                        Todas as empresas
                      </span>
                    </SelectItem>
                    {companies.map(c => (
                      <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Departamento</label>
                <Select value={selectedDepartamento} onValueChange={setSelectedDepartamento}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">
                      <span className="flex items-center gap-2">
                        <Users className="w-4 h-4" />
                        Todos
                      </span>
                    </SelectItem>
                    {departamentos.map(d => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Tabela de Resumo */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5" />
              Resumo do Período - {meses[selectedMonth - 1]} / {selectedYear}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {summaries.length === 0 ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground">
                <div className="text-center">
                  <Users className="w-16 h-16 mx-auto mb-4 opacity-20" />
                  <p className="text-lg font-medium">Nenhum funcionário encontrado</p>
                  <p className="text-sm">
                    Ajuste os filtros ou cadastre funcionários.
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Funcionário</TableHead>
                      <TableHead>Matrícula</TableHead>
                      <TableHead>Departamento</TableHead>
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
                      <TableRow key={summary.id}>
                        <TableCell className="font-medium">{summary.nome}</TableCell>
                        <TableCell>{summary.matricula}</TableCell>
                        <TableCell>{summary.departamento}</TableCell>
                        <TableCell className="text-center font-medium bg-primary/5">
                          {summary.normais}
                        </TableCell>
                        <TableCell className="text-center text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20">
                          {summary.ex50}
                        </TableCell>
                        <TableCell className="text-center text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20">
                          {summary.ex70}
                        </TableCell>
                        <TableCell className="text-center text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                          {summary.ex100}
                        </TableCell>
                        <TableCell className="text-center font-medium text-success bg-success/5">
                          {summary.totalExtras}
                        </TableCell>
                        <TableCell className="text-center text-destructive bg-destructive/5">
                          {summary.faltas}
                        </TableCell>
                      </TableRow>
                    ))}
                    
                    {/* Linha de totais */}
                    <TableRow className="bg-muted/50 font-bold">
                      <TableCell colSpan={3} className="text-right">TOTAIS:</TableCell>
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
