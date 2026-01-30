import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  PenLine,
  Trash2,
  Monitor,
  Calendar as CalendarIcon,
  Coffee,
  Stethoscope,
  Plane,
  FileText,
  Home,
  AlertCircle,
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
  getCompanyById,
  createAssinatura,
  getTimecardEdits,
  saveTimecardEdits,
} from '@/services/databaseService';
import { Employee, Punch, Holiday, CalculatedRow, isScheduleWeekConfig, isScheduleMonthlyConfig, TimecardEdits } from '@/types';
import { calculateRow, calculateSummary, toMins } from '@/services/calculationEngine';
import { exportEspelhoCSV } from '@/services/exportService';
import { AssinaturaDigital } from '@/components/ponto/AssinaturaDigital';
import { FuncionarioInfoCard } from '@/components/ponto/FuncionarioInfoCard';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  ContextMenuLabel,
} from '@/components/ui/context-menu';
import { Badge } from '@/components/ui/badge';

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
  // Editado (manual = true)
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
  // Alerta de intervalo insuficiente (almoço < 1h CLT)
  alertaIntervalo?: boolean;
}

// Edição manual de horários
interface ManualEdit {
  dateObj: string;
  field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3';
  value: string;
  isManual: boolean;
}

// Tipos de justificativas
type JustificativaTipo = 'FOLGA' | 'AFASTAMENTO' | 'ATESTADO' | 'FERIAS' | 'LICENCA';

interface Justificativa {
  dateObj: string;
  tipo: JustificativaTipo;
  observacao?: string;
}

// Override de flags
type FlagField = 'almocoLivre' | 'compensado' | 'neutro' | 'isFolga' | 'refeicao';

interface FlagOverride {
  dateObj: string;
  field: FlagField;
  value: boolean;
}

const JUSTIFICATIVAS_CONFIG: Record<JustificativaTipo, { label: string; color: string; icon: React.ElementType }> = {
  FOLGA: { label: 'Folga', color: 'bg-emerald-100 text-emerald-700 border-emerald-300', icon: Coffee },
  AFASTAMENTO: { label: 'Afastamento', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: Home },
  ATESTADO: { label: 'Atestado Médico', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: Stethoscope },
  FERIAS: { label: 'Férias', color: 'bg-purple-100 text-purple-700 border-purple-300', icon: Plane },
  LICENCA: { label: 'Licença', color: 'bg-rose-100 text-rose-700 border-rose-300', icon: FileText },
};

export default function CartaoPonto() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [punches, setPunches] = useState<Punch[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [showAssinatura, setShowAssinatura] = useState(false);
  const [assinaturaExistente, setAssinaturaExistente] = useState<{ hash: string; timestamp: string } | null>(null);
  const [numeroFolha, setNumeroFolha] = useState('72');
  
  // Estado para edições manuais
  const [manualEdits, setManualEdits] = useState<ManualEdit[]>([]);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingCell, setEditingCell] = useState<{ dateObj: string; field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3'; currentValue: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  
  // Estado para justificativas por dia
  const [justificativas, setJustificativas] = useState<Justificativa[]>([]);
  
  // Estado para overrides de flags
  const [flagOverrides, setFlagOverrides] = useState<FlagOverride[]>([]);
  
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

  // Carregar punches e assinatura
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
      
      // Carregar edições manuais persistidas
      const edits = getTimecardEdits(
        selectedEmployeeId,
        currentDate.getFullYear(),
        currentDate.getMonth() + 1
      );
      
      if (edits) {
        setManualEdits(edits.manualEdits.map(e => ({
          dateObj: e.dateObj,
          field: e.field,
          value: e.value,
          isManual: true
        })));
        setFlagOverrides(edits.flagOverrides.map(o => ({
          dateObj: o.dateObj,
          field: o.field,
          value: o.value
        })));
        setJustificativas(edits.justificativas.map(j => ({
          dateObj: j.dateObj,
          tipo: j.tipo as JustificativaTipo,
          observacao: j.observacao
        })));
      } else {
        // Limpar estados se não há edições salvas
        setManualEdits([]);
        setFlagOverrides([]);
        setJustificativas([]);
      }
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

        // Prepara row COM flag almocoLivre para cálculo correto
        const almocoLivreFlag = tipoDia?.almoco_livre ?? false;
        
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
          // FLAGS de Almoço Livre passadas para o cálculo
          almocoLivre: almocoLivreFlag,
          intervaloMinimo: 60, // CLT: 1 hora
        };

        const tipoExtra = isDomingo || holiday ? 'DOMINGO' : isSabado ? 'SABADO' : isFolga ? 'FOLGA' : 'UTIL';
        const calculated = calculateRow(row, cargaDiaria, tipoExtra);

        return {
          ...calculated,
          dayOfWeek: weekday,
          // Flags extraídas do tipoDia configurado
          almocoLivre: almocoLivreFlag,
          compensado: tipoDia?.compensado ?? false,
          neutro: tipoDia?.neutro ?? false,
          isFolga: tipoDia?.is_folga || !!holiday,
          refeicao: tipoDia?.somar_t ?? false,
          e1Edited: false,
          s1Edited: false,
          e2Edited: false,
          s2Edited: false,
          e3Edited: false,
          s3Edited: false,
          alertaIntervalo: calculated.alertaIntervalo,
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
    
    // Obter config do schedule para extrair flags por dia da semana
    const getWeekdayConfig = (dayOfWeek: number) => {
      if (!schedule || !isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return null;
      return schedule.config.dias.find(d => d.dia === dayOfWeek);
    };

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
      
      // Buscar config do dia da semana para extrair flags
      const diaConfig = getWeekdayConfig(weekday);

      const getTime = (index: number) => {
        if (dayPunches[index]) {
          return format(parseISO(dayPunches[index].timestamp), 'HH:mm');
        }
        return '';
      };

      // Prepara row COM flag almocoLivre para cálculo correto
      const almocoLivreFlag = diaConfig?.almoco_livre ?? false;
      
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
        // FLAGS de Almoço Livre passadas para o cálculo
        almocoLivre: almocoLivreFlag,
        intervaloMinimo: 60, // CLT: 1 hora
      };

      const tipoExtra = isDomingo || holiday ? 'DOMINGO' : isSabado ? 'SABADO' : isFolga ? 'FOLGA' : 'UTIL';
      const calculated = calculateRow(row, cargaDiaria, tipoExtra);

      return {
        ...calculated,
        dayOfWeek: weekday,
        // Flags extraídas do diaConfig (escala semanal/cíclica)
        almocoLivre: almocoLivreFlag,
        compensado: diaConfig?.compensado ?? false,
        neutro: diaConfig?.neutro ?? false,
        isFolga: diaConfig?.is_extra || isFolga || !!holiday,
        refeicao: diaConfig?.somar_t ?? false,
        e1Edited: false,
        s1Edited: false,
        e2Edited: false,
        s2Edited: false,
        e3Edited: false,
        s3Edited: false,
        alertaIntervalo: calculated.alertaIntervalo,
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

  // Função para salvar todas as edições no localStorage
  const handleSave = () => {
    if (!selectedEmployeeId) {
      toast({
        title: 'Erro',
        description: 'Selecione um funcionário primeiro.',
        variant: 'destructive',
      });
      return;
    }
    
    const editsToSave: TimecardEdits = {
      employee_id: selectedEmployeeId,
      year: currentDate.getFullYear(),
      month: currentDate.getMonth() + 1,
      manualEdits: manualEdits.map(e => ({
        dateObj: e.dateObj,
        field: e.field,
        value: e.value,
        editedAt: new Date().toISOString(),
      })),
      flagOverrides: flagOverrides.map(o => ({
        dateObj: o.dateObj,
        field: o.field,
        value: o.value,
        editedAt: new Date().toISOString(),
      })),
      justificativas: justificativas.map(j => ({
        dateObj: j.dateObj,
        tipo: j.tipo,
        observacao: j.observacao,
        createdAt: new Date().toISOString(),
      })),
      updatedAt: new Date().toISOString(),
    };
    
    saveTimecardEdits(editsToSave);
    
    toast({
      title: 'Salvo com sucesso',
      description: 'As alterações do cartão ponto foram persistidas e propagarão para os relatórios.',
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

  // Abre o dialog de edição
  const openEditDialog = (dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', currentValue: string) => {
    setEditingCell({ dateObj, field, currentValue });
    setEditValue(currentValue);
    setEditDialogOpen(true);
  };

  // Salva a edição manual
  const saveManualEdit = () => {
    if (!editingCell) return;
    
    // Validar formato HH:MM
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (editValue && !timeRegex.test(editValue)) {
      toast({
        title: 'Formato inválido',
        description: 'Use o formato HH:MM (ex: 08:00)',
        variant: 'destructive',
      });
      return;
    }

    setManualEdits(prev => {
      const filtered = prev.filter(e => !(e.dateObj === editingCell.dateObj && e.field === editingCell.field));
      if (editValue) {
        return [...filtered, { dateObj: editingCell.dateObj, field: editingCell.field, value: editValue, isManual: true }];
      }
      return filtered;
    });

    toast({
      title: 'Horário atualizado',
      description: `Horário ${editValue || 'removido'} com sucesso.`,
    });

    setEditDialogOpen(false);
    setEditingCell(null);
    setEditValue('');
  };

  // Deleta um horário
  const deleteTime = (dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3') => {
    setManualEdits(prev => {
      const filtered = prev.filter(e => !(e.dateObj === dateObj && e.field === field));
      return [...filtered, { dateObj, field, value: '', isManual: true }];
    });
    toast({
      title: 'Horário excluído',
      description: 'O horário foi removido.',
    });
  };

  // Obtém o valor do horário considerando edições manuais
  const getTimeValue = useCallback((dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', originalValue: string) => {
    const edit = manualEdits.find(e => e.dateObj === dateObj && e.field === field);
    return edit !== undefined ? edit.value : originalValue;
  }, [manualEdits]);

  // Verifica se o horário foi editado manualmente
  const isManuallyEdited = useCallback((dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3') => {
    return manualEdits.some(e => e.dateObj === dateObj && e.field === field && e.isManual);
  }, [manualEdits]);

  // Adiciona justificativa para um dia
  const addJustificativa = (dateObj: string, tipo: JustificativaTipo) => {
    setJustificativas(prev => {
      const filtered = prev.filter(j => j.dateObj !== dateObj);
      return [...filtered, { dateObj, tipo }];
    });
    toast({
      title: 'Justificativa adicionada',
      description: `${JUSTIFICATIVAS_CONFIG[tipo].label} registrada para ${format(parseISO(dateObj), 'dd/MM/yyyy')}.`,
    });
  };

  // Remove justificativa de um dia
  const removeJustificativa = (dateObj: string) => {
    setJustificativas(prev => prev.filter(j => j.dateObj !== dateObj));
    toast({
      title: 'Justificativa removida',
      description: `Justificativa removida do dia ${format(parseISO(dateObj), 'dd/MM/yyyy')}.`,
    });
  };

  // Obtém justificativa de um dia
  const getJustificativa = useCallback((dateObj: string) => {
    return justificativas.find(j => j.dateObj === dateObj);
  }, [justificativas]);

  // Obtém o valor da flag considerando overrides
  const getFlagValue = useCallback((dateObj: string, field: FlagField, defaultValue: boolean) => {
    const override = flagOverrides.find(o => o.dateObj === dateObj && o.field === field);
    return override !== undefined ? override.value : defaultValue;
  }, [flagOverrides]);

  // Seta um override de flag
  const setFlagOverride = useCallback((dateObj: string, field: FlagField, value: boolean) => {
    setFlagOverrides(prev => {
      const filtered = prev.filter(o => !(o.dateObj === dateObj && o.field === field));
      return [...filtered, { dateObj, field, value }];
    });
  }, []);

  // Verifica se uma flag foi overriden
  const isFlagOverridden = useCallback((dateObj: string, field: FlagField) => {
    return flagOverrides.some(o => o.dateObj === dateObj && o.field === field);
  }, [flagOverrides]);

  const formatDateLabel = (row: TimeCardRow) => {
    const dateFormatted = format(parseISO(row.dateObj), 'dd/MM/yyyy');
    return `${dateFormatted} - ${row.weekday}`;
  };

  // Renderiza célula de horário com ícone de edição/exclusão
  // Permite clicar mesmo em dias de folga para adicionar horário manualmente
  const renderTimeCell = (
    row: TimeCardRow, 
    field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', 
    originalValue: string,
    isFolgaFromSchedule: boolean, // Folga vinda da escala (antes de override)
    hasJustificativa: boolean // Se tem justificativa aplicada
  ) => {
    // Verificar se há override manual da flag isFolga
    const isFolgaOverridden = isFlagOverridden(row.dateObj, 'isFolga');
    const effectiveIsFolga = getFlagValue(row.dateObj, 'isFolga', isFolgaFromSchedule);
    
    const value = getTimeValue(row.dateObj, field, originalValue);
    const isManual = isManuallyEdited(row.dateObj, field);
    const hasValue = !!value;
    
    // Se tem justificativa (atestado, férias, etc), mostra como "Folga" mas não permite edição
    if (hasJustificativa) {
      return (
        <td className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1 border border-slate-200">
          Folga
        </td>
      );
    }
    
    // Se é folga (sem horários manuais) E não tem valor, mostra "Folga" clicável
    if (effectiveIsFolga && !hasValue) {
      return (
        <td 
          className="bg-[#6b7a4a] text-white text-center text-xs font-medium py-1 px-1 border border-slate-200 cursor-pointer hover:bg-[#5a6940] transition-colors group"
          onClick={() => openEditDialog(row.dateObj, field, '')}
          title="Clique para adicionar horário"
        >
          <div className="flex items-center justify-center gap-1">
            <span>Folga</span>
            <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </td>
      );
    }
    
    // Se é folga MAS tem valor manual, mostra o horário com fundo especial
    if (effectiveIsFolga && hasValue) {
      return (
        <td className="bg-[#8b9a6a] text-white text-center py-1 px-1 border border-slate-200 group relative">
          <div className="flex items-center justify-center gap-1">
            {/* Horário */}
            <span 
              className="cursor-pointer hover:text-yellow-200 transition-colors font-medium"
              onClick={() => openEditDialog(row.dateObj, field, value)}
            >
              {value}
            </span>

            {/* Ícone de edição manual (lápis) */}
            {isManual && (
              <Pencil className="w-3 h-3 text-yellow-300" />
            )}

            {/* Botão de exclusão */}
            <button
              className="opacity-0 group-hover:opacity-100 transition-opacity ml-1"
              onClick={() => deleteTime(row.dateObj, field)}
              title="Excluir horário"
            >
              <Trash2 className="w-3 h-3 text-red-300 hover:text-red-100" />
            </button>
          </div>
        </td>
      );
    }

    // Caso normal: não é folga
    return (
      <td className="border border-slate-200 text-center py-1 px-1 group relative">
        <div className="flex items-center justify-center gap-1">
          {/* Ícone de batida automática (monitor) */}
          {hasValue && !isManual && (
            <Monitor className="w-3 h-3 text-sky-500" />
          )}
          
          {/* Horário */}
          <span 
            className={cn(
              "cursor-pointer hover:text-primary transition-colors",
              hasValue ? "text-sky-600 font-medium" : "text-slate-400"
            )}
            onClick={() => openEditDialog(row.dateObj, field, value)}
          >
            {value || '--:--'}
          </span>

          {/* Ícone de edição manual (lápis vermelho) */}
          {hasValue && isManual && (
            <Pencil className="w-3 h-3 text-red-500" />
          )}

          {/* Botão de exclusão (aparece no hover) */}
          {hasValue && (
            <button
              className="opacity-0 group-hover:opacity-100 transition-opacity ml-1"
              onClick={() => deleteTime(row.dateObj, field)}
              title="Excluir horário"
            >
              <Trash2 className="w-3 h-3 text-red-400 hover:text-red-600" />
            </button>
          )}
        </div>
      </td>
    );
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
            <Button 
              variant="default" 
              size="sm" 
              className="bg-primary hover:bg-primary/90 h-8 px-3"
              onClick={handleSave}
              title="Salvar alterações"
            >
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
            
            {/* Ícone com HoverCard de informações do funcionário */}
            {selectedEmployee && (
              <FuncionarioInfoCard
                employee={selectedEmployee}
                schedule={getScheduleById(selectedEmployee.horario_id)}
                companyName={getCompanyById(selectedEmployee.empresa_id)?.nome}
              >
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="h-8 w-8 p-0 border-primary/30 hover:bg-primary/10"
                  title="Ver informações do funcionário"
                >
                  <Users className="w-4 h-4 text-primary" />
                </Button>
              </FuncionarioInfoCard>
            )}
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
                // isFolgaCompleta agora usa row.isFolga diretamente (vem da escala mensal/semanal)
                const isFolgaCompleta = row.isFolga;
                const justificativa = getJustificativa(row.dateObj);
                
                return (
                  <ContextMenu key={row.dateObj}>
                    <ContextMenuTrigger asChild>
                      <tr 
                        className={cn(
                          'hover:bg-slate-50 cursor-context-menu',
                          isDomingo && 'bg-white',
                          justificativa && 'bg-opacity-50'
                        )}
                      >
                        {/* Data */}
                        <td className={cn(
                          "border border-slate-200 py-1 px-2 font-medium",
                          isDomingo ? "text-red-500" : "text-slate-700"
                        )}>
                          <div className="flex items-center gap-2">
                            <span>{formatDateLabel(row)}</span>
                            {justificativa && (
                              <Badge className={cn("text-[10px] px-1.5 py-0.5 border", JUSTIFICATIVAS_CONFIG[justificativa.tipo].color)}>
                                {React.createElement(JUSTIFICATIVAS_CONFIG[justificativa.tipo].icon, { className: "w-3 h-3 mr-1 inline" })}
                                {JUSTIFICATIVAS_CONFIG[justificativa.tipo].label}
                              </Badge>
                            )}
                          </div>
                        </td>
                        
                        {/* Entrada 1 - Saída 3 usando renderTimeCell */}
                        {/* Agora passa isFolgaCompleta (da escala) e !!justificativa separados */}
                        {renderTimeCell(row, 'e1', row.e1, isFolgaCompleta, !!justificativa)}
                        {renderTimeCell(row, 's1', row.s1, isFolgaCompleta, !!justificativa)}
                        {renderTimeCell(row, 'e2', row.e2, isFolgaCompleta, !!justificativa)}
                        {renderTimeCell(row, 's2', row.s2, isFolgaCompleta, !!justificativa)}
                        {renderTimeCell(row, 'e3', row.e3, false, !!justificativa)}
                        {renderTimeCell(row, 's3', row.s3, false, !!justificativa)}
                        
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
                          {justificativa && (
                            <Badge variant="outline" className="text-[10px]">
                              {JUSTIFICATIVAS_CONFIG[justificativa.tipo].label}
                            </Badge>
                          )}
                        </td>
                        
                        {/* Almoço Livre */}
                        <td className="border border-slate-200 text-center py-1 px-1">
                          <div className="relative inline-flex items-center justify-center gap-1">
                            <Checkbox 
                              checked={getFlagValue(row.dateObj, 'almocoLivre', row.almocoLivre)}
                              onCheckedChange={(checked) => setFlagOverride(row.dateObj, 'almocoLivre', !!checked)}
                              className="h-4 w-4" 
                            />
                            {/* Alerta de intervalo insuficiente (< 1h CLT) */}
                            {row.alertaIntervalo && (
                              <span title="Intervalo de almoço menor que 1 hora (CLT)">
                                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                              </span>
                            )}
                            {isFlagOverridden(row.dateObj, 'almocoLivre') && (
                              <PenLine className="w-2.5 h-2.5 text-orange-500 absolute -top-1 -right-2" />
                            )}
                          </div>
                        </td>
                        
                        {/* Compensado */}
                        <td className="border border-slate-200 text-center py-1 px-1">
                          <div className="relative inline-flex items-center justify-center">
                            <Checkbox 
                              checked={getFlagValue(row.dateObj, 'compensado', row.compensado)}
                              onCheckedChange={(checked) => setFlagOverride(row.dateObj, 'compensado', !!checked)}
                              className="h-4 w-4" 
                            />
                            {isFlagOverridden(row.dateObj, 'compensado') && (
                              <PenLine className="w-2.5 h-2.5 text-orange-500 absolute -top-1 -right-2" />
                            )}
                          </div>
                        </td>
                        
                        {/* Neutro */}
                        <td className="border border-slate-200 text-center py-1 px-1">
                          <div className="relative inline-flex items-center justify-center">
                            <Checkbox 
                              checked={getFlagValue(row.dateObj, 'neutro', row.neutro)}
                              onCheckedChange={(checked) => setFlagOverride(row.dateObj, 'neutro', !!checked)}
                              className="h-4 w-4" 
                            />
                            {isFlagOverridden(row.dateObj, 'neutro') && (
                              <PenLine className="w-2.5 h-2.5 text-orange-500 absolute -top-1 -right-2" />
                            )}
                          </div>
                        </td>
                        
                        {/* Folga */}
                        <td className="border border-slate-200 text-center py-1 px-1">
                          <div className="relative inline-flex items-center justify-center">
                            <Checkbox 
                              checked={getFlagValue(row.dateObj, 'isFolga', row.isFolga)}
                              onCheckedChange={(checked) => setFlagOverride(row.dateObj, 'isFolga', !!checked)}
                              className="h-4 w-4" 
                            />
                            {isFlagOverridden(row.dateObj, 'isFolga') && (
                              <PenLine className="w-2.5 h-2.5 text-orange-500 absolute -top-1 -right-2" />
                            )}
                          </div>
                        </td>
                        
                        {/* Refeição */}
                        <td className="border border-slate-200 text-center py-1 px-1">
                          <div className="relative inline-flex items-center justify-center">
                            <Checkbox 
                              checked={getFlagValue(row.dateObj, 'refeicao', row.refeicao)}
                              onCheckedChange={(checked) => setFlagOverride(row.dateObj, 'refeicao', !!checked)}
                              className="h-4 w-4" 
                            />
                            {isFlagOverridden(row.dateObj, 'refeicao') && (
                              <PenLine className="w-2.5 h-2.5 text-orange-500 absolute -top-1 -right-2" />
                            )}
                          </div>
                        </td>
                        
                        {/* Empty column */}
                        <td className="border border-slate-200 py-1 px-1">
                          
                        </td>
                      </tr>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="w-56">
                      <ContextMenuLabel className="text-xs text-muted-foreground">
                        {format(parseISO(row.dateObj), 'dd/MM/yyyy')} - Adicionar Justificativa
                      </ContextMenuLabel>
                      <ContextMenuSeparator />
                      
                      <ContextMenuItem 
                        onClick={() => addJustificativa(row.dateObj, 'FOLGA')}
                        className="gap-2"
                      >
                        <Coffee className="w-4 h-4 text-emerald-600" />
                        <span>Folga</span>
                      </ContextMenuItem>
                      
                      <ContextMenuItem 
                        onClick={() => addJustificativa(row.dateObj, 'AFASTAMENTO')}
                        className="gap-2"
                      >
                        <Home className="w-4 h-4 text-amber-600" />
                        <span>Afastamento</span>
                      </ContextMenuItem>
                      
                      <ContextMenuItem 
                        onClick={() => addJustificativa(row.dateObj, 'ATESTADO')}
                        className="gap-2"
                      >
                        <Stethoscope className="w-4 h-4 text-blue-600" />
                        <span>Atestado Médico</span>
                      </ContextMenuItem>
                      
                      <ContextMenuItem 
                        onClick={() => addJustificativa(row.dateObj, 'FERIAS')}
                        className="gap-2"
                      >
                        <Plane className="w-4 h-4 text-purple-600" />
                        <span>Férias</span>
                      </ContextMenuItem>
                      
                      <ContextMenuItem 
                        onClick={() => addJustificativa(row.dateObj, 'LICENCA')}
                        className="gap-2"
                      >
                        <FileText className="w-4 h-4 text-rose-600" />
                        <span>Licença</span>
                      </ContextMenuItem>
                      
                      {justificativa && (
                        <>
                          <ContextMenuSeparator />
                          <ContextMenuItem 
                            onClick={() => removeJustificativa(row.dateObj)}
                            className="gap-2 text-destructive focus:text-destructive"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Remover Justificativa</span>
                          </ContextMenuItem>
                        </>
                      )}
                    </ContextMenuContent>
                  </ContextMenu>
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

      {/* Dialog de Edição Manual de Horário */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[320px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-4 h-4" />
              Editar Horário
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <label className="text-sm font-medium text-slate-700 mb-2 block">
              Horário (HH:MM)
            </label>
            <Input
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              placeholder="08:00"
              className="text-center text-lg font-mono"
              maxLength={5}
            />
            <p className="text-xs text-muted-foreground mt-2">
              Deixe em branco para remover o horário
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={saveManualEdit}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
