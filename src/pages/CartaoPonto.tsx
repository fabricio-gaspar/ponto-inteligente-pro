import React, { useState, useEffect, useMemo } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  ChevronLeft,
  ChevronRight,
  Printer,
  Download,
  Calendar,
  PenTool,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  getEmployees,
  getPunchesByEmployee,
  getHolidays,
  getScheduleById,
  getEscalaMensal,
  getAssinatura,
  createAssinatura,
} from '@/services/databaseService';
import { Employee, Punch, Holiday, CalculatedRow, isScheduleWeekConfig, isScheduleMonthlyConfig } from '@/types';
import { calculateRow, calculateSummary, toMins } from '@/services/calculationEngine';
import { exportEspelhoCSV } from '@/services/exportService';
import { AssinaturaDigital } from '@/components/ponto/AssinaturaDigital';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function CartaoPonto() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [punches, setPunches] = useState<Punch[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [showAssinatura, setShowAssinatura] = useState(false);
  const [assinaturaExistente, setAssinaturaExistente] = useState<{ hash: string; timestamp: string } | null>(null);
  const { toast } = useToast();

  const currentMonth = format(currentDate, 'yyyy-MM');
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);

  useEffect(() => {
    const emps = getEmployees();
    setEmployees(emps);
    if (emps.length > 0 && !selectedEmployeeId) {
      setSelectedEmployeeId(emps[0].id);
    }
    setHolidays(getHolidays(currentDate.getFullYear()));
  }, []);

  useEffect(() => {
    if (selectedEmployeeId) {
      const monthPunches = getPunchesByEmployee(
        selectedEmployeeId,
        format(monthStart, 'yyyy-MM-dd'),
        format(monthEnd, 'yyyy-MM-dd')
      );
      setPunches(monthPunches);
      
      // Verificar assinatura existente
      const assinatura = getAssinatura(
        selectedEmployeeId,
        currentDate.getFullYear(),
        currentDate.getMonth() + 1
      );
      setAssinaturaExistente(assinatura ? { hash: assinatura.hash, timestamp: assinatura.timestamp } : null);
    }
  }, [selectedEmployeeId, currentMonth]);

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  // Gerar grid do mês
  const gridRows = useMemo(() => {
    if (!selectedEmployee) return [];

    const schedule = getScheduleById(selectedEmployee.horario_id);
    
    // Verificar se é horário mensal
    if (schedule && isScheduleMonthlyConfig(schedule.config)) {
      // Lógica para horário mensal
      const monthlyConfig = schedule.config;
      const escalaMensal = getEscalaMensal(
        selectedEmployee.id,
        currentDate.getFullYear(),
        currentDate.getMonth() + 1
      );
      
      const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
      
      return days.map((day, index) => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const weekday = getDay(day);
        const dayPunches = punches
          .filter((p) => p.timestamp.startsWith(dateStr))
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

        const holiday = holidays.find((h) => h.data === dateStr);
        
        // Buscar tipo de dia da escala mensal
        const tipoId = escalaMensal?.dias?.[index] || monthlyConfig.escala_padrao?.[index];
        const tipoDia = monthlyConfig.tipos_dia?.find(t => t.id === tipoId);
        
        const isFolga = tipoDia?.is_folga || !!holiday;
        const isDomingo = weekday === 0;
        const isSabado = weekday === 6;
        const cargaDiaria = tipoDia?.carga ? toMins(tipoDia.carga) : 0;

        const getTime = (idx: number) => {
          if (dayPunches[idx]) {
            return format(parseISO(dayPunches[idx].timestamp), 'HH:mm');
          }
          return '';
        };

        const row = {
          dateObj: dateStr,
          day: format(day, 'dd'),
          weekday: DIAS_SEMANA[weekday],
          e1: getTime(0),
          s1: getTime(1),
          e2: getTime(2),
          s2: getTime(3),
          e3: getTime(4),
          s3: getTime(5),
          folga: isFolga,
          isSpecialDay: isDomingo || !!holiday,
          specialDayName: holiday?.descricao,
        };

        const tipoExtra = isDomingo || holiday ? 'DOMINGO' : isSabado ? 'SABADO' : isFolga ? 'FOLGA' : 'UTIL';

        return calculateRow(row, cargaDiaria, tipoExtra);
      });
    }
    
    // Lógica para horário semanal (original)
    const getDiasTrabalho = () => {
      if (!schedule || !isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return [1, 2, 3, 4, 5];
      return schedule.config.dias.filter(d => !d.is_extra).map(d => d.dia);
    };
    const getCargaDiariaMinutos = () => {
      if (!schedule || !isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return 480;
      const primeiroDiaTrabalho = schedule.config.dias.find(d => !d.is_extra);
      if (!primeiroDiaTrabalho?.carga) return 480;
      const [h, m] = primeiroDiaTrabalho.carga.split(':').map(Number);
      return (h * 60) + (m || 0);
    };
    const cargaDiaria = getCargaDiariaMinutos();
    const diasTrabalho = getDiasTrabalho();

    const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

    return days.map((day) => {
      const dateStr = format(day, 'yyyy-MM-dd');
      const weekday = getDay(day);
      const dayPunches = punches
        .filter((p) => p.timestamp.startsWith(dateStr))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

      const holiday = holidays.find((h) => h.data === dateStr);
      const isFolga = !diasTrabalho.includes(weekday);
      const isDomingo = weekday === 0;
      const isSabado = weekday === 6;

      const getTime = (index: number) => {
        if (dayPunches[index]) {
          return format(parseISO(dayPunches[index].timestamp), 'HH:mm');
        }
        return '';
      };

      const row = {
        dateObj: dateStr,
        day: format(day, 'dd'),
        weekday: DIAS_SEMANA[weekday],
        e1: getTime(0),
        s1: getTime(1),
        e2: getTime(2),
        s2: getTime(3),
        e3: getTime(4),
        s3: getTime(5),
        folga: isFolga || !!holiday,
        isSpecialDay: isDomingo || !!holiday,
        specialDayName: holiday?.descricao,
      };

      const tipoExtra = isDomingo || holiday ? 'DOMINGO' : isSabado ? 'SABADO' : isFolga ? 'FOLGA' : 'UTIL';

      return calculateRow(row, cargaDiaria, tipoExtra);
    });
  }, [selectedEmployee, punches, holidays, currentMonth]);

  const summary = useMemo(() => calculateSummary(gridRows), [gridRows]);

  const goToPreviousMonth = () => {
    setCurrentDate((prev) => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() - 1);
      return newDate;
    });
  };

  const goToNextMonth = () => {
    setCurrentDate((prev) => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() + 1);
      return newDate;
    });
  };

  const handleExportCSV = () => {
    if (!selectedEmployeeId) return;
    exportEspelhoCSV(
      selectedEmployeeId,
      currentDate.getMonth() + 1,
      currentDate.getFullYear(),
      gridRows
    );
    toast({
      title: 'Exportado',
      description: 'Espelho exportado com sucesso.',
    });
  };

  const handleSign = (hash: string, assinaturaBase64?: string) => {
    if (!selectedEmployeeId) return;
    
    createAssinatura({
      employee_id: selectedEmployeeId,
      ano: currentDate.getFullYear(),
      mes: currentDate.getMonth() + 1,
      hash,
      assinatura_base64: assinaturaBase64,
    });
    
    setAssinaturaExistente({ hash, timestamp: new Date().toISOString() });
    
    toast({
      title: 'Espelho Assinado',
      description: 'O espelho de ponto foi assinado digitalmente.',
    });
  };

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Cartão Ponto</h1>
            <p className="text-muted-foreground">
              Espelho de marcações e cálculos de horas
            </p>
          </div>
          <div className="flex items-center gap-2">
            {assinaturaExistente ? (
              <Badge variant="outline" className="bg-success/10 text-success border-success/30">
                <CheckCircle2 className="w-3 h-3 mr-1" />
                Assinado em {format(parseISO(assinaturaExistente.timestamp), 'dd/MM/yyyy')}
              </Badge>
            ) : (
              <Button 
                variant="default" 
                size="sm"
                onClick={() => setShowAssinatura(true)}
                disabled={!selectedEmployeeId}
              >
                <PenTool className="w-4 h-4 mr-2" />
                Assinar Espelho
              </Button>
            )}
            <Button variant="outline" size="sm">
              <Printer className="w-4 h-4 mr-2" />
              Imprimir
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportCSV}>
              <Download className="w-4 h-4 mr-2" />
              Exportar CSV
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-4">
              <div className="flex-1 max-w-xs">
                <Select
                  value={selectedEmployeeId}
                  onValueChange={setSelectedEmployeeId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o funcionário" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.nome} ({emp.matricula})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" onClick={goToPreviousMonth}>
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <div className="flex items-center gap-2 px-3 py-1.5 bg-muted rounded-md min-w-[180px] justify-center">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium capitalize">
                    {format(currentDate, 'MMMM yyyy', { locale: ptBR })}
                  </span>
                </div>
                <Button variant="outline" size="icon" onClick={goToNextMonth}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              Espelho de Ponto
              {selectedEmployee && (
                <Badge variant="outline">
                  {selectedEmployee.nome} - Mat: {selectedEmployee.matricula}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="timecard-table">
                <thead>
                  <tr>
                    <th className="w-[50px]">Dia</th>
                    <th className="w-[50px]">Sem</th>
                    <th className="timecard-col-time">E1</th>
                    <th className="timecard-col-time">S1</th>
                    <th className="timecard-col-time">E2</th>
                    <th className="timecard-col-time">S2</th>
                    <th className="timecard-col-time">E3</th>
                    <th className="timecard-col-time">S3</th>
                    <th className="timecard-col-hours">Normais</th>
                    <th className="timecard-col-hours">Faltas</th>
                    <th className="timecard-col-hours timecard-extra-50">Ex50%</th>
                    <th className="timecard-col-hours timecard-extra-70">Ex70%</th>
                    <th className="timecard-col-hours timecard-extra-100">Ex100%</th>
                  </tr>
                </thead>
                <tbody>
                  {gridRows.map((row) => (
                    <tr
                      key={row.dateObj}
                      className={cn(
                        row.weekday === 'Dom' && 'timecard-sunday',
                        row.weekday === 'Sáb' && 'timecard-saturday',
                        row.isSpecialDay && row.weekday !== 'Dom' && 'timecard-holiday'
                      )}
                    >
                      <td className="font-medium">{row.day}</td>
                      <td className="text-muted-foreground">{row.weekday}</td>
                      <td>{row.e1 || '-'}</td>
                      <td>{row.s1 || '-'}</td>
                      <td>{row.e2 || '-'}</td>
                      <td>{row.s2 || '-'}</td>
                      <td>{row.e3 || '-'}</td>
                      <td>{row.s3 || '-'}</td>
                      <td className={row.normais !== '00:00' ? 'font-medium' : 'text-muted-foreground'}>
                        {row.normais}
                      </td>
                      <td className={row.faltas !== '00:00' ? 'text-destructive font-medium' : 'text-muted-foreground'}>
                        {row.faltas}
                      </td>
                      <td className={cn('timecard-extra-50', row.ex50 !== '00:00' && 'font-medium')}>
                        {row.ex50}
                      </td>
                      <td className={cn('timecard-extra-70', row.ex70 !== '00:00' && 'font-medium')}>
                        {row.ex70}
                      </td>
                      <td className={cn('timecard-extra-100', row.ex100 !== '00:00' && 'font-medium')}>
                        {row.ex100}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-bold bg-muted/50">
                    <td colSpan={8} className="text-right pr-4">TOTAIS</td>
                    <td>{summary.normais}</td>
                    <td className="text-destructive">{summary.faltas}</td>
                    <td className="timecard-extra-50">{summary.ex50}</td>
                    <td className="timecard-extra-70">{summary.ex70}</td>
                    <td className="timecard-extra-100">{summary.ex100}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">Horas Normais</p>
              <p className="text-2xl font-bold">{summary.normais}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">Faltas</p>
              <p className="text-2xl font-bold text-destructive">{summary.faltas}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">Extras 50%</p>
              <p className="text-2xl font-bold text-primary">{summary.ex50}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">Extras 70%</p>
              <p className="text-2xl font-bold text-primary">{summary.ex70}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-sm text-muted-foreground">Extras 100%</p>
              <p className="text-2xl font-bold text-primary">{summary.ex100}</p>
            </CardContent>
          </Card>
        </div>
      </div>
      
      {/* Modal de Assinatura Digital */}
      <AssinaturaDigital
        open={showAssinatura}
        onOpenChange={setShowAssinatura}
        employeeId={selectedEmployeeId}
        employeeName={selectedEmployee?.nome || ''}
        mes={currentDate.getMonth() + 1}
        ano={currentDate.getFullYear()}
        espelhoData={JSON.stringify({ rows: gridRows, summary })}
        onSign={handleSign}
      />
    </AppLayout>
  );
}
