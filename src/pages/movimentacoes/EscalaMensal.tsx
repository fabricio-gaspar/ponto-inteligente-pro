import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Calendar, Printer, FileSpreadsheet, Copy, Plus, Minus, Pencil, RefreshCw, Save, AlertTriangle } from 'lucide-react';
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
} from '@/services/databaseService';
import { Employee, Schedule, Company, EscalaMensal as EscalaMensalType, TipoDia, isScheduleMonthlyConfig, ScheduleMonthlyConfig } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import TipoDiaEditor from '@/components/horarios/TipoDiaEditor';
import GuiaEscalaMensal from '@/components/horarios/GuiaEscalaMensal';
import DistribuicaoHelper, { analisarDistribuicao } from '@/components/horarios/DistribuicaoHelper';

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
  
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [escalas, setEscalas] = useState<Map<string, EscalaMensalType>>(new Map());
  const [tiposDiaGlobal, setTiposDiaGlobal] = useState<TipoDia[]>([]);
  
  // Estados para edição de tipos de dia
  const [selectedTipoId, setSelectedTipoId] = useState<string | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingTipo, setEditingTipo] = useState<TipoDia | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  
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

  useEffect(() => {
    loadData();
  }, [ano, mes]);

  const loadData = () => {
    const allCompanies = getCompanies();
    const allEmployees = getEmployees();
    const allSchedules = getSchedules();
    
    setCompanies(allCompanies);
    
    // Filtrar apenas horários mensais
    const monthlySchedules = allSchedules.filter(s => s.tipo === 'MENSAL');
    const monthlyScheduleIds = monthlySchedules.map(s => s.id);
    
    // Coletar todos os tipos de dia de todos os horários mensais
    const allTiposDia: TipoDia[] = [];
    let firstScheduleId: string | null = null;
    
    monthlySchedules.forEach(s => {
      if (isScheduleMonthlyConfig(s.config)) {
        if (!firstScheduleId) firstScheduleId = s.id;
        s.config.tipos_dia.forEach(t => {
          if (!allTiposDia.find(x => x.id === t.id)) {
            allTiposDia.push(t);
          }
        });
      }
    });
    setTiposDiaGlobal(allTiposDia);
    setSelectedScheduleId(firstScheduleId);
    
    // Filtrar funcionários com horários mensais
    const employeesWithMonthly = allEmployees.filter(
      e => monthlyScheduleIds.includes(e.horario_id) && e.ativo
    );
    
    setEmployees(employeesWithMonthly);
    setSchedules(monthlySchedules);
    
    // Carregar escalas
    const escalaMap = new Map<string, EscalaMensalType>();
    employeesWithMonthly.forEach(emp => {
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

  // Lógica de cores conforme Secullum
  const getCellColor = (tipo: TipoDia | undefined, isSaturday: boolean, isSunday: boolean): string => {
    if (!tipo) return 'transparent';
    
    // Domingos sempre amarelo
    if (isSunday) return '#FFFF99';
    
    // Sábados amarelo se não for folga
    if (isSaturday && !tipo.is_folga) return '#FFFF99';
    
    // Folgas rosa/vermelho
    if (tipo.is_folga) return '#FFB6C1';
    
    // Almoço amarelo
    if (tipo.sigla === 'ALÇ' || tipo.nome.toLowerCase().includes('almoço')) {
      return '#FFFF99';
    }
    
    // Trabalho verde
    if (tipo.sigla === 'DIA' || tipo.nome.toLowerCase().includes('trabalh') || !tipo.is_folga) {
      return '#90EE90';
    }
    
    return tipo.cor;
  };

  // Handlers para edição de tipos de dia
  const handleAddTipoDia = () => {
    setEditingTipo(null);
    setEditDialogOpen(true);
  };

  const handleEditTipoDia = () => {
    if (!selectedTipoId) {
      toast({
        title: 'Selecione um tipo de dia',
        description: 'Clique em uma linha da tabela para selecionar.',
        variant: 'destructive',
      });
      return;
    }
    const tipo = tiposDiaGlobal.find(t => t.id === selectedTipoId);
    if (tipo) {
      setEditingTipo(tipo);
      setEditDialogOpen(true);
    }
  };

  const handleDeleteTipoDia = () => {
    if (!selectedTipoId) {
      toast({
        title: 'Selecione um tipo de dia',
        description: 'Clique em uma linha da tabela para selecionar.',
        variant: 'destructive',
      });
      return;
    }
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
    
    toast({
      title: 'Tipo de dia removido',
      description: 'O tipo de dia foi removido com sucesso.',
    });
  };

  const handleSaveTipoDia = (tipoDiaData: Omit<TipoDia, 'id'> & { id?: string }) => {
    if (!selectedScheduleId) {
      // Se não tem schedule, criar um novo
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
        <div className="grid grid-cols-[1fr_1fr_auto] gap-4 bg-card border border-border rounded-sm p-4">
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
        <div className="bg-card border border-border rounded-sm overflow-hidden">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full border-collapse text-[11px]">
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
                      Nenhum funcionário com horário mensal encontrado.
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
                          
                          return (
                            <td
                              key={dayIndex}
                              className="border border-border px-0 py-0 text-center"
                            >
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    className="w-full h-full py-1 px-1 font-bold text-[10px] cursor-pointer hover:opacity-80 transition-opacity"
                                    style={{
                                      backgroundColor: bgColor,
                                      color: '#000',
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

        {/* Tipos de Dia - Tabela Simplificada */}
        <div className="bg-card border border-border rounded-sm overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-muted/30 border-b border-border">
            <span className="text-xs font-semibold uppercase text-muted-foreground">
              Tipos de Dia (Paleta de Cores)
            </span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="h-7 w-7" onClick={handleAddTipoDia} title="Adicionar novo tipo">
                <Plus className="w-3.5 h-3.5" />
              </Button>
              <Button variant="outline" size="icon" className="h-7 w-7" onClick={handleEditTipoDia} title="Editar tipo selecionado">
                <Pencil className="w-3.5 h-3.5" />
              </Button>
              <Button variant="outline" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={handleDeleteTipoDia} title="Remover tipo selecionado">
                <Minus className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-muted/30">
                  <th className="border border-border px-3 py-2 text-center font-semibold w-[60px]">Cor</th>
                  <th className="border border-border px-3 py-2 text-center font-semibold w-[80px]">Sigla</th>
                  <th className="border border-border px-3 py-2 text-left font-semibold">Nome</th>
                  <th className="border border-border px-3 py-2 text-center font-semibold w-[80px]">Folga</th>
                </tr>
              </thead>
              <tbody>
                {tiposDiaGlobal.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center py-6 text-muted-foreground">
                      <p>Nenhum tipo de dia cadastrado.</p>
                      <p className="text-xs mt-1">Clique em "+" para adicionar turnos, folgas, etc.</p>
                    </td>
                  </tr>
                ) : (
                  tiposDiaGlobal.map((tipo) => {
                    const isSelected = selectedTipoId === tipo.id;
                    
                    return (
                      <tr 
                        key={tipo.id} 
                        className={cn(
                          "cursor-pointer transition-all hover:bg-muted/20",
                          isSelected && "bg-primary/10 ring-1 ring-inset ring-primary"
                        )}
                        onClick={() => setSelectedTipoId(tipo.id)}
                        onDoubleClick={() => {
                          setEditingTipo(tipo);
                          setEditDialogOpen(true);
                        }}
                      >
                        <td className="border border-border px-3 py-2">
                          <div className="flex justify-center">
                            <div 
                              className="w-6 h-6 rounded border border-border/50"
                              style={{ backgroundColor: tipo.cor }}
                            />
                          </div>
                        </td>
                        <td className="border border-border px-3 py-2 text-center">
                          <span 
                            className="inline-block px-2 py-0.5 rounded text-xs font-bold"
                            style={{ 
                              backgroundColor: tipo.cor,
                              color: isLightColor(tipo.cor) ? '#000' : '#fff'
                            }}
                          >
                            {tipo.sigla}
                          </span>
                        </td>
                        <td className="border border-border px-3 py-2 font-medium">
                          {tipo.nome}
                        </td>
                        <td className="border border-border px-3 py-2 text-center">
                          <span className={cn(
                            "inline-block px-2 py-0.5 rounded text-xs font-medium",
                            tipo.is_folga 
                              ? "bg-warning/20 text-warning-foreground" 
                              : "bg-muted text-muted-foreground"
                          )}>
                            {tipo.is_folga ? 'Sim' : 'Não'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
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
    </AppLayout>
  );
}
