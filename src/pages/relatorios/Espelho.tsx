import React, { useState, useMemo, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FileText, Printer, Download, Calendar, User, Building2, Clock, CheckCircle2, PenTool } from 'lucide-react';
import { getEmployees, getCompanies, getPunchesByEmployee, getScheduleById, getAssinatura, createAssinatura } from '@/services/databaseService';
import { format, getDaysInMonth, startOfMonth, addDays, isWeekend, isSunday, isSaturday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Employee, Punch } from '@/types';
import { AssinaturaDigital } from '@/components/ponto/AssinaturaDigital';
import { exportEspelhoCSV } from '@/services/exportService';

interface EspelhoDiaRow {
  dia: number;
  diaSemana: string;
  isSunday: boolean;
  isSaturday: boolean;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3: string;
  s3: string;
  horasNormais: string;
  horasExtras50: string;
  horasExtras70: string;
  horasExtras100: string;
  horasFalta: string;
  ocorrencias: string[];
}

// Dados de demonstração para exibir um exemplo
const getDemoEmployee = (): Employee => ({
  id: 'demo-employee-1',
  matricula: '001254',
  nome: 'João Carlos da Silva',
  cpf: '123.456.789-00',
  pis_pasep: '123.45678.90-1',
  data_admissao: '2020-03-15',
  departamento: 'Operacional',
  funcao: 'Operador de Produção',
  empresa_id: 'demo-company-1',
  horario_id: 'demo-schedule-1',
  ativo: true,
  facial_enabled: false,
  created_at: '2020-03-15T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z'
});

const getDemoCompany = () => ({
  id: 'demo-company-1',
  nome: 'Indústria Metalúrgica LTDA',
  cnpj: '12.345.678/0001-90',
  endereco: 'Rua das Indústrias, 1234 - Distrito Industrial',
  cidade: 'São Paulo',
  estado: 'SP'
});

// Gera batidas de demonstração para um mês
const generateDemoPunches = (employeeId: string, year: number, month: number): Punch[] => {
  const punches: Punch[] = [];
  const daysInMonth = getDaysInMonth(new Date(year, month - 1));
  
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month - 1, day);
    const dayOfWeek = date.getDay();
    
    // Não gera batidas para domingos
    if (dayOfWeek === 0) continue;
    
    // Gera batidas normais (seg-sex) com pequenas variações
    const dateStr = format(date, 'yyyy-MM-dd');
    const variation = () => Math.floor(Math.random() * 10) - 5; // -5 a +5 minutos
    
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      // Segunda a Sexta - jornada completa
      punches.push({
        id: `demo-${day}-1`,
        employee_id: employeeId,
        timestamp: `${dateStr}T08:${String(Math.max(0, variation())).padStart(2, '0')}:00`,
        type: 'ENTRADA',
        hash: 'demo-hash',
        synced: true,
        created_at: dateStr
      });
      punches.push({
        id: `demo-${day}-2`,
        employee_id: employeeId,
        timestamp: `${dateStr}T12:${String(Math.max(0, variation())).padStart(2, '0')}:00`,
        type: 'INICIO_INTERVALO',
        hash: 'demo-hash',
        synced: true,
        created_at: dateStr
      });
      punches.push({
        id: `demo-${day}-3`,
        employee_id: employeeId,
        timestamp: `${dateStr}T13:${String(Math.max(0, variation())).padStart(2, '0')}:00`,
        type: 'FIM_INTERVALO',
        hash: 'demo-hash',
        synced: true,
        created_at: dateStr
      });
      punches.push({
        id: `demo-${day}-4`,
        employee_id: employeeId,
        timestamp: `${dateStr}T17:${String(Math.max(0, variation())).padStart(2, '0')}:00`,
        type: 'SAIDA',
        hash: 'demo-hash',
        synced: true,
        created_at: dateStr
      });
      
      // Adiciona horas extras em alguns dias
      if (day % 5 === 0) {
        punches[punches.length - 1].timestamp = `${dateStr}T19:00:00`;
      }
    } else if (dayOfWeek === 6) {
      // Sábado - meio período em alguns
      if (day % 2 === 0) {
        punches.push({
          id: `demo-${day}-1`,
          employee_id: employeeId,
          timestamp: `${dateStr}T08:00:00`,
          type: 'ENTRADA',
          hash: 'demo-hash',
          synced: true,
          created_at: dateStr
        });
        punches.push({
          id: `demo-${day}-2`,
          employee_id: employeeId,
          timestamp: `${dateStr}T12:00:00`,
          type: 'SAIDA',
          hash: 'demo-hash',
          synced: true,
          created_at: dateStr
        });
      }
    }
  }
  
  return punches;
};

export default function Espelho() {
  const [selectedEmployee, setSelectedEmployee] = useState<string>('demo');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [showSignDialog, setShowSignDialog] = useState(false);
  const [isSigned, setIsSigned] = useState(false);
  
  const employees = getEmployees();
  const demoEmployee = getDemoEmployee();
  const demoCompany = getDemoCompany();
  
  // Usa o funcionário demo ou o selecionado
  const currentEmployee = selectedEmployee === 'demo' ? demoEmployee : employees.find(e => e.id === selectedEmployee);
  const company = selectedEmployee === 'demo' ? demoCompany : getCompanies()[0];
  
  // Gera dados do espelho
  const espelhoData = useMemo(() => {
    if (!currentEmployee) return [];
    
    const year = selectedYear;
    const month = selectedMonth;
    const daysInMonth = getDaysInMonth(new Date(year, month - 1));
    const firstDay = startOfMonth(new Date(year, month - 1));
    
    // Busca batidas reais ou demo
    const punches = selectedEmployee === 'demo' 
      ? generateDemoPunches(currentEmployee.id, year, month)
      : getPunchesByEmployee(
          currentEmployee.id,
          `${year}-${String(month).padStart(2, '0')}-01`,
          `${year}-${String(month).padStart(2, '0')}-31`
        );
    
    const rows: EspelhoDiaRow[] = [];
    
    for (let day = 1; day <= daysInMonth; day++) {
      const date = addDays(firstDay, day - 1);
      const dateStr = format(date, 'yyyy-MM-dd');
      const dayPunches = punches.filter(p => p.timestamp.startsWith(dateStr))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      
      // Extrai horários
      const times = dayPunches.map(p => {
        const time = p.timestamp.split('T')[1];
        return time ? time.substring(0, 5) : '';
      });
      
      // Calcula horas (simplificado)
      let horasNormais = '00:00';
      let horasExtras50 = '00:00';
      let horasFalta = '00:00';
      
      if (times.length >= 4) {
        // Jornada completa
        const entrada1 = parseInt(times[0].split(':')[0]) * 60 + parseInt(times[0].split(':')[1]);
        const saida1 = parseInt(times[1].split(':')[0]) * 60 + parseInt(times[1].split(':')[1]);
        const entrada2 = parseInt(times[2].split(':')[0]) * 60 + parseInt(times[2].split(':')[1]);
        const saida2 = parseInt(times[3].split(':')[0]) * 60 + parseInt(times[3].split(':')[1]);
        
        const totalMinutos = (saida1 - entrada1) + (saida2 - entrada2);
        const cargaDiaria = 8 * 60; // 8 horas
        
        if (totalMinutos > cargaDiaria) {
          const extras = totalMinutos - cargaDiaria;
          horasNormais = '08:00';
          horasExtras50 = `${String(Math.floor(extras / 60)).padStart(2, '0')}:${String(extras % 60).padStart(2, '0')}`;
        } else if (totalMinutos < cargaDiaria && !isSunday(date) && !isSaturday(date)) {
          horasNormais = `${String(Math.floor(totalMinutos / 60)).padStart(2, '0')}:${String(totalMinutos % 60).padStart(2, '0')}`;
          const falta = cargaDiaria - totalMinutos;
          horasFalta = `${String(Math.floor(falta / 60)).padStart(2, '0')}:${String(falta % 60).padStart(2, '0')}`;
        } else {
          horasNormais = `${String(Math.floor(totalMinutos / 60)).padStart(2, '0')}:${String(totalMinutos % 60).padStart(2, '0')}`;
        }
      } else if (times.length >= 2) {
        // Meio período
        const entrada = parseInt(times[0].split(':')[0]) * 60 + parseInt(times[0].split(':')[1]);
        const saida = parseInt(times[1].split(':')[0]) * 60 + parseInt(times[1].split(':')[1]);
        const totalMinutos = saida - entrada;
        horasNormais = `${String(Math.floor(totalMinutos / 60)).padStart(2, '0')}:${String(totalMinutos % 60).padStart(2, '0')}`;
      } else if (times.length === 0 && !isSunday(date) && !isSaturday(date)) {
        horasFalta = '08:00';
      }
      
      rows.push({
        dia: day,
        diaSemana: format(date, 'EEE', { locale: ptBR }).toUpperCase(),
        isSunday: isSunday(date),
        isSaturday: isSaturday(date),
        e1: times[0] || '',
        s1: times[1] || '',
        e2: times[2] || '',
        s2: times[3] || '',
        e3: times[4] || '',
        s3: times[5] || '',
        horasNormais,
        horasExtras50,
        horasExtras70: '00:00',
        horasExtras100: '00:00',
        horasFalta,
        ocorrencias: []
      });
    }
    
    return rows;
  }, [selectedEmployee, selectedMonth, selectedYear, currentEmployee]);
  
  // Calcula totais
  const totais = useMemo(() => {
    let normais = 0;
    let extras50 = 0;
    let extras70 = 0;
    let extras100 = 0;
    let faltas = 0;
    
    espelhoData.forEach(row => {
      const parseTime = (t: string) => {
        if (!t || t === '00:00') return 0;
        const [h, m] = t.split(':').map(Number);
        return h * 60 + m;
      };
      
      normais += parseTime(row.horasNormais);
      extras50 += parseTime(row.horasExtras50);
      extras70 += parseTime(row.horasExtras70);
      extras100 += parseTime(row.horasExtras100);
      faltas += parseTime(row.horasFalta);
    });
    
    const formatTotal = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    
    return {
      normais: formatTotal(normais),
      extras50: formatTotal(extras50),
      extras70: formatTotal(extras70),
      extras100: formatTotal(extras100),
      faltas: formatTotal(faltas)
    };
  }, [espelhoData]);
  
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  
  const handleExportCSV = () => {
    if (!currentEmployee) return;
    
    const rows = espelhoData.map(row => ({
      day: String(row.dia),
      weekday: row.diaSemana,
      e1: row.e1,
      s1: row.s1,
      e2: row.e2,
      s2: row.s2,
      e3: row.e3,
      s3: row.s3,
      normais: row.horasNormais,
      faltas: row.horasFalta,
      ex50: row.horasExtras50,
      ex70: row.horasExtras70,
      ex100: row.horasExtras100
    }));
    
    exportEspelhoCSV(currentEmployee.id, selectedMonth, selectedYear, rows);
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
  
  // Verifica se já está assinado
  useEffect(() => {
    if (currentEmployee) {
      const assinatura = getAssinatura(currentEmployee.id, selectedYear, selectedMonth);
      setIsSigned(!!assinatura);
    }
  }, [currentEmployee, selectedMonth, selectedYear]);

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
            <Button onClick={handleExportCSV}>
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
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="demo">
                      <span className="flex items-center gap-2">
                        <User className="w-4 h-4" />
                        João Carlos da Silva (Demo)
                      </span>
                    </SelectItem>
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
                  <span>{currentEmployee?.nome}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium ml-6">Matrícula:</span>
                  <span>{currentEmployee?.matricula}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium ml-6">CPF:</span>
                  <span>{currentEmployee?.cpf}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium ml-6">PIS:</span>
                  <span>{currentEmployee?.pis_pasep}</span>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <Building2 className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">Empresa:</span>
                  <span>{company?.nome}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium ml-6">CNPJ:</span>
                  <span>{company?.cnpj}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">Departamento:</span>
                  <span>{currentEmployee?.departamento}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium ml-6">Função:</span>
                  <span>{currentEmployee?.funcao}</span>
                </div>
              </div>
            </div>
            
            <Separator />
            
            {/* Tabela do Espelho */}
            <div className="overflow-x-auto">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="w-10 text-center font-bold">Dia</TableHead>
                    <TableHead className="w-12 text-center font-bold">Sem</TableHead>
                    <TableHead className="w-14 text-center font-bold">Entrada</TableHead>
                    <TableHead className="w-14 text-center font-bold">Saída</TableHead>
                    <TableHead className="w-14 text-center font-bold">Entrada</TableHead>
                    <TableHead className="w-14 text-center font-bold">Saída</TableHead>
                    <TableHead className="w-14 text-center font-bold">Entrada</TableHead>
                    <TableHead className="w-14 text-center font-bold">Saída</TableHead>
                    <TableHead className="w-14 text-center font-bold bg-primary/10">Normais</TableHead>
                    <TableHead className="w-14 text-center font-bold bg-warning/10">Ex 50%</TableHead>
                    <TableHead className="w-14 text-center font-bold bg-warning/10">Ex 70%</TableHead>
                    <TableHead className="w-14 text-center font-bold bg-warning/10">Ex 100%</TableHead>
                    <TableHead className="w-14 text-center font-bold bg-destructive/10">Faltas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {espelhoData.map((row) => (
                    <TableRow 
                      key={row.dia}
                      className={cn(
                        row.isSunday && 'bg-destructive/5',
                        row.isSaturday && 'bg-warning/5'
                      )}
                    >
                      <TableCell className="text-center font-medium">{String(row.dia).padStart(2, '0')}</TableCell>
                      <TableCell className={cn(
                        "text-center font-medium",
                        row.isSunday && "text-destructive",
                        row.isSaturday && "text-warning-foreground"
                      )}>
                        {row.diaSemana}
                      </TableCell>
                      <TableCell className="text-center font-mono">{row.e1 || '-'}</TableCell>
                      <TableCell className="text-center font-mono">{row.s1 || '-'}</TableCell>
                      <TableCell className="text-center font-mono">{row.e2 || '-'}</TableCell>
                      <TableCell className="text-center font-mono">{row.s2 || '-'}</TableCell>
                      <TableCell className="text-center font-mono">{row.e3 || '-'}</TableCell>
                      <TableCell className="text-center font-mono">{row.s3 || '-'}</TableCell>
                      <TableCell className="text-center font-mono bg-primary/5">{row.horasNormais}</TableCell>
                      <TableCell className="text-center font-mono bg-warning/5">
                        {row.horasExtras50 !== '00:00' ? row.horasExtras50 : '-'}
                      </TableCell>
                      <TableCell className="text-center font-mono bg-warning/5">
                        {row.horasExtras70 !== '00:00' ? row.horasExtras70 : '-'}
                      </TableCell>
                      <TableCell className="text-center font-mono bg-warning/5">
                        {row.horasExtras100 !== '00:00' ? row.horasExtras100 : '-'}
                      </TableCell>
                      <TableCell className="text-center font-mono bg-destructive/5">
                        {row.horasFalta !== '00:00' ? row.horasFalta : '-'}
                      </TableCell>
                    </TableRow>
                  ))}
                  
                  {/* Totais */}
                  <TableRow className="bg-muted font-bold border-t-2">
                    <TableCell colSpan={8} className="text-right font-bold">TOTAIS:</TableCell>
                    <TableCell className="text-center font-mono bg-primary/10">{totais.normais}</TableCell>
                    <TableCell className="text-center font-mono bg-warning/10">{totais.extras50}</TableCell>
                    <TableCell className="text-center font-mono bg-warning/10">{totais.extras70}</TableCell>
                    <TableCell className="text-center font-mono bg-warning/10">{totais.extras100}</TableCell>
                    <TableCell className="text-center font-mono bg-destructive/10">{totais.faltas}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
            
            {/* Legenda e Observações */}
            <div className="mt-4 p-4 bg-muted/20 rounded-lg text-xs space-y-2">
              <div className="flex flex-wrap gap-4">
                <span><strong>Legenda:</strong></span>
                <span className="flex items-center gap-1">
                  <div className="w-3 h-3 bg-destructive/20 rounded" /> Domingo
                </span>
                <span className="flex items-center gap-1">
                  <div className="w-3 h-3 bg-warning/20 rounded" /> Sábado
                </span>
                <span><strong>Ex 50%:</strong> Horas Extras 50%</span>
                <span><strong>Ex 70%:</strong> Horas Extras 70%</span>
                <span><strong>Ex 100%:</strong> Horas Extras 100%</span>
              </div>
              <Separator className="my-2" />
              <p className="text-muted-foreground">
                Documento gerado conforme Portaria MTE 671/2021. As marcações apresentadas são inalteráveis após assinatura digital.
              </p>
            </div>
            
            {/* Área de Assinaturas (para impressão) */}
            <div className="mt-8 pt-8 border-t print:block hidden">
              <div className="grid grid-cols-2 gap-8">
                <div className="text-center">
                  <div className="border-t border-foreground pt-2 mt-16">
                    <p className="font-medium">{currentEmployee?.nome}</p>
                    <p className="text-xs text-muted-foreground">Funcionário</p>
                  </div>
                </div>
                <div className="text-center">
                  <div className="border-t border-foreground pt-2 mt-16">
                    <p className="font-medium">Responsável RH</p>
                    <p className="text-xs text-muted-foreground">Empregador</p>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      
      {/* Dialog de Assinatura Digital */}
      {currentEmployee && (
        <AssinaturaDigital
          open={showSignDialog}
          onOpenChange={setShowSignDialog}
          employeeId={currentEmployee.id}
          employeeName={currentEmployee.nome}
          mes={selectedMonth}
          ano={selectedYear}
          espelhoData={JSON.stringify(espelhoData)}
          onSign={handleSign}
        />
      )}
    </AppLayout>
  );
}
