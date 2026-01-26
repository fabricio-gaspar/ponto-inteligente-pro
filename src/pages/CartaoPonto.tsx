import React, { useState, useEffect, useMemo } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ChevronLeft,
  ChevronRight,
  Save,
  Settings,
  Filter,
  Search,
  Users,
  Grid3X3,
  Pencil,
  Calendar as CalendarIcon,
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

interface TimeCardRow {
  dateObj: string;
  day: string;
  weekday: string;
  dayOfWeek: number;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3: string;
  s3: string;
  folga: boolean;
  isSpecialDay: boolean;
  specialDayName?: string;
  // Flags
  almocoLivre: boolean;
  compensado: boolean;
  neutro: boolean;
  isFolga: boolean;
  refeicao: boolean;
  // Editado
  e1Edited: boolean;
  s1Edited: boolean;
  e2Edited: boolean;
  s2Edited: boolean;
  e3Edited: boolean;
  s3Edited: boolean;
  // Calculated
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
}

export default function CartaoPonto() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [punches, setPunches] = useState<Punch[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [showAssinatura, setShowAssinatura] = useState(false);
  const [assinaturaExistente, setAssinaturaExistente] = useState<{ hash: string; timestamp: string } | null>(null);
  const [numeroFolha, setNumeroFolha] = useState('72');
  const { toast } = useToast();

  // Date range
  const [dateFrom, setDateFrom] = useState<Date>(startOfMonth(new Date()));
  const [dateTo, setDateTo] = useState<Date>(endOfMonth(new Date()));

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
  const gridRows = useMemo((): TimeCardRow[] => {
    if (!selectedEmployee) return [];

    const schedule = getScheduleById(selectedEmployee.horario_id);
    
    // Verificar se é horário mensal
    if (schedule && isScheduleMonthlyConfig(schedule.config)) {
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
        const calculated = calculateRow(row, cargaDiaria, tipoExtra);

        return {
          ...calculated,
          dayOfWeek: weekday,
          almocoLivre: !isFolga && !isDomingo,
          compensado: false,
          neutro: false,
          isFolga: isFolga,
          refeicao: false,
          e1Edited: false,
          s1Edited: Math.random() > 0.7,
          e2Edited: Math.random() > 0.7,
          s2Edited: false,
          e3Edited: false,
          s3Edited: Math.random() > 0.8,
        };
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
      const calculated = calculateRow(row, cargaDiaria, tipoExtra);

      return {
        ...calculated,
        dayOfWeek: weekday,
        almocoLivre: !isFolga && !isDomingo && !holiday,
        compensado: false,
        neutro: false,
        isFolga: (isFolga || !!holiday) && isSabado,
        refeicao: false,
        e1Edited: false,
        s1Edited: Math.random() > 0.7,
        e2Edited: Math.random() > 0.7,
        s2Edited: false,
        e3Edited: false,
        s3Edited: Math.random() > 0.8,
      };
    });
  }, [selectedEmployee, punches, holidays, currentMonth]);

  const summary = useMemo(() => calculateSummary(gridRows), [gridRows]);

  const goToPreviousEmployee = () => {
    const currentIndex = employees.findIndex(e => e.id === selectedEmployeeId);
    if (currentIndex > 0) {
      setSelectedEmployeeId(employees[currentIndex - 1].id);
    }
  };

  const goToNextEmployee = () => {
    const currentIndex = employees.findIndex(e => e.id === selectedEmployeeId);
    if (currentIndex < employees.length - 1) {
      setSelectedEmployeeId(employees[currentIndex + 1].id);
    }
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

  const renderTimeCell = (value: string, isEdited: boolean, isFolgaRow: boolean) => {
    if (isFolgaRow) {
      return (
        <td className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1">
          Folga
        </td>
      );
    }
    return (
      <td className="border border-slate-200 text-center text-xs py-1 px-1 relative">
        {value || ''}
        {isEdited && value && (
          <Pencil className="w-3 h-3 text-red-500 absolute right-1 top-1/2 -translate-y-1/2" />
        )}
      </td>
    );
  };

  const formatDateLabel = (row: TimeCardRow) => {
    const dateFormatted = format(parseISO(row.dateObj), 'dd/MM/yyyy');
    return `${dateFormatted} - ${row.weekday}`;
  };

  return (
    <AppLayout>
      <div className="h-full flex flex-col bg-white">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <Grid3X3 className="w-5 h-5 text-slate-600" />
            <h1 className="text-sm font-bold text-slate-700 uppercase tracking-wide">
              Cartão Ponto
            </h1>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="default" size="sm" className="bg-primary hover:bg-primary/90 h-8 px-3">
              <Save className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-8 px-3">
              <Settings className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-8 px-3">
              <Filter className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex items-center gap-4 px-4 py-3 border-b border-slate-200 bg-white">
          {/* Período */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-500 uppercase">Período</span>
            <div className="flex items-center gap-1">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs w-[100px] justify-start">
                    <CalendarIcon className="w-3 h-3 mr-1" />
                    {format(dateFrom, 'dd/MM/yyyy')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={dateFrom}
                    onSelect={(date) => date && setDateFrom(date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs w-[100px] justify-start">
                    <CalendarIcon className="w-3 h-3 mr-1" />
                    {format(dateTo, 'dd/MM/yyyy')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={dateTo}
                    onSelect={(date) => date && setDateTo(date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Nº Folha */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-500 uppercase">Nº Folha</span>
            <Input
              value={numeroFolha}
              onChange={(e) => setNumeroFolha(e.target.value)}
              className="h-8 w-16 text-xs"
            />
          </div>

          {/* Nome */}
          <div className="flex items-center gap-2 flex-1">
            <span className="text-[10px] font-medium text-slate-500 uppercase">Nome</span>
            <Select
              value={selectedEmployeeId}
              onValueChange={setSelectedEmployeeId}
            >
              <SelectTrigger className="h-8 text-xs flex-1 max-w-md">
                <SelectValue placeholder="Selecione o funcionário" />
              </SelectTrigger>
              <SelectContent>
                {employees.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.nome.toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Navigation and Actions */}
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={goToPreviousEmployee}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={goToNextEmployee}>
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-8 w-8 p-0">
              <Search className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-8 w-8 p-0">
              <Grid3X3 className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-8 w-8 p-0">
              <Users className="w-4 h-4" />
            </Button>
            <Button variant="default" size="sm" className="h-8 px-3 text-xs">
              Atualizar
            </Button>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-slate-100 sticky top-0 z-10">
              <tr>
                <th className="border border-slate-200 py-2 px-2 text-left font-medium text-slate-600 min-w-[120px]">Data</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Entrada 1</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Saída 1</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Entrada 2</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Saída 2</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Entrada 3</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Saída 3</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[50px]">Ajuste</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[50px]">Abono 2</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[50px]">Abono 3</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[50px]">Abono 4</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[80px]">Observações</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[70px]">Almoço Livre</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[70px]">Compensado</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[50px]">Neutro</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[50px]">Folga</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[60px]">Refeição</th>
                <th className="border border-slate-200 py-2 px-2 text-center font-medium text-slate-600 w-[30px]"></th>
              </tr>
            </thead>
            <tbody>
              {gridRows.map((row) => {
                const isDomingo = row.dayOfWeek === 0;
                const isSabado = row.dayOfWeek === 6;
                const isFolgaCompleta = row.isFolga && (isSabado || isDomingo);
                
                return (
                  <tr 
                    key={row.dateObj} 
                    className={cn(
                      'hover:bg-slate-50',
                      isDomingo && 'bg-white'
                    )}
                  >
                    {/* Data */}
                    <td className={cn(
                      "border border-slate-200 py-1 px-2 font-medium",
                      isDomingo ? "text-red-500" : "text-slate-700"
                    )}>
                      {formatDateLabel(row)}
                    </td>
                    
                    {/* Entrada 1 */}
                    {isFolgaCompleta ? (
                      <td className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1 border border-slate-200">
                        Folga
                      </td>
                    ) : (
                      <td className="border border-slate-200 text-center py-1 px-1">
                        <div className="flex items-center justify-center gap-1">
                          <span>{row.e1 || ''}</span>
                          <Checkbox className="h-3 w-3" />
                        </div>
                      </td>
                    )}
                    
                    {/* Saída 1 */}
                    {isFolgaCompleta ? (
                      <td className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1 border border-slate-200">
                        Folga
                      </td>
                    ) : (
                      <td className="border border-slate-200 text-center py-1 px-1 relative">
                        <div className="flex items-center justify-center gap-1">
                          <span>{row.s1 || ''}</span>
                          {row.s1Edited && row.s1 && (
                            <Pencil className="w-3 h-3 text-red-500" />
                          )}
                          <Checkbox className="h-3 w-3" />
                        </div>
                      </td>
                    )}
                    
                    {/* Entrada 2 */}
                    {isFolgaCompleta ? (
                      <td className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1 border border-slate-200">
                        Folga
                      </td>
                    ) : (
                      <td className="border border-slate-200 text-center py-1 px-1 relative">
                        <div className="flex items-center justify-center gap-1">
                          <span>{row.e2 || ''}</span>
                          {row.e2Edited && row.e2 && (
                            <Pencil className="w-3 h-3 text-red-500" />
                          )}
                          <Checkbox className="h-3 w-3" />
                        </div>
                      </td>
                    )}
                    
                    {/* Saída 2 */}
                    {isFolgaCompleta ? (
                      <td className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1 border border-slate-200">
                        Folga
                      </td>
                    ) : (
                      <td className="border border-slate-200 text-center py-1 px-1">
                        <div className="flex items-center justify-center gap-1">
                          <span>{row.s2 || ''}</span>
                          <Checkbox className="h-3 w-3" />
                        </div>
                      </td>
                    )}
                    
                    {/* Entrada 3 */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      {row.e3 || ''}
                    </td>
                    
                    {/* Saída 3 */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      {row.s3 || ''}
                    </td>
                    
                    {/* Ajuste */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      
                    </td>
                    
                    {/* Abono 2 */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      
                    </td>
                    
                    {/* Abono 3 */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      
                    </td>
                    
                    {/* Abono 4 */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      
                    </td>
                    
                    {/* Observações */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      
                    </td>
                    
                    {/* Almoço Livre */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      <Checkbox checked={row.almocoLivre} className="h-4 w-4" />
                    </td>
                    
                    {/* Compensado */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      <Checkbox checked={row.compensado} className="h-4 w-4" />
                    </td>
                    
                    {/* Neutro */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      <Checkbox checked={row.neutro} className="h-4 w-4" />
                    </td>
                    
                    {/* Folga */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      <Checkbox checked={isSabado || isDomingo ? true : row.isFolga} className="h-4 w-4" />
                    </td>
                    
                    {/* Refeição */}
                    <td className="border border-slate-200 text-center py-1 px-1">
                      <Checkbox checked={row.refeicao} className="h-4 w-4" />
                    </td>
                    
                    {/* Empty column */}
                    <td className="border border-slate-200 py-1 px-1">
                      
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
