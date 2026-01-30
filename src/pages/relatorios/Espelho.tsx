import React, { useState, useMemo, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FileText, Printer, Download, Calendar, User, Building2, Clock, CheckCircle2, PenTool } from 'lucide-react';
import { getEmployees, getCompanies, getAssinatura, createAssinatura } from '@/services/databaseService';
import { generateTimecard, TimecardResult } from '@/services/timecardService';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Employee } from '@/types';
import { AssinaturaDigital } from '@/components/ponto/AssinaturaDigital';
import { exportEspelhoCSV } from '@/services/exportService';

export default function Espelho() {
  const [selectedEmployee, setSelectedEmployee] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [showSignDialog, setShowSignDialog] = useState(false);
  const [isSigned, setIsSigned] = useState(false);
  
  const employees = getEmployees();
  const companies = getCompanies();
  
  // Seleciona o primeiro funcionário por padrão
  useEffect(() => {
    if (employees.length > 0 && !selectedEmployee) {
      setSelectedEmployee(employees[0].id);
    }
  }, [employees, selectedEmployee]);
  
  const currentEmployee = employees.find(e => e.id === selectedEmployee);
  const company = companies.find(c => c.id === currentEmployee?.empresa_id) || companies[0];
  
  // CENTRALIZADO: Usa o serviço timecardService para obter dados calculados
  const timecard: TimecardResult | null = useMemo(() => {
    if (!selectedEmployee) return null;
    return generateTimecard(selectedEmployee, selectedYear, selectedMonth);
  }, [selectedEmployee, selectedMonth, selectedYear]);
  
  // Verifica se já está assinado
  useEffect(() => {
    if (currentEmployee) {
      const assinatura = getAssinatura(currentEmployee.id, selectedYear, selectedMonth);
      setIsSigned(!!assinatura);
    }
  }, [currentEmployee, selectedMonth, selectedYear]);
  
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  
  const handleExportCSV = () => {
    if (!timecard) return;
    
    const rows = timecard.rows.map(row => ({
      day: row.day,
      weekday: row.weekday,
      tipo: row.tipoDia?.sigla || (row.folga ? 'F' : 'D'),
      e1: row.folga && !row.e1 ? 'Folga' : row.e1,
      s1: row.folga && !row.s1 ? 'Folga' : row.s1,
      e2: row.folga && !row.e2 ? 'Folga' : row.e2,
      s2: row.folga && !row.s2 ? 'Folga' : row.s2,
      e3: row.folga && !row.e3 ? 'Folga' : row.e3,
      s3: row.folga && !row.s3 ? 'Folga' : row.s3,
      normais: row.normais,
      faltas: row.faltas,
      ex50: row.ex50,
      ex70: row.ex70,
      ex100: row.ex100
    }));
    
    exportEspelhoCSV(selectedEmployee, selectedMonth, selectedYear, rows);
  };
  
  const handleSign = (hash: string, assinaturaBase64?: string) => {
    if (!currentEmployee) return;
    
    createAssinatura({
      employee_id: currentEmployee.id,
      ano: selectedYear,
      mes: selectedMonth,
      hash,
      assinatura_base64: assinaturaBase64
    });
    
    setIsSigned(true);
  };

  // Mensagem quando não há funcionários
  if (employees.length === 0) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground">Espelho de Ponto</h1>
              <p className="text-muted-foreground text-sm">
                Relatório oficial conforme Portaria 671/MTE
              </p>
            </div>
          </div>
          <Card>
            <CardContent className="py-12">
              <div className="text-center text-muted-foreground">
                <User className="w-16 h-16 mx-auto mb-4 opacity-20" />
                <p className="text-lg font-medium">Nenhum funcionário cadastrado</p>
                <p className="text-sm">Cadastre funcionários para visualizar o espelho de ponto.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Espelho de Ponto</h1>
            <p className="text-muted-foreground text-sm">
              Relatório oficial conforme Portaria 671/MTE
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isSigned ? (
              <Badge variant="outline" className="bg-success/10 text-success border-success">
                <CheckCircle2 className="w-3 h-3 mr-1" />
                Assinado
              </Badge>
            ) : (
              <Button variant="outline" onClick={() => setShowSignDialog(true)}>
                <PenTool className="w-4 h-4 mr-2" />
                Assinar
              </Button>
            )}
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-2" />
              Imprimir
            </Button>
            <Button onClick={handleExportCSV} disabled={!timecard}>
              <Download className="w-4 h-4 mr-2" />
              Exportar CSV
            </Button>
          </div>
        </div>

        {/* Filtros */}
        <Card>
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Funcionário</label>
                <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                  <SelectTrigger className="w-[280px]">
                    <SelectValue placeholder="Selecione um funcionário" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map(emp => (
                      <SelectItem key={emp.id} value={emp.id}>
                        <span className="flex items-center gap-2">
                          <User className="w-4 h-4" />
                          {emp.nome}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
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
            </div>
          </CardContent>
        </Card>

        {/* Espelho de Ponto */}
        {timecard && (
          <Card className="print:shadow-none print:border-none">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <FileText className="w-5 h-5" />
                    Espelho de Ponto - {meses[selectedMonth - 1]} / {selectedYear}
                  </CardTitle>
                </div>
                {isSigned && (
                  <Badge className="bg-success text-success-foreground">
                    <CheckCircle2 className="w-3 h-3 mr-1" />
                    Documento Assinado
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Dados do Funcionário */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-muted/30 rounded-lg">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    <User className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium">Funcionário:</span>
                    <span>{timecard.employee.nome}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium ml-6">Matrícula:</span>
                    <span>{timecard.employee.matricula}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium ml-6">CPF:</span>
                    <span>{timecard.employee.cpf}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium ml-6">PIS:</span>
                    <span>{timecard.employee.pis_pasep || '-'}</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    <Building2 className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium">Empresa:</span>
                    <span>{company?.nome || '-'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium ml-6">CNPJ:</span>
                    <span>{company?.cnpj || '-'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium ml-6">Função:</span>
                    <span>{timecard.employee.funcao || '-'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Clock className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium">Horário:</span>
                    <span>{timecard.schedule?.descricao || '-'}</span>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Tabela de Marcações */}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="w-[50px] text-center">Dia</TableHead>
                      <TableHead className="w-[50px] text-center">Sem</TableHead>
                      <TableHead className="w-[40px] text-center">Tipo</TableHead>
                      <TableHead className="text-center">E1</TableHead>
                      <TableHead className="text-center">S1</TableHead>
                      <TableHead className="text-center">E2</TableHead>
                      <TableHead className="text-center">S2</TableHead>
                      <TableHead className="text-center">E3</TableHead>
                      <TableHead className="text-center">S3</TableHead>
                      <TableHead className="text-center bg-primary/10">Normais</TableHead>
                      <TableHead className="text-center bg-yellow-100 dark:bg-yellow-900/30">Ex.50%</TableHead>
                      <TableHead className="text-center bg-orange-100 dark:bg-orange-900/30">Ex.70%</TableHead>
                      <TableHead className="text-center bg-red-100 dark:bg-red-900/30">Ex.100%</TableHead>
                      <TableHead className="text-center bg-destructive/10">Faltas</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {timecard.rows.map((row) => {
                      const isWeekend = row.dayOfWeek === 0 || row.dayOfWeek === 6;
                      const isSunday = row.dayOfWeek === 0;
                      const isFolga = row.folga;
                      const isHoliday = !!row.holiday;
                      
                      // Helper para renderizar célula de horário
                      const renderTimeCell = (time: string | undefined) => {
                        if (isFolga && !time) {
                          return <span className="text-olive-700 dark:text-olive-400 font-medium text-xs">Folga</span>;
                        }
                        if (isHoliday && !time) {
                          return <span className="text-red-600 dark:text-red-400 font-medium text-xs">Feriado</span>;
                        }
                        return time || '-';
                      };
                      
                      return (
                        <TableRow 
                          key={row.dateObj}
                          className={cn(
                            isWeekend && "bg-muted/30",
                            isSunday && "bg-amber-50 dark:bg-amber-900/20",
                            isHoliday && "bg-red-50 dark:bg-red-900/20",
                            isFolga && !isHoliday && "bg-olive-50 dark:bg-olive-900/20"
                          )}
                        >
                          <TableCell className="text-center font-medium">{row.day}</TableCell>
                          <TableCell className={cn(
                            "text-center text-xs",
                            isSunday && "text-amber-600 font-bold",
                            row.dayOfWeek === 6 && "text-blue-600"
                          )}>
                            {row.weekday}
                          </TableCell>
                          <TableCell className={cn(
                            "text-center text-xs font-bold",
                            isFolga && "text-olive-700 dark:text-olive-400",
                            !isFolga && "text-primary"
                          )}>
                            {row.tipoDia?.sigla || (isFolga ? 'F' : 'D')}
                          </TableCell>
                          <TableCell className="text-center text-sm">{renderTimeCell(row.e1)}</TableCell>
                          <TableCell className="text-center text-sm">{renderTimeCell(row.s1)}</TableCell>
                          <TableCell className="text-center text-sm">{renderTimeCell(row.e2)}</TableCell>
                          <TableCell className="text-center text-sm">{renderTimeCell(row.s2)}</TableCell>
                          <TableCell className="text-center text-sm">{renderTimeCell(row.e3)}</TableCell>
                          <TableCell className="text-center text-sm">{renderTimeCell(row.s3)}</TableCell>
                          <TableCell className="text-center font-medium bg-primary/5">
                            {row.normais || '-'}
                          </TableCell>
                          <TableCell className="text-center text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20">
                            {row.ex50 || '-'}
                          </TableCell>
                          <TableCell className="text-center text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20">
                            {row.ex70 || '-'}
                          </TableCell>
                          <TableCell className="text-center text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                            {row.ex100 || '-'}
                          </TableCell>
                          <TableCell className="text-center text-destructive bg-destructive/5">
                            {row.faltas || '-'}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <Separator />

              {/* Totais */}
              <div className="grid grid-cols-2 md:grid-cols-6 gap-4 p-4 bg-muted/30 rounded-lg">
                <div className="text-center">
                  <p className="text-xs text-muted-foreground uppercase">Horas Normais</p>
                  <p className="text-xl font-bold text-primary">{timecard.summary.normais}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground uppercase">Extras 50%</p>
                  <p className="text-xl font-bold text-yellow-600">{timecard.summary.ex50}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground uppercase">Extras 70%</p>
                  <p className="text-xl font-bold text-orange-600">{timecard.summary.ex70}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground uppercase">Extras 100%</p>
                  <p className="text-xl font-bold text-red-600">{timecard.summary.ex100}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground uppercase">Total Extras</p>
                  <p className="text-xl font-bold text-success">{timecard.summary.totalExtras}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground uppercase">Faltas</p>
                  <p className="text-xl font-bold text-destructive">{timecard.summary.faltas}</p>
                </div>
              </div>

              {/* Área de Assinatura */}
              <div className="mt-8 pt-8 border-t">
                <div className="grid grid-cols-2 gap-8">
                  <div className="text-center">
                    <div className="border-t border-foreground/50 pt-2 mt-16">
                      <p className="text-sm font-medium">{timecard.employee.nome}</p>
                      <p className="text-xs text-muted-foreground">Funcionário</p>
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="border-t border-foreground/50 pt-2 mt-16">
                      <p className="text-sm font-medium">{company?.responsavel_nome || 'Responsável'}</p>
                      <p className="text-xs text-muted-foreground">Responsável pela Empresa</p>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Dialog de Assinatura */}
        {timecard && (
          <AssinaturaDigital
            open={showSignDialog}
            onOpenChange={setShowSignDialog}
            employeeId={timecard.employee.id}
            employeeName={timecard.employee.nome}
            mes={selectedMonth}
            ano={selectedYear}
            espelhoData={JSON.stringify(timecard.rows)}
            onSign={handleSign}
          />
        )}
      </div>
    </AppLayout>
  );
}
