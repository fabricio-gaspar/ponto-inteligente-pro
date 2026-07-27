import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ChevronLeft, ChevronRight, Save, Settings, Filter, Search, Users, Grid3X3, Pencil, Trash2, Monitor, Calendar as CalendarIcon, Coffee, Stethoscope, Plane, FileText, Home,
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  getEmployees, getPunchesByEmployee, getHolidays, getScheduleById, getEscalaMensal, getAssinatura, getCompanyById, createAssinatura, getTimecardEdits, saveTimecardEdits, getMonthlySchedulesForCompany,
} from '@/services/databaseService';
import { Employee, Punch, Holiday, CalculatedRow, isScheduleWeekConfig, isScheduleMonthlyConfig, TimecardEdits, Schedule, EscalaMensal, TipoDia } from '@/types';
import { calculateRow, calculateSummary, toMins } from '@/services/calculationEngine';
import { exportEspelhoCSV } from '@/services/exportService';
import { AssinaturaDigital } from '@/components/ponto/AssinaturaDigital';
import { FuncionarioInfoCard } from '@/components/ponto/FuncionarioInfoCard';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, ContextMenuLabel } from '@/components/ui/context-menu';
import { Badge } from '@/components/ui/badge';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const isLightColor = (hex: string): boolean => {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 128;
};

interface TimeCardRow {
  dateObj: string; day: string; weekday: string; dayOfWeek: number; e1: string; s1: string; e2: string; s2: string; e3: string; s3: string;
  folga: boolean; isSpecialDay: boolean; specialDayName?: string; almocoLivre: boolean; compensado: boolean; neutro: boolean; isFolga: boolean; refeicao: boolean;
  e1Edited: boolean; s1Edited: boolean; e2Edited: boolean; s2Edited: boolean; e3Edited: boolean; s3Edited: boolean;
  normais: string; faltas: string; ex50: string; ex70: string; ex100: string; alertaIntervalo?: boolean;
  tipoDiaSigla?: string; tipoDiaCor?: string;
}

interface ManualEdit { dateObj: string; field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3'; value: string; isManual: boolean; }
type JustificativaTipo = 'FOLGA' | 'AFASTAMENTO' | 'ATESTADO' | 'FERIAS' | 'LICENCA';
interface Justificativa { dateObj: string; tipo: JustificativaTipo; observacao?: string; }
type FlagField = 'almocoLivre' | 'compensado' | 'neutro' | 'isFolga' | 'refeicao';
interface FlagOverride { dateObj: string; field: FlagField; value: boolean; }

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
  const [manualEdits, setManualEdits] = useState<ManualEdit[]>([]);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingCell, setEditingCell] = useState<{ dateObj: string; field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3'; currentValue: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [justificativas, setJustificativas] = useState<Justificativa[]>([]);
  const [flagOverrides, setFlagOverrides] = useState<FlagOverride[]>([]);
  const [dateFrom, setDateFrom] = useState<Date>(startOfMonth(new Date()));
  const [dateTo, setDateTo] = useState<Date>(endOfMonth(new Date()));
  const [schedule, setSchedule] = useState<Schedule | undefined>(undefined);
  const [escalaMensal, setEscalaMensal] = useState<EscalaMensal | undefined>(undefined);
  const [allMonthlyTiposDia, setAllMonthlyTiposDia] = useState<TipoDia[]>([]);
  const [periodoDialogOpen, setPeriodoDialogOpen] = useState(false);
  const [periodoTipo, setPeriodoTipo] = useState<JustificativaTipo>('FERIAS');
  const [periodoInicio, setPeriodoInicio] = useState('');
  const [periodoFim, setPeriodoFim] = useState('');
  const [periodoObs, setPeriodoObs] = useState('');
  const { toast } = useToast();
  const { user } = useAuth();
  const { config: systemConfig } = useSystemConfig();

  const currentMonth = format(currentDate, 'yyyy-MM');
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);

  useEffect(() => {
    const load = async () => {
      const emps = await getEmployees();
      setEmployees(emps);
      if (emps.length > 0 && !selectedEmployeeId) {
        setSelectedEmployeeId(emps[0].id);
      }
      setHolidays(await getHolidays(currentDate.getFullYear()));
    };
    load();
  }, []);

  useEffect(() => {
    const loadData = async () => {
      if (selectedEmployeeId) {
        const monthPunches = await getPunchesByEmployee(selectedEmployeeId, format(monthStart, 'yyyy-MM-dd'), format(monthEnd, 'yyyy-MM-dd'));
        setPunches(monthPunches);
        
        const assinatura = await getAssinatura(selectedEmployeeId, currentDate.getFullYear(), currentDate.getMonth() + 1);
        setAssinaturaExistente(assinatura ? { hash: assinatura.hash, timestamp: assinatura.timestamp } : null);
        
        const edits = await getTimecardEdits(selectedEmployeeId, currentDate.getFullYear(), currentDate.getMonth() + 1);
        
        if (edits) {
          setManualEdits((edits.manualEdits as any[] || []).map(e => ({ dateObj: e.dateObj, field: e.field, value: e.value, isManual: true })));
          setFlagOverrides((edits.flagOverrides as any[] || []).map(o => ({ dateObj: o.dateObj, field: o.field, value: o.value })));
          setJustificativas((edits.justificativas as any[] || []).map(j => ({ dateObj: j.dateObj, tipo: j.tipo as JustificativaTipo, observacao: j.observacao })));
        } else {
          setManualEdits([]); setFlagOverrides([]); setJustificativas([]);
        }

        const emp = employees.find(e => e.id === selectedEmployeeId);
        if (emp) {
          const sch = await getScheduleById(emp.horario_id);
          setSchedule(sch);
          // Carregar escala mensal para QUALQUER tipo de schedule
          const esc = await getEscalaMensal(emp.id, currentDate.getFullYear(), currentDate.getMonth() + 1);
          setEscalaMensal(esc);
          // Carregar tipos_dia de todos os schedules MENSAL da empresa (para resolver siglas)
          const allMonthlySchedules = await getMonthlySchedulesForCompany(emp.empresa_id);
          const allTipos: TipoDia[] = [];
          allMonthlySchedules.forEach(s => {
            if (isScheduleMonthlyConfig(s.config)) {
              (s.config.tipos_dia || []).forEach(t => {
                if (!allTipos.find(x => x.id === t.id)) allTipos.push(t);
              });
            }
          });
          setAllMonthlyTiposDia(allTipos);
        }
      }
    };
    loadData();
  }, [selectedEmployeeId, currentMonth, employees]); // Added employees dependency

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  const gridRows = useMemo((): TimeCardRow[] => {
    if (!selectedEmployee || !schedule) return [];

    if (isScheduleMonthlyConfig(schedule.config)) {
      const monthlyConfig = schedule.config;
      const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
      
      return days.map((day, index) => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const weekday = getDay(day);
        const dayPunches = punches.filter((p) => p.timestamp.startsWith(dateStr)).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        const holiday = holidays.find((h) => h.data === dateStr);
        const tipoId = escalaMensal?.dias?.[index] || monthlyConfig.escala_padrao?.[index];
        const tipoDia = monthlyConfig.tipos_dia?.find(t => t.id === tipoId) || allMonthlyTiposDia.find(t => t.id === tipoId);
        const isFolga = tipoDia?.is_folga || !!holiday;
        const isDomingo = weekday === 0;
        const isSabado = weekday === 6;
        const cargaDiaria = tipoDia?.carga ? toMins(tipoDia.carga) : 0;
        const getTime = (idx: number) => dayPunches[idx] ? format(parseISO(dayPunches[idx].timestamp), 'HH:mm') : '';
        const almocoLivreFlag = tipoDia?.almoco_livre ?? false;
        
        const row = {
          dateObj: dateStr, day: format(day, 'dd'), weekday: DIAS_SEMANA[weekday],
          e1: getTime(0), s1: getTime(1), e2: getTime(2), s2: getTime(3), e3: getTime(4), s3: getTime(5),
          folga: isFolga, isSpecialDay: isDomingo || !!holiday, specialDayName: holiday?.descricao,
          almocoLivre: almocoLivreFlag, intervaloMinimo: 60,
        };

        const tipoExtra = isDomingo || holiday ? 'DOMINGO' : isSabado ? 'SABADO' : isFolga ? 'FOLGA' : 'UTIL';
        const calculated = calculateRow(row, cargaDiaria, tipoExtra);

        return {
          ...calculated, dayOfWeek: weekday,
          almocoLivre: almocoLivreFlag, compensado: tipoDia?.compensado ?? false, neutro: tipoDia?.neutro ?? false,
          isFolga: tipoDia?.is_folga || !!holiday, refeicao: tipoDia?.somar_t ?? false,
          e1Edited: false, s1Edited: false, e2Edited: false, s2Edited: false, e3Edited: false, s3Edited: false,
          alertaIntervalo: calculated.alertaIntervalo,
          tipoDiaSigla: tipoDia?.sigla, tipoDiaCor: tipoDia?.cor,
        };
      });
    }
    
    // Weekly logic
    const getDiasTrabalho = () => {
      if (!isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return [1, 2, 3, 4, 5];
      return schedule.config.dias.filter(d => !d.is_extra).map(d => d.dia);
    };
    const getCargaDiariaMinutos = () => {
      if (!isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return 480;
      const primeiroDiaTrabalho = schedule.config.dias.find(d => !d.is_extra);
      if (!primeiroDiaTrabalho?.carga) return 480;
      const [h, m] = primeiroDiaTrabalho.carga.split(':').map(Number);
      return (h * 60) + (m || 0);
    };
    const cargaDiaria = getCargaDiariaMinutos();
    const diasTrabalho = getDiasTrabalho();
    
    const getWeekdayConfig = (dayOfWeek: number) => {
      if (!isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return null;
      return schedule.config.dias.find(d => d.dia === dayOfWeek);
    };

    const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

    return days.map((day, index) => {
      const dateStr = format(day, 'yyyy-MM-dd');
      const weekday = getDay(day);
      const dayPunches = punches.filter((p) => p.timestamp.startsWith(dateStr)).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      const holiday = holidays.find((h) => h.data === dateStr);
      const isDomingo = weekday === 0;
      const isSabado = weekday === 6;
      const diaConfig = getWeekdayConfig(weekday);
      const getTime = (idx: number) => dayPunches[idx] ? format(parseISO(dayPunches[idx].timestamp), 'HH:mm') : '';

      // Verificar se existe escala mensal para este funcionário (mesmo com horário semanal)
      const escalaTipoId = escalaMensal?.dias?.[index];
      const escalaTipoDia = escalaTipoId ? allMonthlyTiposDia.find(t => t.id === escalaTipoId) : undefined;

      // Se tem escala mensal, usar folga da escala; senão, usar dias de trabalho do horário semanal
      const isFolga = escalaTipoDia ? (escalaTipoDia.is_folga || !!holiday) : (!diasTrabalho.includes(weekday) || !!holiday);
      const almocoLivreFlag = escalaTipoDia?.almoco_livre ?? diaConfig?.almoco_livre ?? false;
      
      const row = {
        dateObj: dateStr, day: format(day, 'dd'), weekday: DIAS_SEMANA[weekday],
        e1: getTime(0), s1: getTime(1), e2: getTime(2), s2: getTime(3), e3: getTime(4), s3: getTime(5),
        folga: isFolga, isSpecialDay: isDomingo || !!holiday, specialDayName: holiday?.descricao,
        almocoLivre: almocoLivreFlag, intervaloMinimo: 60,
      };

      const tipoExtra = isDomingo || holiday ? 'DOMINGO' : isSabado ? 'SABADO' : isFolga ? 'FOLGA' : 'UTIL';
      const calculated = calculateRow(row, cargaDiaria, tipoExtra);

      return {
        ...calculated, dayOfWeek: weekday,
        almocoLivre: almocoLivreFlag, compensado: escalaTipoDia?.compensado ?? diaConfig?.compensado ?? false, neutro: escalaTipoDia?.neutro ?? diaConfig?.neutro ?? false,
        isFolga, refeicao: escalaTipoDia?.somar_t ?? diaConfig?.somar_t ?? false,
        e1Edited: false, s1Edited: false, e2Edited: false, s2Edited: false, e3Edited: false, s3Edited: false,
        alertaIntervalo: calculated.alertaIntervalo,
        tipoDiaSigla: escalaTipoDia?.sigla, tipoDiaCor: escalaTipoDia?.cor,
      };
    });
  }, [selectedEmployee, punches, holidays, currentMonth, schedule, escalaMensal, allMonthlyTiposDia]);

  const summary = useMemo(() => calculateSummary(gridRows), [gridRows]);

  const goToPreviousEmployee = () => {
    const currentIndex = employees.findIndex(e => e.id === selectedEmployeeId);
    if (currentIndex > 0) setSelectedEmployeeId(employees[currentIndex - 1].id);
  };

  const goToNextEmployee = () => {
    const currentIndex = employees.findIndex(e => e.id === selectedEmployeeId);
    if (currentIndex < employees.length - 1) setSelectedEmployeeId(employees[currentIndex + 1].id);
  };

  const handleSave = async () => {
    if (!selectedEmployeeId) { toast({ title: 'Erro', description: 'Selecione um funcionário primeiro.', variant: 'destructive' }); return; }
    if (assinaturaExistente) {
      toast({ title: 'Período fechado', description: 'Não é possível editar um espelho já assinado.', variant: 'destructive' });
      return;
    }
    
    const editsToSave: TimecardEdits = {
      employee_id: selectedEmployeeId,
      year: currentDate.getFullYear(),
      month: currentDate.getMonth() + 1,
      manualEdits: manualEdits.map(e => ({ dateObj: e.dateObj, field: e.field, value: e.value, editedAt: new Date().toISOString(), editedBy: user?.id ?? null })),
      flagOverrides: flagOverrides.map(o => ({ dateObj: o.dateObj, field: o.field, value: o.value, editedAt: new Date().toISOString(), editedBy: user?.id ?? null })),
      justificativas: justificativas.map(j => ({ dateObj: j.dateObj, tipo: j.tipo, observacao: j.observacao, createdAt: new Date().toISOString(), createdBy: user?.id ?? null })),
      updatedAt: new Date().toISOString(),
    };
    
    await saveTimecardEdits(editsToSave);

    // PORTARIA 671 — Registrar trilha de auditoria ao salvar edições manuais
    await supabase.from('audit_logs').insert({
      action: 'TIMECARD_EDIT',
      entity_type: 'timecard_edits',
      entity_id: `${selectedEmployeeId}_${currentDate.getFullYear()}_${currentDate.getMonth() + 1}`,
      user_id: user?.id ?? null,
      details: {
        funcionario_id: selectedEmployeeId,
        funcionario_nome: selectedEmployee?.nome ?? 'Desconhecido',
        mes: currentDate.getMonth() + 1,
        ano: currentDate.getFullYear(),
        manualEditsCount: manualEdits.length,
        flagOverridesCount: flagOverrides.length,
        justificativasCount: justificativas.length,
        editedBy: user?.email ?? 'desconhecido',
      },
    } as any);

    toast({ title: 'Salvo com sucesso', description: 'As alterações do cartão ponto foram persistidas e propagarão para os relatórios.' });
  };

  const handleExportCSV = () => {
    if (!selectedEmployeeId) return;
    exportEspelhoCSV(selectedEmployeeId, currentDate.getMonth() + 1, currentDate.getFullYear(), gridRows);
    toast({ title: 'Exportado', description: 'Espelho exportado com sucesso.' });
  };

  const handleSign = async (hash: string, assinaturaBase64?: string) => {
    if (!selectedEmployeeId) return;
    await createAssinatura({ employee_id: selectedEmployeeId, ano: currentDate.getFullYear(), mes: currentDate.getMonth() + 1, hash, assinatura_base64: assinaturaBase64 });
    setAssinaturaExistente({ hash, timestamp: new Date().toISOString() });
    toast({ title: 'Espelho Assinado', description: 'O espelho de ponto foi assinado digitalmente.' });
  };

  const openEditDialog = (dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', currentValue: string) => {
    setEditingCell({ dateObj, field, currentValue });
    setEditValue(currentValue);
    setEditDialogOpen(true);
  };

  const saveManualEdit = () => {
    if (!editingCell) return;
    if (assinaturaExistente) {
      toast({ title: 'Período fechado', description: 'Não é possível editar um espelho já assinado.', variant: 'destructive' });
      return;
    }
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (editValue && !timeRegex.test(editValue)) { toast({ title: 'Formato inválido', description: 'Use o formato HH:MM (ex: 08:00)', variant: 'destructive' }); return; }
    setManualEdits(prev => {
      const filtered = prev.filter(e => !(e.dateObj === editingCell.dateObj && e.field === editingCell.field));
      if (editValue) return [...filtered, { dateObj: editingCell.dateObj, field: editingCell.field, value: editValue, isManual: true }];
      return filtered;
    });
    toast({ title: 'Horário atualizado', description: `Horário ${editValue || 'removido'} com sucesso.` });
    setEditDialogOpen(false); setEditingCell(null); setEditValue('');
  };

  const deleteTime = (dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3') => {
    setManualEdits(prev => {
      const filtered = prev.filter(e => !(e.dateObj === dateObj && e.field === field));
      return [...filtered, { dateObj, field, value: '', isManual: true }];
    });
    toast({ title: 'Horário excluído', description: 'O horário foi removido.' });
  };

  const getTimeValue = useCallback((dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', originalValue: string) => {
    const edit = manualEdits.find(e => e.dateObj === dateObj && e.field === field);
    return edit !== undefined ? edit.value : originalValue;
  }, [manualEdits]);

  const isManuallyEdited = useCallback((dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3') => {
    return manualEdits.some(e => e.dateObj === dateObj && e.field === field && e.isManual);
  }, [manualEdits]);

  const addJustificativa = (dateObj: string, tipo: JustificativaTipo) => {
    setJustificativas(prev => {
      const filtered = prev.filter(j => j.dateObj !== dateObj);
      return [...filtered, { dateObj, tipo }];
    });
    toast({ title: 'Justificativa adicionada', description: `${JUSTIFICATIVAS_CONFIG[tipo].label} registrada para ${format(parseISO(dateObj), 'dd/MM/yyyy')}.` });
  };

  const removeJustificativa = (dateObj: string) => {
    setJustificativas(prev => prev.filter(j => j.dateObj !== dateObj));
    toast({ title: 'Justificativa removida', description: `Justificativa removida do dia ${format(parseISO(dateObj), 'dd/MM/yyyy')}.` });
  };

  const addJustificativaPeriodo = () => {
    if (!periodoInicio || !periodoFim) {
      toast({ title: 'Erro', description: 'Informe as datas de início e fim.', variant: 'destructive' });
      return;
    }
    const start = parseISO(periodoInicio);
    const end = parseISO(periodoFim);
    if (end < start) {
      toast({ title: 'Erro', description: 'A data fim deve ser maior ou igual à data início.', variant: 'destructive' });
      return;
    }
    const days = eachDayOfInterval({ start, end });
    setJustificativas(prev => {
      const datesSet = new Set(days.map(d => format(d, 'yyyy-MM-dd')));
      const filtered = prev.filter(j => !datesSet.has(j.dateObj));
      const newJusts: Justificativa[] = days.map(d => ({
        dateObj: format(d, 'yyyy-MM-dd'),
        tipo: periodoTipo,
        observacao: periodoObs || undefined,
      }));
      return [...filtered, ...newJusts];
    });
    toast({
      title: 'Período registrado',
      description: `${JUSTIFICATIVAS_CONFIG[periodoTipo].label} aplicada de ${format(start, 'dd/MM/yyyy')} a ${format(end, 'dd/MM/yyyy')} (${days.length} dias).`,
    });
    setPeriodoDialogOpen(false);
    setPeriodoInicio('');
    setPeriodoFim('');
    setPeriodoObs('');
  };

  const getJustificativa = useCallback((dateObj: string) => justificativas.find(j => j.dateObj === dateObj), [justificativas]);
  const getFlagValue = useCallback((dateObj: string, field: FlagField, defaultValue: boolean) => {
    const override = flagOverrides.find(o => o.dateObj === dateObj && o.field === field);
    return override !== undefined ? override.value : defaultValue;
  }, [flagOverrides]);
  const setFlagOverride = useCallback((dateObj: string, field: FlagField, value: boolean) => {
    setFlagOverrides(prev => {
      const filtered = prev.filter(o => !(o.dateObj === dateObj && o.field === field));
      return [...filtered, { dateObj, field, value }];
    });
  }, []);
  const isFlagOverridden = useCallback((dateObj: string, field: FlagField) => flagOverrides.some(o => o.dateObj === dateObj && o.field === field), [flagOverrides]);

  return (
    <AppLayout>
      <div className="h-full flex flex-col bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2"><Grid3X3 className="w-5 h-5 text-slate-600" /><h1 className="text-sm font-bold text-slate-700 uppercase tracking-wide">Cartão Ponto</h1></div>
          <div className="flex items-center gap-1 flex-wrap">
            <Button variant="default" size="sm" className="bg-primary hover:bg-primary/90 h-8 px-3" onClick={handleSave} title="Salvar alterações"><Save className="w-4 h-4" /></Button>
            <Button variant="outline" size="sm" className="h-8 px-3 gap-1 text-purple-700 border-purple-300 hover:bg-purple-50" onClick={() => { setPeriodoTipo('FERIAS'); setPeriodoInicio(format(monthStart, 'yyyy-MM-dd')); setPeriodoFim(format(monthEnd, 'yyyy-MM-dd')); setPeriodoDialogOpen(true); }} title="Registrar Férias/Afastamento em lote"><Plane className="w-4 h-4" /><span className="text-xs hidden sm:inline">Férias/Afast.</span></Button>
            <Button variant="outline" size="sm" className="h-8 px-3"><Settings className="w-4 h-4" /></Button>
            <Button variant="outline" size="sm" className="h-8 px-3"><Filter className="w-4 h-4" /></Button>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center gap-2 sm:gap-4 px-4 py-3 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-500 uppercase">Período</span>
            <div className="flex items-center gap-1">
              <Popover><PopoverTrigger asChild><Button variant="outline" size="sm" className="h-8 px-2 text-xs w-[100px] justify-start"><CalendarIcon className="w-3 h-3 mr-1" />{format(dateFrom, 'dd/MM/yyyy')}</Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={dateFrom} onSelect={(date) => date && setDateFrom(date)} initialFocus /></PopoverContent></Popover>
              <Popover><PopoverTrigger asChild><Button variant="outline" size="sm" className="h-8 px-2 text-xs w-[100px] justify-start"><CalendarIcon className="w-3 h-3 mr-1" />{format(dateTo, 'dd/MM/yyyy')}</Button></PopoverTrigger><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={dateTo} onSelect={(date) => date && setDateTo(date)} initialFocus /></PopoverContent></Popover>
            </div>
          </div>
          <div className="flex items-center gap-2"><span className="text-[10px] font-medium text-slate-500 uppercase">Nº Folha</span><Input value={numeroFolha} onChange={(e) => setNumeroFolha(e.target.value)} className="h-8 w-16 text-xs" /></div>
          <div className="flex items-center gap-2 flex-1 min-w-0 w-full sm:w-auto">
            <span className="text-[10px] font-medium text-slate-500 uppercase shrink-0">Nome</span>
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}><SelectTrigger className="h-8 text-xs flex-1 max-w-md"><SelectValue placeholder="Selecione o funcionário" /></SelectTrigger><SelectContent>{employees.map((emp) => (<SelectItem key={emp.id} value={emp.id}>{emp.nome.toUpperCase()}</SelectItem>))}</SelectContent></Select>
            {selectedEmployee && (<FuncionarioInfoCard employee={selectedEmployee} schedule={schedule} companyName={getCompanyById(selectedEmployee.empresa_id)?.toString()}><Button variant="outline" size="sm" className="h-8 w-8 p-0 border-primary/30 hover:bg-primary/10" title="Ver informações do funcionário"><Users className="w-4 h-4 text-primary" /></Button></FuncionarioInfoCard>)}
          </div>
          <div className="flex items-center gap-1 flex-wrap"><Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={goToPreviousEmployee}><ChevronLeft className="w-4 h-4" /></Button><Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={goToNextEmployee}><ChevronRight className="w-4 h-4" /></Button><Button variant="outline" size="sm" className="h-8 w-8 p-0"><Search className="w-4 h-4" /></Button><Button variant="outline" size="sm" className="h-8 w-8 p-0"><Grid3X3 className="w-4 h-4" /></Button><Button variant="default" size="sm" className="h-8 px-3 text-xs">Atualizar</Button></div>
        </div>
        {/* Print-only header with logo */}
        <div className="hidden print:block px-4 py-3 border-b-2 border-black">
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
                <h1 className="text-xl font-bold uppercase tracking-wide">CARTÃO PONTO</h1>
                <p className="text-sm text-muted-foreground">{selectedEmployee?.nome?.toUpperCase()}</p>
              </div>
            </div>
            <div className="text-right text-xs">
              <p className="font-semibold">Período: {format(dateFrom, 'dd/MM/yyyy')} até {format(dateTo, 'dd/MM/yyyy')}</p>
              <p className="text-muted-foreground">Sistema de Ponto Eletrônico</p>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-auto">
          {gridRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">Selecione um funcionário para exibir o cartão ponto.</div>
          ) : (
            <table className="w-full text-[11px] border-collapse min-w-[1400px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100 border-b border-slate-300">
                  <th className="px-2 py-1.5 text-left font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[120px]">Data</th>
                  {['Entrada 1','Saída 1','Entrada 2','Saída 2','Entrada 3','Saída 3'].map(col => (
                    <th key={col} className="px-1 py-1.5 text-center font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[75px]">{col}</th>
                  ))}
                  <th className="px-1 py-1.5 text-center font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[55px]">Ajuste</th>
                  <th className="px-1 py-1.5 text-center font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[55px]">Abono 2</th>
                  <th className="px-1 py-1.5 text-center font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[55px]">Abono 3</th>
                  <th className="px-1 py-1.5 text-center font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[55px]">Abono 4</th>
                  <th className="px-1 py-1.5 text-left font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[100px]">Observações</th>
                  {['Alm.Livre','Compens.','Neutro','Folga','Refeição'].map(flag => (
                    <th key={flag} className="px-1 py-1.5 text-center font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap w-[28px]">
                      <span className="writing-mode-vertical text-[9px]">{flag}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gridRows.map((row) => {
                  const isDomingo = row.dayOfWeek === 0;
                  const isSabado = row.dayOfWeek === 6;
                  const isHoliday = !!row.specialDayName;
                  const isFolgaRow = getFlagValue(row.dateObj, 'isFolga', row.isFolga);
                  const justificativa = getJustificativa(row.dateObj);

                  const rowBg = isHoliday ? 'bg-red-50' : isFolgaRow ? 'bg-amber-50/40' : isDomingo ? 'bg-red-50/50' : isSabado ? 'bg-slate-50' : 'bg-white';

                  const timeFields: Array<'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3'> = ['e1', 's1', 'e2', 's2', 'e3', 's3'];
                  const flagFields: Array<{ field: FlagField; defaultVal: boolean }> = [
                    { field: 'almocoLivre', defaultVal: row.almocoLivre },
                    { field: 'compensado', defaultVal: row.compensado },
                    { field: 'neutro', defaultVal: row.neutro },
                    { field: 'isFolga', defaultVal: row.isFolga },
                    { field: 'refeicao', defaultVal: row.refeicao },
                  ];

                  return (
                    <tr key={row.dateObj} className={cn('border-b border-slate-200 hover:bg-blue-50/30 transition-colors', rowBg)}>
                      {/* Data */}
                      <td className={cn('px-2 py-0.5 border-r border-slate-200 whitespace-nowrap font-medium', isDomingo ? 'text-red-600' : isHoliday ? 'text-red-500' : 'text-slate-700')}>
                        {format(parseISO(row.dateObj), 'dd/MM/yyyy')} - {row.weekday}
                        {isHoliday && <span className="ml-1 text-[9px] text-red-400">({row.specialDayName})</span>}
                        {justificativa && (
                          <Badge variant="outline" className={cn('ml-1 text-[8px] px-1 py-0', JUSTIFICATIVAS_CONFIG[justificativa.tipo].color)}>
                            {JUSTIFICATIVAS_CONFIG[justificativa.tipo].label}
                          </Badge>
                        )}
                      </td>

                      {/* 6 Time cells */}
                      {timeFields.map((field) => {
                        const val = getTimeValue(row.dateObj, field, row[field]);
                        const edited = isManuallyEdited(row.dateObj, field);

                        // Se tem justificativa (Férias, Atestado, etc.), mostrar label colorido
                        if (justificativa && !val) {
                          const cfg = JUSTIFICATIVAS_CONFIG[justificativa.tipo];
                          return (
                            <td key={field} className="px-0.5 py-0.5 text-center border-r border-slate-200">
                              <span className={cn('block w-full px-1 py-0.5 rounded text-[10px] font-bold border', cfg.color)}>
                                {cfg.label}
                              </span>
                            </td>
                          );
                        }
                        
                        // Se é folga (da escala) e não tem batida registrada, mostrar "Folga" com fundo colorido
                        if (isFolgaRow && !val) {
                          return (
                            <td key={field} className="px-0.5 py-0.5 text-center border-r border-slate-200">
                              <span
                                className="block w-full px-1 py-0.5 rounded text-[10px] font-bold"
                                style={{
                                  backgroundColor: row.tipoDiaCor || '#EF5350',
                                  color: row.tipoDiaCor ? (isLightColor(row.tipoDiaCor) ? '#1e293b' : '#ffffff') : '#ffffff',
                                }}
                              >
                                Folga
                              </span>
                            </td>
                          );
                        }

                        return (
                          <td key={field} className="px-0.5 py-0.5 text-center border-r border-slate-200">
                            <ContextMenu>
                              <ContextMenuTrigger asChild>
                                <button
                                  className={cn(
                                    'w-full h-full px-1 py-0.5 rounded text-center cursor-pointer hover:bg-blue-100/50 transition-colors',
                                    edited && 'bg-yellow-100 font-semibold',
                                    val ? 'text-slate-800' : 'text-slate-300'
                                  )}
                                  onClick={() => openEditDialog(row.dateObj, field, val)}
                                  title={edited ? 'Editado manualmente' : 'Clique para editar'}
                                >
                                  {val || '--:--'}
                                  {edited && <Pencil className="inline-block ml-0.5 w-2.5 h-2.5 text-amber-500" />}
                                </button>
                              </ContextMenuTrigger>
                              <ContextMenuContent>
                                <ContextMenuLabel className="text-xs">
                                  {format(parseISO(row.dateObj), 'dd/MM/yyyy')} — {field.toUpperCase()}
                                </ContextMenuLabel>
                                <ContextMenuSeparator />
                                <ContextMenuItem onClick={() => openEditDialog(row.dateObj, field, val)}>
                                  <Pencil className="w-3 h-3 mr-2" /> Editar horário
                                </ContextMenuItem>
                                {val && (
                                  <ContextMenuItem onClick={() => deleteTime(row.dateObj, field)} className="text-red-600">
                                    <Trash2 className="w-3 h-3 mr-2" /> Excluir horário
                                  </ContextMenuItem>
                                )}
                                <ContextMenuSeparator />
                                {(Object.keys(JUSTIFICATIVAS_CONFIG) as JustificativaTipo[]).map(tipo => {
                                  const cfg = JUSTIFICATIVAS_CONFIG[tipo];
                                  const Icon = cfg.icon;
                                  return (
                                    <ContextMenuItem key={tipo} onClick={() => addJustificativa(row.dateObj, tipo)}>
                                      <Icon className="w-3 h-3 mr-2" /> {cfg.label}
                                    </ContextMenuItem>
                                  );
                                })}
                                {justificativa && (
                                  <ContextMenuItem onClick={() => removeJustificativa(row.dateObj)} className="text-red-600">
                                    <Trash2 className="w-3 h-3 mr-2" /> Remover justificativa
                                  </ContextMenuItem>
                                )}
                              </ContextMenuContent>
                            </ContextMenu>
                          </td>
                        );
                      })}

                      {/* Ajuste (mostra sigla do tipo de dia da escala) */}
                      <td className="px-1 py-0.5 text-center border-r border-slate-200">
                        {row.tipoDiaSigla ? (
                          <span
                            className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold"
                            style={{
                              backgroundColor: row.tipoDiaCor || '#e5e7eb',
                              color: row.tipoDiaCor ? (isLightColor(row.tipoDiaCor) ? '#1e293b' : '#ffffff') : '#64748b',
                            }}
                          >
                            {row.tipoDiaSigla}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-1 py-0.5 text-center border-r border-slate-200 text-slate-400">—</td>
                      <td className="px-1 py-0.5 text-center border-r border-slate-200 text-slate-400">—</td>
                      <td className="px-1 py-0.5 text-center border-r border-slate-200 text-slate-400">—</td>
                      <td className="px-1 py-0.5 border-r border-slate-200 text-slate-400 truncate max-w-[100px]">—</td>

                      {/* 5 Flag checkboxes */}
                      {flagFields.map(({ field, defaultVal }) => {
                        const checked = getFlagValue(row.dateObj, field, defaultVal);
                        const overridden = isFlagOverridden(row.dateObj, field);
                        return (
                          <td key={field} className="px-0.5 py-0.5 text-center border-r border-slate-200">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) => setFlagOverride(row.dateObj, field, !!v)}
                              className={cn('h-3.5 w-3.5', overridden && 'ring-1 ring-amber-400')}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent><DialogHeader><DialogTitle>Editar Horário</DialogTitle></DialogHeader><div className="py-4"><Input value={editValue} onChange={(e) => setEditValue(e.target.value)} placeholder="HH:MM" className="text-center text-lg" autoFocus /></div><DialogFooter><Button variant="outline" onClick={() => setEditDialogOpen(false)}>Cancelar</Button><Button onClick={saveManualEdit}>Salvar</Button></DialogFooter></DialogContent>
      </Dialog>
      <Dialog open={periodoDialogOpen} onOpenChange={setPeriodoDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plane className="w-5 h-5 text-purple-600" />
              Registrar Férias / Afastamento
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Tipo</label>
              <Select value={periodoTipo} onValueChange={(v) => setPeriodoTipo(v as JustificativaTipo)}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(JUSTIFICATIVAS_CONFIG) as JustificativaTipo[]).map(tipo => (
                    <SelectItem key={tipo} value={tipo}>
                      {JUSTIFICATIVAS_CONFIG[tipo].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Data Início</label>
                <Input type="date" value={periodoInicio} onChange={(e) => setPeriodoInicio(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Data Fim</label>
                <Input type="date" value={periodoFim} onChange={(e) => setPeriodoFim(e.target.value)} className="h-9" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Observação (opcional)</label>
              <Input value={periodoObs} onChange={(e) => setPeriodoObs(e.target.value)} placeholder="Ex: Férias coletivas" className="h-9" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPeriodoDialogOpen(false)}>Cancelar</Button>
            <Button onClick={addJustificativaPeriodo} className="gap-1 bg-purple-600 hover:bg-purple-700">
              <Plane className="w-4 h-4" />
              Aplicar Período
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
