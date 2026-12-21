import { safeBrandImage } from '@/services/brandImage';
import { toast as exportToast } from 'sonner';
const reportExportError = (cause: unknown) => exportToast.error(cause instanceof Error ? cause.message : 'Exportação não realizada.');
import { requireCommercialFeature } from '@/services/commercialAccessService';
import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Printer, Download, User, CheckCircle2, LockKeyhole } from 'lucide-react';
import { getEmployees, getCompanies } from '@/services/databaseService';
import { generateTimecard, TimecardResult } from '@/services/timecardService';
import { timecardReportNotes } from '@/services/timecardReport';
import { Employee, Company } from '@/types';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { exportEspelhoCSV } from '@/services/exportService';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { getPeriodClosureStatus } from '@/services/periodClosureService';
import { useOrganization } from '@/contexts/OrganizationContext';
import { HourBankSummary } from '@/components/ponto/HourBankSummary';


export default function Espelho() {
  const { activeOrganizationId } = useOrganization();
  return <EspelhoOrganizacao key={activeOrganizationId || ''} />;
}

function EspelhoOrganizacao() {
  const { activeOrganizationId, canManage } = useOrganization();
  const location = useLocation();
  const requestedEmployeeId = (location.state as { employeeId?: string } | null)?.employeeId;
  const [selectedEmployee, setSelectedEmployee] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [isClosed, setIsClosed] = useState<boolean | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [timecard, setTimecard] = useState<TimecardResult | null>(null);
  const [timecardError, setTimecardError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const { config: systemConfig } = useSystemConfig();
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    if (requestedEmployeeId) {
      setSelectedEmployee('');
      setTimecard(null);
    }
    const load = async () => {
      const [emps, comps] = await Promise.all([getEmployees(), getCompanies()]);
      if (cancelled) return;
      setEmployees(emps);
      setCompanies(comps);
      if (requestedEmployeeId && !emps.some((employee) => employee.id === requestedEmployeeId)) {
        setTimecardError('Funcionário não encontrado na organização atual. Selecione um funcionário.');
      } else if (emps.length > 0) {
        setTimecardError('');
        setSelectedEmployee((current) => requestedEmployeeId || (emps.some(employee => employee.id === current) ? current : emps[0].id));
      }
      setLoading(false);
    };
    void load().catch(() => {
      if (!cancelled) {
        setLoadError('Não foi possível carregar funcionários e empresas. Tente novamente.');
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [requestedEmployeeId, location.key]);
  
  useEffect(() => {
    if (!selectedEmployee) return;
    let cancelled = false;
    setTimecard(null);
    setTimecardError('');
    generateTimecard(selectedEmployee, selectedYear, selectedMonth)
      .then((result) => { if (!cancelled) setTimecard(result); })
      .catch((cause: unknown) => {
        if (!cancelled) setTimecardError(cause instanceof Error ? cause.message : 'Não foi possível carregar o espelho.');
      });
    return () => { cancelled = true; };
  }, [selectedEmployee, selectedMonth, selectedYear]);

  const currentEmployee = employees.find(e => e.id === selectedEmployee);
  const company = companies.find(c => c.id === currentEmployee?.empresa_id);

  useEffect(() => {
    let cancelled = false;
    setIsClosed(null);
    if (!company?.id) return;
    getPeriodClosureStatus(company.id, selectedYear, selectedMonth)
      .then((closures) => { if (!cancelled) setIsClosed(closures.some((closure) => closure.status === 'closed')); })
      .catch(() => { if (!cancelled) setIsClosed(null); });
    return () => { cancelled = true; };
  }, [company?.id, selectedMonth, selectedYear]);

  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const formatDateWithWeekday = (dateStr: string) => {
    const date = new Date(dateStr + 'T12:00:00');
    const day = format(date, 'dd/MM/yyyy', { locale: ptBR });
    const weekday = format(date, 'EEE', { locale: ptBR });
    const weekdayCapitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    return `${day} - ${weekdayCapitalized}`;
  };
  
  const handleExportCSV = async () => {
    try {
      await requireCommercialFeature('exportacao');
    if (!timecard) return;
    const rows = timecard.rows;
    await exportEspelhoCSV(selectedEmployee, selectedMonth, selectedYear, rows);
    } catch (cause) { reportExportError(cause); }
  };
  
  if (loading || loadError || employees.length === 0) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div><h1 className="text-2xl font-bold text-foreground">Espelho de Jornada</h1><p className="text-muted-foreground text-sm">Documento para conferência e fechamento interno</p></div>
          </div>
          <Card><CardContent className="py-12"><div className="text-center text-muted-foreground"><User className="w-16 h-16 mx-auto mb-4 opacity-20" />{loadError ? <p role="alert" className="text-destructive">{loadError}</p> : <p className="text-lg font-medium">{loading ? 'Carregando...' : 'Nenhum funcionário cadastrado'}</p>}</div></CardContent></Card>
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
          <div><h1 className="text-2xl font-bold text-foreground">Espelho de Jornada</h1><p className="text-muted-foreground text-sm">Documento para conferência e fechamento interno</p></div>
          <div className="flex items-center gap-2">
            {isClosed === null ? <Badge variant="outline">Estado do fechamento indisponível</Badge> : isClosed ? (
              <Badge variant="outline" className="bg-success/10 text-success border-success"><CheckCircle2 className="w-3 h-3 mr-1" />Período fechado</Badge>
            ) : (
              <Badge variant="outline"><LockKeyhole className="w-3 h-3 mr-1" />Prévia não fechada</Badge>
            )}
            <Button variant="outline" onClick={() => void requireCommercialFeature('exportacao').then(() => window.print()).catch(reportExportError)}><Printer className="w-4 h-4 mr-2" />Imprimir</Button>
            <Button onClick={handleExportCSV} disabled={!timecard}><Download className="w-4 h-4 mr-2" />Exportar CSV</Button>
          </div>
        </div>

        <Card className="print:hidden">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4 items-end [&>div]:min-w-0">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Funcionário</label>
                <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                  <SelectTrigger className="w-full min-w-0 sm:w-[280px]"><SelectValue placeholder="Selecione um funcionário" /></SelectTrigger>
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
                  <SelectContent>{Array.from({ length: Math.max(1, new Date().getFullYear() + 2 - 2023) }, (_, i) => 2023 + i).map(ano => (<SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>))}</SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {timecardError && <div role="alert" className="text-destructive">{timecardError}</div>}
        {timecard && (
          <div className="bg-white text-black p-6 rounded-lg shadow-sm border print:shadow-none print:border-none print:p-4">
            {isClosed && <p role="note" className="mb-4 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">Este espelho é recalculado com os dados atuais e pode divergir do fechamento arquivado. Confira o fechamento antes de usá-lo na folha.</p>}
            <div className="flex items-start justify-between border-b-2 border-black pb-3 mb-4">
              <div className="flex items-center gap-4">
                {(safeBrandImage(company?.logotipo_base64) || systemConfig.logo) ? (<img src={safeBrandImage(company?.logotipo_base64) || systemConfig.logo!} alt={`Logo ${company?.nome}`} className="w-16 h-16 object-contain rounded border" />) : (<div className="w-16 h-16 bg-muted flex items-center justify-center rounded border"><span className="text-xs text-muted-foreground font-bold">LOGO</span></div>)}
                <div><h1 className="text-xl font-bold uppercase tracking-wide">CARTÃO PONTO</h1><p className="text-sm text-muted-foreground">{timecard.employee.departamento || 'DEPARTAMENTO'}</p></div>
              </div>
              <div className="text-right text-xs">
                <p className="font-semibold">Período: {startDate} até {endDate}</p>
                <p className="text-muted-foreground">Sistema de Ponto Eletrônico</p>
                {isClosed && (<Badge className="bg-success text-success-foreground mt-1"><CheckCircle2 className="w-3 h-3 mr-1" />Período Fechado</Badge>)}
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
                    <th className="py-1.5 px-2 text-center font-bold border-r">ENT.3</th><th className="py-1.5 px-2 text-center font-bold border-r">SAÍ.3</th><th className="py-1.5 px-2 text-center font-bold border-r bg-primary/10">NORMAIS</th>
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
                    const notes = timecardReportNotes(row);
                    const renderTimeCell = (time: string | undefined) => {
                      if (isFolga && !time) return <span className="text-olive-700 font-medium">Folga</span>;
                      if (isHoliday && !time) return <span className="text-red-600 font-medium">Feriado</span>;
                      return time || '';
                    };
                    return (
                      <tr key={row.dateObj} className={cn("border-b border-muted hover:bg-muted/20", hasJustificativa && "bg-purple-50", !hasJustificativa && isSunday && "bg-amber-50", !hasJustificativa && isSaturday && !isFolga && "bg-blue-50", !hasJustificativa && isFolga && !isHoliday && "bg-olive-50", !hasJustificativa && isHoliday && "bg-red-50")}>
                        <td className={cn("py-1 px-2 border-r whitespace-nowrap", isSunday && "text-red-600 font-semibold", isSaturday && "text-blue-600")}>{formatDateWithWeekday(row.dateObj)}{notes.map((note) => <div className="text-red-700 whitespace-normal" key={note}>{note}</div>)}{row.additionalPunches?.length ? <div>Demais marcações: {row.additionalPunches.join(' · ')}</div> : null}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.e1)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.s1)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.e2)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.s2)}</td>
                        <td className="py-1 px-2 text-center border-r">{renderTimeCell(row.e3)}</td><td className="py-1 px-2 text-center border-r">{renderTimeCell(row.s3)}</td><td className="py-1 px-2 text-center border-r font-medium bg-primary/5">{row.normais || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-red-700 bg-red-50">{row.ex100 || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-orange-700 bg-orange-50">{row.ex70 || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-yellow-700 bg-yellow-50">{row.ex50 || ''}</td>
                        <td className="py-1 px-2 text-center border-r text-destructive bg-destructive/5">{row.faltas || ''}</td>
                        <td className="py-1 px-2 text-center">{isFolga ? '✓' : ''}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-muted/80 border-y-2 border-black font-bold espelho-totals-row">
                    <td className="py-2 px-2 border-r">TOTAIS</td>
                    <td className="py-2 px-2 text-center border-r" colSpan={6}></td>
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

            {canManage && activeOrganizationId && currentEmployee && <HourBankSummary
              key={[activeOrganizationId, currentEmployee.id, selectedYear, selectedMonth].join('/')}
              scope={{ organizationId: activeOrganizationId, companyId: currentEmployee.empresa_id,
                employeeId: currentEmployee.id, startsOn: selectedYear + '-' + String(selectedMonth).padStart(2, '0') + '-01',
                endsOn: selectedYear + '-' + String(selectedMonth).padStart(2, '0') + '-' + String(lastDay).padStart(2, '0') }} />}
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

    </AppLayout>
  );
}
