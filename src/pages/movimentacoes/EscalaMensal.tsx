import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Calendar, Printer, FileSpreadsheet, Copy, RefreshCw, Save, AlertTriangle, Plus, Paintbrush } from 'lucide-react';
import { format, getDaysInMonth, getDay, startOfMonth, addDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  getEmployees,
  getSchedules,
  getCompanies,
  getEscalaMensal,
  createEscalaMensal,
  updateEscalaMensal,
  updateSchedule,
  getOrCreateMonthlyScheduleForCompany,
  getMonthlySchedulesForCompany,
  createMonthlyScheduleForCompany,
} from '@/services/databaseService';
import { Employee, Schedule, Company, EscalaMensal as EscalaMensalType, TipoDia, isScheduleMonthlyConfig, ScheduleMonthlyConfig } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import TipoDiaEditor from '@/components/horarios/TipoDiaEditor';
import GuiaEscalaMensal from '@/components/horarios/GuiaEscalaMensal';
import DistribuicaoHelper, { analisarDistribuicao } from '@/components/horarios/DistribuicaoHelper';
import PaletaPincel from '@/components/horarios/PaletaPincel';
import FloatingActionBar from '@/components/horarios/FloatingActionBar';
const DIAS_SEMANA_ABREV = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Helper para determinar se a cor é clara ou escura
function isLightColor(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128;
}

export default function EscalaMensal() {
  const [startDate, setStartDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [endDate, setEndDate] = useState(() => {
    const now = new Date();
    const lastDay = getDaysInMonth(now);
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${lastDay}`;
  });
  
  const [selectedCompany, setSelectedCompany] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [monthlySchedulesForCompany, setMonthlySchedulesForCompany] = useState<Schedule[]>([]);
  const [escalas, setEscalas] = useState<Map<string, EscalaMensalType>>(new Map());
  const [tiposDiaGlobal, setTiposDiaGlobal] = useState<TipoDia[]>([]);
  
  // Estados para edição de tipos de dia
  const [selectedTipoId, setSelectedTipoId] = useState<string | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingTipo, setEditingTipo] = useState<TipoDia | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  
  // Estados para criação de nova escala
  const [newScaleDialogOpen, setNewScaleDialogOpen] = useState(false);
  const [newScaleName, setNewScaleName] = useState('');
  
  // Estado do Pincel
  const [pincelAtivo, setPincelAtivo] = useState<TipoDia | null>(null);
  
  // Estados para drag-to-paint e seleção múltipla
  const [isDragging, setIsDragging] = useState(false);
  const [selectedCells, setSelectedCells] = useState<Map<string, number[]>>(new Map());
  
  const { toast } = useToast();

  // Parse dates
  const parsedStart = useMemo(() => new Date(startDate + 'T00:00:00'), [startDate]);
  const parsedEnd = useMemo(() => new Date(endDate + 'T00:00:00'), [endDate]);
  const ano = parsedStart.getFullYear();
  const mes = parsedStart.getMonth() + 1;

  // Generate days for the grid
  const daysInGrid = useMemo(() => {
    const days: { date: Date; dayNum: number; weekday: string; isSunday: boolean; isSaturday: boolean }[] = [];
    const daysCount = getDaysInMonth(parsedStart);
    const monthStart = startOfMonth(parsedStart);
    
    for (let i = 0; i < daysCount; i++) {
      const date = addDays(monthStart, i);
      const weekdayIndex = getDay(date);
      days.push({
        date,
        dayNum: i + 1,
        weekday: DIAS_SEMANA_ABREV[weekdayIndex],
        isSunday: weekdayIndex === 0,
        isSaturday: weekdayIndex === 6,
      });
    }
    return days;
  }, [parsedStart]);

  // Load initial data
  useEffect(() => {
    const allCompanies = getCompanies();
    setCompanies(allCompanies);
    
    // Se tiver empresas e nenhuma selecionada, selecionar a primeira
    if (allCompanies.length > 0 && selectedCompany === 'all') {
      // Manter 'all' como padrão
    }
  }, []);

  // Load data when company or period changes
  useEffect(() => {
    loadData();
  }, [ano, mes, selectedCompany, selectedScheduleId]);

  // Load monthly schedules when company changes
  useEffect(() => {
    if (selectedCompany && selectedCompany !== 'all') {
      const companySchedules = getMonthlySchedulesForCompany(selectedCompany);
      setMonthlySchedulesForCompany(companySchedules);
      
      // Se não há escalas para esta empresa, criar uma automaticamente
      if (companySchedules.length === 0) {
        const newSchedule = getOrCreateMonthlyScheduleForCompany(selectedCompany);
        setMonthlySchedulesForCompany([newSchedule]);
        setSelectedScheduleId(newSchedule.id);
      } else if (!selectedScheduleId || !companySchedules.find(s => s.id === selectedScheduleId)) {
        // Selecionar a primeira escala disponível
        setSelectedScheduleId(companySchedules[0].id);
      }
    } else {
      setMonthlySchedulesForCompany([]);
      setSelectedScheduleId(null);
    }
  }, [selectedCompany]);

  const loadData = () => {
    const allCompanies = getCompanies();
    const allEmployees = getEmployees();
    const allSchedules = getSchedules();
    
    setCompanies(allCompanies);
    
    // Filtrar horários mensais
    const monthlySchedules = allSchedules.filter(s => s.tipo === 'MENSAL');
    setSchedules(monthlySchedules);
    
    // Carregar tipos de dia do schedule selecionado
    if (selectedScheduleId) {
      const schedule = monthlySchedules.find(s => s.id === selectedScheduleId);
      if (schedule && isScheduleMonthlyConfig(schedule.config)) {
        setTiposDiaGlobal(schedule.config.tipos_dia || []);
      } else {
        setTiposDiaGlobal([]);
      }
    } else if (selectedCompany === 'all') {
      // Modo "Todas empresas": carregar todos os tipos de dia
      const allTiposDia: TipoDia[] = [];
      monthlySchedules.forEach(s => {
        if (isScheduleMonthlyConfig(s.config)) {
          s.config.tipos_dia.forEach(t => {
            if (!allTiposDia.find(x => x.id === t.id)) {
              allTiposDia.push(t);
            }
          });
        }
      });
      setTiposDiaGlobal(allTiposDia);
    } else {
      setTiposDiaGlobal([]);
    }
    
    // Filtrar funcionários por empresa e horário mensal
    let filteredEmps = allEmployees.filter(e => e.ativo);
    
    if (selectedCompany !== 'all') {
      filteredEmps = filteredEmps.filter(e => e.empresa_id === selectedCompany);
    }
    
    // Filtrar apenas funcionários com horários mensais
    const monthlyScheduleIds = monthlySchedules.map(s => s.id);
    filteredEmps = filteredEmps.filter(e => monthlyScheduleIds.includes(e.horario_id));
    
    setEmployees(filteredEmps);
    
    // Carregar escalas
    const escalaMap = new Map<string, EscalaMensalType>();
    filteredEmps.forEach(emp => {
      const escala = getEscalaMensal(emp.id, ano, mes);
      if (escala) {
        escalaMap.set(emp.id, escala);
      }
    });
    setEscalas(escalaMap);
  };

  const getScheduleForEmployee = (emp: Employee): Schedule | undefined => {
    return schedules.find(s => s.id === emp.horario_id);
  };

  const getTiposDia = (schedule: Schedule): TipoDia[] => {
    if (isScheduleMonthlyConfig(schedule.config)) {
      return schedule.config.tipos_dia || [];
    }
    return [];
  };

  const getEscalaPadrao = (schedule: Schedule): string[] => {
    if (isScheduleMonthlyConfig(schedule.config)) {
      return schedule.config.escala_padrao || [];
    }
    return [];
  };

  const getEscalaDias = useCallback((empId: string, schedule?: Schedule): string[] => {
    const escala = escalas.get(empId);
    if (escala) {
      return escala.dias;
    }
    if (schedule) {
      return getEscalaPadrao(schedule);
    }
    // Fallback: try to find schedule
    const emp = employees.find(e => e.id === empId);
    if (emp) {
      const s = schedules.find(sc => sc.id === emp.horario_id);
      if (s) return getEscalaPadrao(s);
    }
    return [];
  }, [escalas, employees, schedules]);

  const handleDayChange = (empId: string, dayIndex: number, tipoId: string) => {
    const emp = employees.find(e => e.id === empId);
    if (!emp) return;
    
    const schedule = getScheduleForEmployee(emp);
    if (!schedule) return;
    
    let escala = escalas.get(empId);
    
    if (!escala) {
      const newEscala = createEscalaMensal({
        employee_id: empId,
        horario_id: schedule.id,
        ano,
        mes,
        dias: [...getEscalaPadrao(schedule)],
      });
      escala = newEscala;
    }
    
    const newDias = [...escala.dias];
    newDias[dayIndex] = tipoId;
    
    const updated = updateEscalaMensal(escala.id, { dias: newDias });
    if (updated) {
      setEscalas(prev => new Map(prev.set(empId, updated)));
      setHasUnsavedChanges(true);
    }
  };

  // Lógica de cores - PRIORIZA a cor definida no tipo de dia
  const getCellColor = (tipo: TipoDia | undefined, isSaturday: boolean, isSunday: boolean): string => {
    // Se tem tipo definido, SEMPRE usar a cor do tipo
    if (tipo && tipo.cor) {
      return tipo.cor;
    }
    
    // Fallback apenas para células sem tipo definido
    return 'transparent';
  };

  // Handlers para drag-to-paint
  const handleCellMouseDown = (empId: string, dayIndex: number, e: React.MouseEvent) => {
    if (!pincelAtivo) return;
    e.preventDefault();
    setIsDragging(true);
    // Aplicar imediatamente na célula inicial
    handleDayChange(empId, dayIndex, pincelAtivo.id);
  };

  const handleCellMouseEnter = (empId: string, dayIndex: number) => {
    if (!isDragging || !pincelAtivo) return;
    handleDayChange(empId, dayIndex, pincelAtivo.id);
  };

  const handleCellMouseUp = () => {
    setIsDragging(false);
  };

  // Handler para seleção múltipla com Ctrl+Click
  const handleCellCtrlClick = (empId: string, dayIndex: number, e: React.MouseEvent) => {
    if (!e.ctrlKey && !e.metaKey) return false;
    
    e.preventDefault();
    setSelectedCells(prev => {
      const newMap = new Map(prev);
      const empSelected = newMap.get(empId) || [];
      
      if (empSelected.includes(dayIndex)) {
        // Remove da seleção
        const filtered = empSelected.filter(d => d !== dayIndex);
        if (filtered.length === 0) {
          newMap.delete(empId);
        } else {
          newMap.set(empId, filtered);
        }
      } else {
        // Adiciona à seleção
        newMap.set(empId, [...empSelected, dayIndex]);
      }
      
      return newMap;
    });
    return true;
  };

  // Contar total de células selecionadas
  const totalSelectedCells = useMemo(() => {
    let count = 0;
    selectedCells.forEach(days => {
      count += days.length;
    });
    return count;
  }, [selectedCells]);

  // Aplicar tipo a todas células selecionadas
  const handleApplyToSelected = (tipoId: string) => {
    selectedCells.forEach((days, empId) => {
      days.forEach(dayIndex => {
        handleDayChange(empId, dayIndex, tipoId);
      });
    });
    setSelectedCells(new Map());
  };

  // Limpar seleção
  const handleClearSelection = () => {
    setSelectedCells(new Map());
  };

  // Preenchimento rápido por dia da semana
  const handleQuickFill = (tipoId: string, diasSemana: number[]) => {
    filteredEmployees.forEach(emp => {
      daysInGrid.forEach((day, idx) => {
        if (diasSemana.includes(getDay(day.date))) {
          handleDayChange(emp.id, idx, tipoId);
        }
      });
    });
    
    toast({
      title: 'Preenchimento aplicado',
      description: `Tipo aplicado a ${diasSemana.length === 7 ? 'todos os dias' : diasSemana.length === 1 ? 'todos os ' + DIAS_SEMANA_ABREV[diasSemana[0]] : 'dias selecionados'} do mês.`,
    });
  };

  // Verificar se célula está selecionada
  const isCellSelected = (empId: string, dayIndex: number): boolean => {
    const empSelected = selectedCells.get(empId);
    return empSelected?.includes(dayIndex) || false;
  };

  // Handlers para edição de tipos de dia
  const handleAddTipoDia = () => {
    // Garantir que existe um schedule mensal antes de adicionar
    if (!selectedScheduleId && selectedCompany !== 'all') {
      const schedule = getOrCreateMonthlyScheduleForCompany(selectedCompany);
      setSelectedScheduleId(schedule.id);
      setMonthlySchedulesForCompany(prev => [...prev, schedule]);
    } else if (selectedCompany === 'all') {
      toast({
        title: 'Selecione uma empresa',
        description: 'Para criar tipos de dia, selecione uma empresa específica no filtro.',
        variant: 'destructive',
      });
      return;
    }
    setEditingTipo(null);
    setEditDialogOpen(true);
  };

  const handleEditTipoDia = (tipo: TipoDia) => {
    setEditingTipo(tipo);
    setEditDialogOpen(true);
  };

  const handleDeleteTipoDia = (tipo: TipoDia) => {
    setSelectedTipoId(tipo.id);
    setDeleteDialogOpen(true);
  };

  const confirmDeleteTipoDia = () => {
    if (!selectedTipoId || !selectedScheduleId) return;
    
    const schedule = schedules.find(s => s.id === selectedScheduleId);
    if (!schedule || !isScheduleMonthlyConfig(schedule.config)) return;
    
    const newTipos = schedule.config.tipos_dia.filter(t => t.id !== selectedTipoId);
    const newConfig: ScheduleMonthlyConfig = {
      ...schedule.config,
      tipos_dia: newTipos,
    };
    
    updateSchedule(schedule.id, { config: newConfig });
    setTiposDiaGlobal(newTipos);
    setSelectedTipoId(null);
    setDeleteDialogOpen(false);
    
    // Se o tipo removido era o pincel ativo, desativar
    if (pincelAtivo?.id === selectedTipoId) {
      setPincelAtivo(null);
    }
    
    toast({
      title: 'Tipo de dia removido',
      description: 'O tipo de dia foi removido com sucesso.',
    });
  };

  const handleSaveTipoDia = (tipoDiaData: Omit<TipoDia, 'id'> & { id?: string }) => {
    if (!selectedScheduleId) {
      toast({
        title: 'Erro',
        description: 'Nenhum horário mensal encontrado para salvar o tipo de dia.',
        variant: 'destructive',
      });
      return;
    }
    
    const schedule = schedules.find(s => s.id === selectedScheduleId);
    if (!schedule || !isScheduleMonthlyConfig(schedule.config)) return;
    
    const tipoCompleto: TipoDia = {
      id: tipoDiaData.id || `tipo-${Date.now()}`,
      sigla: tipoDiaData.sigla,
      nome: tipoDiaData.nome,
      cor: tipoDiaData.cor,
      entrada1: tipoDiaData.entrada1,
      saida1: tipoDiaData.saida1,
      entrada2: tipoDiaData.entrada2,
      saida2: tipoDiaData.saida2,
      entrada3: tipoDiaData.entrada3,
      saida3: tipoDiaData.saida3,
      carga: tipoDiaData.carga,
      is_folga: tipoDiaData.is_folga,
      is_extra: tipoDiaData.is_extra,
      tempo_mais_menos: tipoDiaData.tempo_mais_menos || '',
      tolerancia_extra: tipoDiaData.tolerancia_extra || 5,
      tolerancia_falta: tipoDiaData.tolerancia_falta || 5,
      almoco_livre: tipoDiaData.almoco_livre || false,
      compensado: tipoDiaData.compensado || false,
      neutro: tipoDiaData.neutro || false,
      fechamento: tipoDiaData.fechamento || '0',
      somar_t: tipoDiaData.somar_t || false,
    };
    
    let newTipos: TipoDia[];
    if (editingTipo) {
      // Editar existente
      newTipos = schedule.config.tipos_dia.map(t => 
        t.id === editingTipo.id ? tipoCompleto : t
      );
    } else {
      // Adicionar novo
      newTipos = [...schedule.config.tipos_dia, tipoCompleto];
    }
    
    const newConfig: ScheduleMonthlyConfig = {
      ...schedule.config,
      tipos_dia: newTipos,
    };
    
    updateSchedule(schedule.id, { config: newConfig });
    setTiposDiaGlobal(newTipos);
    
    toast({
      title: editingTipo ? 'Tipo de dia atualizado' : 'Tipo de dia criado',
      description: `O tipo "${tipoCompleto.nome}" foi salvo com sucesso.`,
    });
  };

  // Handler para criar nova escala mensal
  const handleCreateNewScale = () => {
    if (!selectedCompany || selectedCompany === 'all') {
      toast({
        title: 'Selecione uma empresa',
        description: 'Para criar uma nova escala, selecione uma empresa específica.',
        variant: 'destructive',
      });
      return;
    }
    
    if (!newScaleName.trim()) {
      toast({
        title: 'Nome inválido',
        description: 'Digite um nome para a nova escala.',
        variant: 'destructive',
      });
      return;
    }
    
    const newSchedule = createMonthlyScheduleForCompany(selectedCompany, newScaleName.trim());
    setMonthlySchedulesForCompany(prev => [...prev, newSchedule]);
    setSelectedScheduleId(newSchedule.id);
    setNewScaleDialogOpen(false);
    setNewScaleName('');
    
    // Recarregar todos os schedules
    const allSchedules = getSchedules();
    setSchedules(allSchedules.filter(s => s.tipo === 'MENSAL'));
    
    toast({
      title: 'Escala criada',
      description: `A escala "${newScaleName}" foi criada com sucesso.`,
    });
  };

  // Filtered employees
  const filteredEmployees = useMemo(() => {
    return employees.filter(emp => {
      if (selectedCompany !== 'all' && emp.empresa_id !== selectedCompany) return false;
      if (selectedDepartment !== 'all' && emp.departamento !== selectedDepartment) return false;
      return true;
    });
  }, [employees, selectedCompany, selectedDepartment]);

  // Unique departments
  const departments = useMemo(() => {
    const deps = new Set<string>();
    employees.forEach(e => {
      if (e.departamento) deps.add(e.departamento);
    });
    return Array.from(deps);
  }, [employees]);

  // Get selected schedule name for display
  const selectedScheduleName = useMemo(() => {
    if (!selectedScheduleId) return null;
    const schedule = schedules.find(s => s.id === selectedScheduleId);
    return schedule?.descricao || null;
  }, [selectedScheduleId, schedules]);

  // Get selected company name for display
  const selectedCompanyName = useMemo(() => {
    if (selectedCompany === 'all') return null;
    const company = companies.find(c => c.id === selectedCompany);
    return company?.nome || null;
  }, [selectedCompany, companies]);

  // Análise de distribuição para alertas visuais
  const distribuicaoAnalise = useMemo(() => {
    return analisarDistribuicao(
      filteredEmployees,
      tiposDiaGlobal,
      daysInGrid.length,
      (empId) => getEscalaDias(empId)
    );
  }, [filteredEmployees, tiposDiaGlobal, daysInGrid.length, getEscalaDias]);

  // Handler para salvar tudo
  const handleSaveAll = () => {
    // Todas as alterações já são salvas em tempo real no localStorage
    // Este botão serve para dar feedback ao usuário
    setHasUnsavedChanges(false);
    toast({
      title: 'Escalas salvas',
      description: 'Todas as alterações foram confirmadas com sucesso.',
    });
  };

  // Verificar alerta para um dia específico
  const getAlertaForDay = (dayIndex: number) => {
    return distribuicaoAnalise.find(a => a.dia === dayIndex);
  };

  return (
    <AppLayout>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between bg-card border border-border rounded-sm px-4 py-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-muted-foreground" />
            <h1 className="text-base font-semibold text-foreground uppercase tracking-wide">
              Escalas Mensais
            </h1>
          </div>
          <div className="flex items-center gap-1">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button 
                    variant={hasUnsavedChanges ? "default" : "outline"}
                    size="sm"
                    className={cn(
                      "h-8 gap-1",
                      hasUnsavedChanges && "bg-warning hover:bg-warning/90 text-warning-foreground"
                    )}
                    onClick={handleSaveAll}
                  >
                    <Save className="w-4 h-4" />
                    Salvar
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {hasUnsavedChanges ? 'Há alterações pendentes' : 'Todas alterações salvas'}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button variant="outline" size="icon" className="h-8 w-8">
              <Copy className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="icon" className="h-8 w-8">
              <Printer className="w-4 h-4" />
            </Button>
            <Button variant="default" size="icon" className="h-8 w-8">
              <FileSpreadsheet className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-4 bg-card border border-border rounded-sm p-4">
          <div className="space-y-1">
            <Label className="form-label-sm">Empresa</Label>
            <Select value={selectedCompany} onValueChange={setSelectedCompany}>
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {companies.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          <div className="space-y-1">
            <Label className="form-label-sm">Departamento</Label>
            <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                {departments.map(d => (
                  <SelectItem key={d} value={d}>{d}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          {/* Seletor de Escala Mensal */}
          <div className="space-y-1">
            <Label className="form-label-sm">Escala Mensal</Label>
            <div className="flex gap-2">
              <Select 
                value={selectedScheduleId || ''} 
                onValueChange={setSelectedScheduleId}
                disabled={selectedCompany === 'all'}
              >
                <SelectTrigger className="h-8 text-sm flex-1">
                  <SelectValue placeholder={selectedCompany === 'all' ? 'Selecione empresa' : 'Selecione escala'} />
                </SelectTrigger>
                <SelectContent>
                  {monthlySchedulesForCompany.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.descricao}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button 
                      variant="outline" 
                      size="icon" 
                      className="h-8 w-8 shrink-0"
                      onClick={() => setNewScaleDialogOpen(true)}
                      disabled={selectedCompany === 'all'}
                    >
                      <Plus className="w-4 h-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Nova Escala Mensal</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>
          
          <div className="space-y-1">
            <Label className="form-label-sm">Período</Label>
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 text-sm w-36"
              />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 text-sm w-36"
              />
              <Button variant="outline" size="sm" className="h-8" onClick={loadData}>
                <RefreshCw className="w-4 h-4 mr-1" />
                Atualizar
              </Button>
            </div>
          </div>
        </div>

        {/* Guia de Uso + Análise de Distribuição */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GuiaEscalaMensal />
          <DistribuicaoHelper
            employees={filteredEmployees}
            escalas={escalas}
            tiposDia={tiposDiaGlobal}
            daysCount={daysInGrid.length}
            getEscalaDias={(empId) => getEscalaDias(empId)}
          />
        </div>

        {/* Main Grid Table */}
        <div 
          className={cn(
            "bg-card border border-border rounded-sm overflow-hidden",
            pincelAtivo && "ring-2 ring-primary"
          )}
          onMouseUp={handleCellMouseUp}
          onMouseLeave={handleCellMouseUp}
        >
          <div className="overflow-x-auto scrollbar-thin">
            <table className={cn(
              "w-full border-collapse text-[11px] select-none",
              pincelAtivo && "cursor-crosshair"
            )}>
              <thead>
                <tr className="bg-muted/50">
                  <th className="sticky left-0 z-20 bg-muted/50 border border-border px-2 py-1.5 text-left font-semibold min-w-[200px]">
                    Funcionário
                  </th>
                  <th className="sticky left-[200px] z-20 bg-muted/50 border border-border px-2 py-1.5 text-left font-semibold min-w-[160px]">
                    Horário Padrão
                  </th>
                  {daysInGrid.map((day, idx) => {
                    const alerta = getAlertaForDay(idx);
                    return (
                      <th
                        key={idx}
                        className={cn(
                          "border border-border px-1 py-1.5 text-center font-medium min-w-[40px] relative",
                          day.isSunday && "bg-warning/30 text-warning-foreground",
                          alerta?.alerta === 'warning' && "ring-2 ring-inset ring-warning",
                          alerta?.alerta === 'critical' && "ring-2 ring-inset ring-destructive"
                        )}
                      >
                        <div className="flex flex-col items-center leading-tight">
                          <span>{String(day.dayNum).padStart(2, '0')}/{MESES_ABREV[parsedStart.getMonth()]}</span>
                          <span className="text-[9px] opacity-70">{day.weekday}</span>
                        </div>
                        {alerta?.alerta === 'critical' && (
                          <AlertTriangle className="w-3 h-3 text-destructive absolute -top-1 -right-1" />
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={daysInGrid.length + 2} className="text-center py-8 text-muted-foreground">
                      {selectedCompany === 'all' 
                        ? 'Selecione uma empresa para ver os funcionários e gerenciar a escala.'
                        : 'Nenhum funcionário com horário mensal encontrado para esta empresa.'}
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp) => {
                    const schedule = getScheduleForEmployee(emp);
                    if (!schedule) return null;
                    
                    const tiposDia = getTiposDia(schedule);
                    const dias = getEscalaDias(emp.id, schedule);
                    
                    return (
                      <tr key={emp.id} className="hover:bg-muted/20">
                        <td className="sticky left-0 z-10 bg-card border border-border px-2 py-1 font-medium whitespace-nowrap">
                          {emp.nome.toUpperCase()}
                        </td>
                        <td className="sticky left-[200px] z-10 bg-card border border-border px-2 py-1 text-muted-foreground whitespace-nowrap">
                          {schedule.numero} - {schedule.descricao.toUpperCase()}
                        </td>
                        {daysInGrid.map((day, dayIndex) => {
                          const tipoId = dias[dayIndex] || '';
                          const tipo = tiposDia.find(t => t.id === tipoId);
                          const bgColor = getCellColor(tipo, day.isSaturday, day.isSunday);
                          const isSelected = isCellSelected(emp.id, dayIndex);
                          
                          // Modo Pincel: suporta drag-to-paint
                          if (pincelAtivo) {
                            return (
                              <td
                                key={dayIndex}
                                className={cn(
                                  "border border-border px-0 py-0 text-center",
                                  isSelected && "ring-2 ring-inset ring-primary"
                                )}
                                onMouseDown={(e) => handleCellMouseDown(emp.id, dayIndex, e)}
                                onMouseEnter={() => handleCellMouseEnter(emp.id, dayIndex)}
                              >
                                <div
                                  className={cn(
                                    "w-full h-full py-1 px-1 font-bold text-[10px] transition-all",
                                    "hover:brightness-90"
                                  )}
                                  style={{
                                    backgroundColor: bgColor,
                                    color: tipo && isLightColor(tipo.cor) ? '#000' : tipo ? '#fff' : '#000',
                                  }}
                                >
                                  {tipo?.sigla || ''}
                                </div>
                              </td>
                            );
                          }
                          
                          // Modo Normal: popover para escolher ou Ctrl+Click para seleção
                          return (
                            <td
                              key={dayIndex}
                              className={cn(
                                "border border-border px-0 py-0 text-center",
                                isSelected && "ring-2 ring-inset ring-primary"
                              )}
                            >
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    className="w-full h-full py-1 px-1 font-bold text-[10px] cursor-pointer hover:brightness-90 transition-all"
                                    style={{
                                      backgroundColor: bgColor,
                                      color: tipo && isLightColor(tipo.cor) ? '#000' : tipo ? '#fff' : '#000',
                                    }}
                                    onClick={(e) => {
                                      if (handleCellCtrlClick(emp.id, dayIndex, e)) {
                                        return;
                                      }
                                    }}
                                  >
                                    {tipo?.sigla || ''}
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-2" align="center">
                                  <div className="flex flex-wrap gap-1 max-w-[200px]">
                                    {tiposDia.map(t => (
                                      <button
                                        key={t.id}
                                        type="button"
                                        className="flex items-center gap-1 px-2 py-1 rounded hover:bg-muted transition-colors text-xs"
                                        onClick={() => handleDayChange(emp.id, dayIndex, t.id)}
                                      >
                                        <span
                                          className="inline-block w-4 h-4 rounded-sm border"
                                          style={{ backgroundColor: t.cor }}
                                        />
                                        <span className="font-medium">{t.sigla}</span>
                                      </button>
                                    ))}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Nova Paleta de Cores com Pincel */}
        <div className="space-y-2">
          {/* Indicador de escala/empresa selecionada */}
          {selectedScheduleName && selectedCompanyName && (
            <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-sm border border-border">
              <Paintbrush className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium text-foreground">
                Paleta: {selectedScheduleName}
              </span>
              <span className="text-sm text-muted-foreground">
                ({selectedCompanyName})
              </span>
            </div>
          )}
          
          <PaletaPincel
            tiposDia={tiposDiaGlobal}
            pincelAtivo={pincelAtivo}
            onPincelSelect={setPincelAtivo}
            onAdd={handleAddTipoDia}
            onEdit={handleEditTipoDia}
            onDelete={handleDeleteTipoDia}
            onQuickFill={handleQuickFill}
          />
        </div>

        {/* Barra de Ação Flutuante para Seleção Múltipla */}
        <FloatingActionBar
          selectedCount={totalSelectedCells}
          tiposDia={tiposDiaGlobal}
          onApplyTipo={handleApplyToSelected}
          onClear={handleClearSelection}
        />
      </div>

      {/* Editor Dialog */}
      <TipoDiaEditor
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        tipoDia={editingTipo}
        onSave={handleSaveTipoDia}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja remover este tipo de dia? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteTipoDia} className="bg-destructive text-destructive-foreground">
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Nova Escala Dialog */}
      <Dialog open={newScaleDialogOpen} onOpenChange={setNewScaleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova Escala Mensal</DialogTitle>
            <DialogDescription>
              Crie uma nova escala mensal para a empresa selecionada. Cada escala terá sua própria paleta de cores.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="scaleName">Nome da Escala</Label>
              <Input
                id="scaleName"
                placeholder="Ex: Turno Noturno, Escala Folguistas..."
                value={newScaleName}
                onChange={(e) => setNewScaleName(e.target.value)}
              />
            </div>
            {selectedCompanyName && (
              <p className="text-sm text-muted-foreground">
                Esta escala será criada para: <strong>{selectedCompanyName}</strong>
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewScaleDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleCreateNewScale}>
              Criar Escala
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
