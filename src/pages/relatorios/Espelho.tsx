import React, { useState, useMemo, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Printer, Download, User, CheckCircle2, PenTool } from 'lucide-react';
import { getEmployees, getCompanies, getAssinatura, createAssinatura } from '@/services/databaseService';
import { generateTimecard, TimecardResult } from '@/services/timecardService';
import { Employee, Company } from '@/types';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { AssinaturaDigital } from '@/components/ponto/AssinaturaDigital';
import { exportEspelhoCSV } from '@/services/exportService';
import { useSystemConfig } from '@/hooks/useSystemConfig';

const JUSTIFICATIVA_LABELS: Record<string, string> = {
  FERIAS: 'Férias',
  ATESTADO: 'Atestado',
  AFASTAMENTO: 'Afastado',
  LICENCA: 'Licença',
  FOLGA: 'Folga',
};

export default function Espelho() {
  const [selectedEmployee, setSelectedEmployee] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [showSignDialog, setShowSignDialog] = useState(false);
  const [isSigned, setIsSigned] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [timecard, setTimecard] = useState<TimecardResult | null>(null);
  const [loading, setLoading] = useState(true);
  const { config: systemConfig } = useSystemConfig();
  useEffect(() => {
    const load = async () => {
      const [emps, comps] = await Promise.all([getEmployees(), getCompanies()]);
      setEmployees(emps);
      setCompanies(comps);
      if (emps.length > 0 && !selectedEmployee) {
        setSelectedEmployee(emps[0].id);
      }
      setLoading(false);
    };
    load();
  }, []);
  
  useEffect(() => {
    if (!selectedEmployee) return;
    const loadTimecard = async () => {
      const tc = await generateTimecard(selectedEmployee, selectedYear, selectedMonth);
      setTimecard(tc);
      const assinatura = await getAssinatura(selectedEmployee, selectedYear, selectedMonth);
      setIsSigned(!!assinatura);
    };
    loadTimecard();
  }, [selectedEmployee, selectedMonth, selectedYear]);
  
  const currentEmployee = employees.find(e => e.id === selectedEmployee);
  const company = companies.find(c => c.id === currentEmployee?.empresa_id) || companies[0];
  
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const formatDateWithWeekday = (dateStr: string) => {
    const date = new Date(dateStr + 'T12:00:00');
    const day = format(date, 'dd/MM/yyyy', { locale: ptBR });
    const weekday = format(date, 'EEE', { locale: ptBR });
    const weekdayCapitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    return `${day} - ${weekdayCapitalized}`;
  };
  
  const handleExportCSV = () => {
    if (!timecard) return;
    const rows = timecard.rows.map(row => ({
      day: row.day, weekday: row.weekday,
      tipo: row.tipoDia?.sigla || (row.folga ? 'F' : 'D'),
      e1: row.folga && !row.e1 ? 'Folga' : row.e1,
      s1: row.folga && !row.s1 ? 'Folga' : row.s1,
      e2: row.folga && !row.e2 ? 'Folga' : row.e2,
      s2: row.folga && !row.s2 ? 'Folga' : row.s2,
      e3: row.folga && !row.e3 ? 'Folga' : row.e3,
      s3: row.folga && !row.s3 ? 'Folga' : row.s3,
      normais: row.normais, faltas: row.faltas,
      ex50: row.ex50, ex70: row.ex70, ex100: row.ex100,
    }));
    exportEspelhoCSV(selectedEmployee, selectedMonth, selectedYear, rows);
  };
  
  const handleSign = async (hash: string, assinaturaBase64?: string) => {
    if (!currentEmployee) return;
    await createAssinatura({ employee_id: currentEmployee.id, ano: selectedYear, mes: selectedMonth, hash, assinatura_base64: assinaturaBase64 });
    setIsSigned(true);
  };

  if (loading || employees.length === 0) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div><h1 className="text-2xl font-bold text-foreground">Espelho de Ponto</h1><p className="text-muted-foreground text-sm">Relatório oficial conforme Portaria 671/MTE</p></div>
          </div>
          <Card><CardContent className="py-12"><div className="text-center text-muted-foreground"><User className="w-16 h-16 mx-auto mb-4 opacity-20" /><p className="text-lg font-medium">{loading ? 'Carregando...' : 'Nenhum funcionário cadastrado'}</p></div></CardContent></Card>
        </div>
      </AppLayout>
    );
  }

  const startDate = `01/${String(selectedMonth).padStart(2, '0')}/${selectedYear}`;
  const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
  const endDate = `${lastDay}/${String(selectedMonth).padStart(2, '0')}/${selectedYear}`;

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between print:hidden">
          <div><h1 className="text-2xl font-bold text-foreground">Espelho de Ponto</h1><p className="text-muted-foreground text-sm">Relatório oficial conforme Portaria 671/MTE</p></div>
          <div className="flex items-center gap-2">
            {isSigned ? (
              <Badge variant="outline" className="bg-success/10 text-success border-success"><CheckCircle2 className="w-3 h-3 mr-1" />Assinado</Badge>
            ) : (
              <Button variant="outline" onClick={() => setShowSignDialog(true)}><PenTool className="w-4 h-4 mr-2" />Assinar</Button>
            )}
            <Button variant="outline" onClick={() => window.print()}><Printer className="w-4 h-4 mr-2" />Imprimir</Button>
            <Button onClick={handleExportCSV} disabled={!timecard}><Download className="w-4 h-4 mr-2" />Exportar CSV</Button>
          </div>
        </div>

        <Card className="print:hidden">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Funcionário</label>
                <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                  <SelectTrigger className="w-[280px]"><SelectValue placeholder="Selecione um funcionário" /></SelectTrigger>
                  <SelectContent>{employees.map(emp => (<SelectItem key={emp.id} value={emp.id}><span className="flex items-center gap-2"><User className="w-4 h-4" />{emp.nome}</span></SelectItem>))}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Mês</label>
                <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
                  <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{meses.map((mes, i) => (<SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>))}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Ano</label>
                <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
                  <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{[2023, 2024, 2025, 2026].map(ano => (<SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>))}</SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {timecard && (
          <div className="bg-white text-black p-6 rounded-lg shadow-sm border print:shadow-none print:border-none print:p-4">
            <div className="flex items-start justify-between border-b-2 border-black pb-3 mb-4">
              <div className="flex items-center gap-4">
                {(company?.logotipo_base64 || systemConfig.logo) ? (<img src={company?.logotipo_base64 || systemConfig.logo!} alt={`Logo ${company?.nome}`} className="w-16 h-16 object-contain rounded border" />) : (<div className="w-16 h-16 bg-muted flex items-center justify-center rounded border"><span className="text-xs text-muted-foreground font-bold">LOGO</span></div>)}
                <div><h1 className="text-xl font-bold uppercase tracking-wide">CARTÃO PONTO</h1><p className="text-sm text-muted-foreground">{timecard.employee.departamento || 'DEPARTAMENTO'}</p></div>
              </div>
              <div className="text-right text-xs">
                <p className="font-semibold">Período: {startDate} até {endDate}</p>
                <p className="text-muted-foreground">Sistema de Ponto Eletrônico</p>
                {isSigned && (<Badge className="bg-success text-success-foreground mt-1"><CheckCircle2 className="w-3 h-3 mr-1" />Documento Assinado</Badge>)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm mb-4 border-b pb-3">
              <div className="space-y-1">
                <div className="flex"><span className="font-bold w-28 shrink-0">EMPRESA:</span><span className="uppercase">{company?.nome || '-'}</span></div>
                <div className="flex"><span className="font-bold w-28 shrink-0">CNPJ:</span><span>{company?.cnpj || '-'}</span></div>
                <div className="flex"><span className="font-bold w-28 shrink-0">INSCRIÇÃO:</span><span>{company?.inscricao || 'ISENTO'}</span></div>
                <div className="flex"><span className="font-bold w-28 shrink-0">DEPARTAMENTO:</span><span className="uppercase">{timecard.employee.departamento || '-'}</span></div>
              </div>
              <div className="space-y-1">
                <div className="flex"><span className="font-bold w-24 shrink-0">FUNÇÃO:</span><span className="uppercase">{timecard.employee.funcao || '-'}</span></div>
                <div className="flex"><span className="font-bold w-24 shrink-0">NOME:</span><span className="uppercase font-semibold">{timecard.employee.nome}</span></div>
                <div className="flex"><span className="font-bold w-24 shrink-0">ADMISSÃO:</span><span>{timecard.employee.data_admissao ? format(new Date(timecard.employee.data_admissao), 'dd/MM/yyyy') : '-'}</span></div>
                <div className="flex gap-6">
                  <div className="flex"><span className="font-bold w-24 shrink-0">CPF:</span><span>{timecard.employee.cpf || '-'}</span></div>
                  <div className="flex"><span className="font-bold shrink-0">C.T.P.S.: </span><span className="ml-1">{timecard.employee.ctps || '-'}</span></div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/80 border-y-2 border-black">
                    <th className="py-1.5 px-2 text-left font-bold border-r">DIA</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r">ENT.1</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r">SAÍ.1</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r">ENT.2</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r">SAÍ.2</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r bg-primary/10">NORMAIS</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r bg-red-100">EX100%</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r bg-orange-100">EX70%</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r bg-yellow-100">EX50%</th>
                    <th className="py-1.5 px-2 text-center font-bold border-r bg-destructive/10">FALTAS</th>
                    <th className="py-1.5 px-2 text-center font-bold">FOLGA</th>
                  </tr>
                </thead>
                <tbody>
                  {timecard.rows.map((row) => {
                    const isSunday = row.dayOfWeek === 0;
                    const isSaturday = row.dayOfWeek === 6;
                    const isFolga = row.folga;
                    const isHoliday = !!row.holiday;
                    const hasJustificativa = !!row.justificativa;
                    const justLabel = hasJustificativa ? (JUSTIFICATIVA_LABELS[row.justificativa!.tipo] || row.justificativa!.tipo) : '';
                    const renderTimeCell = (time: string | undefined) => {
                      if (hasJustificativa) return <span className="text-purple-700 font-medium">{justLabel}</span>;
                      if (isFolga && !time) return <span className="text-olive-700 font-medium">Folga</span>;
                      if (isHoliday && !time) return <span className="text-red-600 font-medium">Feriado</span>;
                      return time || '';
                    };
                    return (
                      <tr key={row.dateObj} className={cn("border-b border-muted hover:bg-muted/20", hasJustificativa && "bg-purple-50", !hasJustificativa && isSunday && "bg-amber-50", !hasJustificativa && isSaturday && !isFolga && "bg-blue-50", !hasJustificativa && isFolga && !isHoliday && "bg-olive-50", !hasJustificativa && isHoliday && "bg-red-50")}>
                        <td className={cn("py-1 px-2 border-r whitespace-nowrap", isSunday && "text-red-600 font-semibold", isSaturday && "text-blue-600")}>{formatDateWithWeekday(row.dateObj)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.e1)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.s1)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.e2)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.s2)}</td>
                        <td className="py-1 px-2 text-center border-r font-medium bg-primary/5">{hasJustificativa ? '' : (row.normais || '')}</td>
                        <td className="py-1 px-2 text-center border-r text-red-700 bg-red-50">{row.ex100 || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-orange-700 bg-orange-50">{row.ex70 || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-yellow-700 bg-yellow-50">{row.ex50 || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-destructive bg-destructive/5">{hasJustificativa ? '' : (row.faltas || '')}</td>
                        <td className="py-1 px-2 text-center">{isFolga ? '✓' : ''}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-muted/80 border-y-2 border-black font-bold espelho-totals-row">
                    <td className="py-2 px-2 border-r">TOTAIS</td>
                    <td className="py-2 px-2 text-center border-r" colSpan={4}></td>
                    <td className="py-2 px-2 text-center border-r bg-primary/10">{timecard.summary.normais}</td>
                    <td className="py-2 px-2 text-center border-r text-red-700 bg-red-100">{timecard.summary.ex100}</td>
                    <td className="py-2 px-2 text-center border-r text-orange-700 bg-orange-100">{timecard.summary.ex70}</td>
                    <td className="py-2 px-2 text-center border-r text-yellow-700 bg-yellow-100">{timecard.summary.ex50}</td>
                    <td className="py-2 px-2 text-center border-r text-destructive bg-destructive/10">{timecard.summary.faltas}</td>
                    <td className="py-2 px-2 text-center">-</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-6 pt-4 border-t-2 border-black">
              <div className="grid grid-cols-2 gap-8 text-sm">
                <div className="space-y-6">
                  <div className="border-b border-black pb-1"><p className="text-xs text-muted-foreground">Assinatura do Funcionário</p></div>
                  <p className="text-xs font-medium">{timecard.employee.nome}</p>
                </div>
                <div className="space-y-6">
                  <div className="border-b border-black pb-1"><p className="text-xs text-muted-foreground">Assinatura do Responsável</p></div>
                  <p className="text-xs font-medium">{company?.responsavel_nome || 'Responsável'}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {showSignDialog && timecard && (
        <AssinaturaDigital
          open={showSignDialog}
          onOpenChange={setShowSignDialog}
          employeeId={selectedEmployee}
          employeeName={timecard.employee.nome}
          mes={selectedMonth}
          ano={selectedYear}
          espelhoData={JSON.stringify(timecard.rows)}
          onSign={async (hash, assinaturaBase64) => {
            await handleSign(hash, assinaturaBase64);
          }}
        />
      )}
    </AppLayout>
  );
}
