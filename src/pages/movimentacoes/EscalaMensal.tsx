import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Calendar, Printer, FileSpreadsheet, Copy, RefreshCw, Save, AlertTriangle, Plus, Paintbrush, Users } from 'lucide-react';
import { format, getDaysInMonth, getDay, startOfMonth, addDays } from 'date-fns';
import { getEmployees, getSchedules, getCompanies, getEscalaMensal, createEscalaMensal, updateEscalaMensal, updateSchedule, getOrCreateMonthlyScheduleForCompany, getMonthlySchedulesForCompany, createMonthlyScheduleForCompany } from '@/services/databaseService';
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

function isLightColor(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128;
}

export default function EscalaMensal() {
  const [startDate, setStartDate] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`; });
  const [endDate, setEndDate] = useState(() => { const now = new Date(); const lastDay = getDaysInMonth(now); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${lastDay}`; });
  const [selectedCompany, setSelectedCompany] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [monthlySchedulesForCompany, setMonthlySchedulesForCompany] = useState<Schedule[]>([]);
  const [escalas, setEscalas] = useState<Map<string, EscalaMensalType>>(new Map());
  const [tiposDiaGlobal, setTiposDiaGlobal] = useState<TipoDia[]>([]);
  const [selectedTipoId, setSelectedTipoId] = useState<string | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingTipo, setEditingTipo] = useState<TipoDia | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [newScaleDialogOpen, setNewScaleDialogOpen] = useState(false);
  const [newScaleName, setNewScaleName] = useState('');
  const [pincelAtivo, setPincelAtivo] = useState<TipoDia | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedCells, setSelectedCells] = useState<Map<string, number[]>>(new Map());
  const [popoverCell, setPopoverCell] = useState<{ empId: string; dayIndex: number } | null>(null);
  const [applyDeptDialogOpen, setApplyDeptDialogOpen] = useState(false);
  const [applyDeptScheduleId, setApplyDeptScheduleId] = useState<string>('');
  const { toast } = useToast();

  const parsedStart = useMemo(() => new Date(startDate + 'T00:00:00'), [startDate]);
  const parsedEnd = useMemo(() => new Date(endDate + 'T00:00:00'), [endDate]);
  const ano = parsedStart.getFullYear();
  const mes = parsedStart.getMonth() + 1;

  const daysInGrid = useMemo(() => {
    const days: { date: Date; dayNum: number; weekday: string; isSunday: boolean; isSaturday: boolean }[] = [];
    const daysCount = getDaysInMonth(parsedStart);
    const monthStart = startOfMonth(parsedStart);
    for (let i = 0; i < daysCount; i++) {
      const date = addDays(monthStart, i);
      const weekdayIndex = getDay(date);
      days.push({ date, dayNum: i + 1, weekday: DIAS_SEMANA_ABREV[weekdayIndex], isSunday: weekdayIndex === 0, isSaturday: weekdayIndex === 6 });
    }
    return days;
  }, [parsedStart]);

  useEffect(() => {
    const load = async () => {
      const allCompanies = await getCompanies();
      setCompanies(allCompanies);
      // Auto-select if only one company
      if (allCompanies.length === 1) {
        setSelectedCompany(allCompanies[0].id);
      }
    };
    load();
  }, []);

  useEffect(() => { loadData(); }, [ano, mes, selectedCompany, selectedScheduleId]);

  useEffect(() => {
    const loadMonthly = async () => {
      if (selectedCompany && selectedCompany !== 'all') {
        const companySchedules = await getMonthlySchedulesForCompany(selectedCompany);
        setMonthlySchedulesForCompany(companySchedules);
        if (companySchedules.length === 0) {
          const newSchedule = await getOrCreateMonthlyScheduleForCompany(selectedCompany);
          setMonthlySchedulesForCompany([newSchedule]);
          setSelectedScheduleId(newSchedule.id);
        } else if (!selectedScheduleId || !companySchedules.find(s => s.id === selectedScheduleId)) {
          setSelectedScheduleId(companySchedules[0].id);
        }
      } else {
        setMonthlySchedulesForCompany([]);
        setSelectedScheduleId(null);
      }
    };
    loadMonthly();
  }, [selectedCompany]);

  const loadData = async () => {
    const [allCompanies, allEmployees, allSchedules] = await Promise.all([getCompanies(), getEmployees(), getSchedules()]);
    setCompanies(allCompanies);
    const monthlySchedules = allSchedules.filter(s => s.tipo === 'MENSAL');
    setSchedules(monthlySchedules);

    if (selectedScheduleId) {
      const schedule = monthlySchedules.find(s => s.id === selectedScheduleId);
      if (schedule && isScheduleMonthlyConfig(schedule.config)) {
        setTiposDiaGlobal(schedule.config.tipos_dia || []);
      } else {
        setTiposDiaGlobal([]);
      }
    } else if (selectedCompany === 'all') {
      const allTiposDia: TipoDia[] = [];
      monthlySchedules.forEach(s => {
        if (isScheduleMonthlyConfig(s.config)) {
          s.config.tipos_dia.forEach(t => { if (!allTiposDia.find(x => x.id === t.id)) allTiposDia.push(t); });
        }
      });
      setTiposDiaGlobal(allTiposDia);
    } else {
      setTiposDiaGlobal([]);
    }

    let filteredEmps = allEmployees.filter(e => e.ativo);
    if (selectedCompany !== 'all') filteredEmps = filteredEmps.filter(e => e.empresa_id === selectedCompany);
    // Filtrar apenas funcionários vinculados a horários MENSAIS
    const monthlyScheduleIds = new Set(monthlySchedules.map(s => s.id));
    filteredEmps = filteredEmps.filter(e => monthlyScheduleIds.has(e.horario_id));
    setEmployees(filteredEmps);

    const escalaMap = new Map<string, EscalaMensalType>();
    for (const emp of filteredEmps) {
      const escala = await getEscalaMensal(emp.id, ano, mes);
      if (escala) escalaMap.set(emp.id, escala);
    }
    setEscalas(escalaMap);
  };

  const getScheduleForEmployee = (emp: Employee): Schedule | undefined => {
    // First check if employee is linked to a MENSAL schedule
    const empSchedule = schedules.find(s => s.id === emp.horario_id);
    if (empSchedule) return empSchedule;
    // Otherwise use the selected monthly schedule
    if (selectedScheduleId) return schedules.find(s => s.id === selectedScheduleId);
    return undefined;
  };
  const getTiposDia = (schedule: Schedule): TipoDia[] => isScheduleMonthlyConfig(schedule.config) ? schedule.config.tipos_dia || [] : [];
  const getEscalaPadrao = (schedule: Schedule): string[] => isScheduleMonthlyConfig(schedule.config) ? schedule.config.escala_padrao || [] : [];

  const getEscalaDias = useCallback((empId: string, schedule?: Schedule): string[] => {
    const escala = escalas.get(empId);
    if (escala) return escala.dias;
    if (schedule) return getEscalaPadrao(schedule);
    const emp = employees.find(e => e.id === empId);
    if (emp) {
      const s = schedules.find(sc => sc.id === emp.horario_id);
      if (s) return getEscalaPadrao(s);
    }
    return [];
  }, [escalas, employees, schedules]);

  const handleDayChange = async (empId: string, dayIndex: number, tipoId: string) => {
    const emp = employees.find(e => e.id === empId);
    if (!emp) return;
    const schedule = getScheduleForEmployee(emp);
    if (!schedule) return;
    let escala = escalas.get(empId);
    if (!escala) {
      escala = await createEscalaMensal({ employee_id: empId, horario_id: schedule.id, ano, mes, dias: [...getEscalaPadrao(schedule)] });
    }
    const newDias = [...escala.dias];
    newDias[dayIndex] = tipoId;
    const updated = await updateEscalaMensal(escala.id, { dias: newDias });
    if (updated) {
      setEscalas(prev => new Map(prev.set(empId, updated)));
      setHasUnsavedChanges(true);
    }
  };

  const getCellColor = (tipo: TipoDia | undefined, isSaturday: boolean, isSunday: boolean): string => {
    if (tipo && tipo.cor) return tipo.cor;
    return 'transparent';
  };

  // ============= TIPO DIA CRUD HANDLERS =============

  const handleAddTipoDia = () => {
    setEditingTipo(null);
    setEditDialogOpen(true);
  };

  const handleEditTipoDia = (tipo: TipoDia) => {
    setEditingTipo(tipo);
    setEditDialogOpen(true);
  };

  const handleDeleteTipoDia = async (tipo: TipoDia) => {
    if (!selectedScheduleId) {
      toast({ title: 'Selecione uma escala', description: 'Selecione uma empresa e escala para gerenciar tipos de dia.', variant: 'destructive' });
      return;
    }
    const schedule = schedules.find(s => s.id === selectedScheduleId);
    if (!schedule || !isScheduleMonthlyConfig(schedule.config)) return;

    const updatedTipos = schedule.config.tipos_dia.filter(t => t.id !== tipo.id);
    const updatedConfig: ScheduleMonthlyConfig = { ...schedule.config, tipos_dia: updatedTipos };
    await updateSchedule(selectedScheduleId, { config: updatedConfig as any });
    setTiposDiaGlobal(updatedTipos);
    if (pincelAtivo?.id === tipo.id) setPincelAtivo(null);
    toast({ title: 'Tipo removido', description: `"${tipo.nome}" foi removido da paleta.` });
  };

  const handleSaveTipoDia = async (tipoDia: Omit<TipoDia, 'id'> & { id?: string }) => {
    if (!selectedScheduleId) {
      toast({ title: 'Selecione uma escala', description: 'Selecione uma empresa e escala para gerenciar tipos de dia.', variant: 'destructive' });
      return;
    }
    const schedule = schedules.find(s => s.id === selectedScheduleId);
    if (!schedule || !isScheduleMonthlyConfig(schedule.config)) return;

    let updatedTipos: TipoDia[];
    const fullTipo = tipoDia as TipoDia;

    if (editingTipo) {
      // Update existing
      updatedTipos = schedule.config.tipos_dia.map(t => t.id === fullTipo.id ? fullTipo : t);
    } else {
      // Add new
      updatedTipos = [...schedule.config.tipos_dia, fullTipo];
    }

    const updatedConfig: ScheduleMonthlyConfig = { ...schedule.config, tipos_dia: updatedTipos };
    await updateSchedule(selectedScheduleId, { config: updatedConfig as any });
    setTiposDiaGlobal(updatedTipos);
    setEditDialogOpen(false);
    setEditingTipo(null);
    toast({ title: editingTipo ? 'Tipo atualizado' : 'Tipo criado', description: `"${fullTipo.nome}" salvo com sucesso.` });
  };

  // ============= QUICK FILL =============

  const handleQuickFill = async (tipoId: string, diasSemana: number[]) => {
    for (const emp of filteredEmployees) {
      for (let dayIndex = 0; dayIndex < daysInGrid.length; dayIndex++) {
        const weekdayIndex = getDay(daysInGrid[dayIndex].date);
        if (diasSemana.includes(weekdayIndex)) {
          await handleDayChange(emp.id, dayIndex, tipoId);
        }
      }
    }
    toast({ title: 'Preenchimento rápido', description: `Tipo aplicado a ${filteredEmployees.length} funcionário(s).` });
  };

  // ============= CELL INTERACTION =============

  const handleCellMouseDown = (empId: string, dayIndex: number, e: React.MouseEvent) => {
    if (!pincelAtivo) return;
    e.preventDefault();
    setIsDragging(true);
    handleDayChange(empId, dayIndex, pincelAtivo.id);
  };

  const handleCellMouseEnter = (empId: string, dayIndex: number) => {
    if (!isDragging || !pincelAtivo) return;
    handleDayChange(empId, dayIndex, pincelAtivo.id);
  };

  const handleCellMouseUp = () => setIsDragging(false);

  const handleCellCtrlClick = (empId: string, dayIndex: number, e: React.MouseEvent) => {
    if (!e.ctrlKey && !e.metaKey) return false;
    e.preventDefault();
    setSelectedCells(prev => {
      const newMap = new Map(prev);
      const empSelected = newMap.get(empId) || [];
      if (empSelected.includes(dayIndex)) {
        const filtered = empSelected.filter(d => d !== dayIndex);
        if (filtered.length === 0) newMap.delete(empId); else newMap.set(empId, filtered);
      } else {
        newMap.set(empId, [...empSelected, dayIndex]);
      }
      return newMap;
    });
    return true;
  };

  const isCellSelected = (empId: string, dayIndex: number): boolean => {
    const empSelected = selectedCells.get(empId);
    return empSelected?.includes(dayIndex) || false;
  };

  const handleCreateNewScale = async () => {
    if (!selectedCompany || selectedCompany === 'all') { toast({ title: 'Selecione uma empresa', description: 'Para criar uma nova escala, selecione uma empresa específica.', variant: 'destructive' }); return; }
    if (!newScaleName.trim()) { toast({ title: 'Nome inválido', description: 'Digite um nome para a nova escala.', variant: 'destructive' }); return; }
    const newSchedule = await createMonthlyScheduleForCompany(selectedCompany, newScaleName.trim());
    setMonthlySchedulesForCompany(prev => [...prev, newSchedule]);
    setSelectedScheduleId(newSchedule.id);
    setNewScaleDialogOpen(false);
    setNewScaleName('');
    const allSchedules = await getSchedules();
    setSchedules(allSchedules.filter(s => s.tipo === 'MENSAL'));
    toast({ title: 'Escala criada', description: `A escala "${newScaleName}" foi criada com sucesso.` });
  };

  const filteredEmployees = useMemo(() => {
    return employees.filter(emp => {
      if (selectedCompany !== 'all' && emp.empresa_id !== selectedCompany) return false;
      if (selectedDepartment !== 'all' && emp.departamento !== selectedDepartment) return false;
      return true;
    });
  }, [employees, selectedCompany, selectedDepartment]);

  const departments = useMemo(() => {
    const deps = new Set<string>();
    employees.forEach(e => { if (e.departamento) deps.add(e.departamento); });
    return Array.from(deps);
  }, [employees]);

  const handleSaveAll = () => {
    setHasUnsavedChanges(false);
    toast({ title: 'Escalas salvas', description: 'Todas as alterações foram confirmadas com sucesso.' });
  };

  const getAlertaForDay = (dayIndex: number) => null;

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Escala Mensal</h1>
            <p className="text-muted-foreground">Gerencie as escalas de horários dos funcionários</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm"><Printer className="w-4 h-4 mr-2" />Imprimir</Button>
            <Button variant="outline" size="sm"><FileSpreadsheet className="w-4 h-4 mr-2" />Exportar</Button>
            <Button variant="outline" size="sm"><Copy className="w-4 h-4 mr-2" />Copiar Mês</Button>
            {hasUnsavedChanges && <Button onClick={handleSaveAll}><Save className="w-4 h-4 mr-2" />Salvar Tudo</Button>}
          </div>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Label htmlFor="startDate" className="text-sm font-medium">Início</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 px-2 text-xs w-[110px] justify-start">
                  <Calendar className="w-3 h-3 mr-1" />
                  {format(parsedStart, 'dd/MM/yyyy')}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start" />
            </Popover>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="endDate" className="text-sm font-medium">Fim</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 px-2 text-xs w-[110px] justify-start">
                  <Calendar className="w-3 h-3 mr-1" />
                  {format(parsedEnd, 'dd/MM/yyyy')}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start" />
            </Popover>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="company" className="text-sm font-medium">Empresa</Label>
            <Select value={selectedCompany} onValueChange={setSelectedCompany}>
              <SelectTrigger className="h-8 text-xs w-[200px]">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {companies.map(company => (
                  <SelectItem key={company.id} value={company.id}>{company.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="department" className="text-sm font-medium">Departamento</Label>
            <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
              <SelectTrigger className="h-8 text-xs w-[150px]">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                {departments.map(dep => (
                  <SelectItem key={dep} value={dep}>{dep}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedDepartment !== 'all' && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setApplyDeptScheduleId(selectedScheduleId || '');
                  setApplyDeptDialogOpen(true);
                }}
              >
                <Users className="w-3 h-3 mr-1" />
                Aplicar Escala ao Depto
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="scale" className="text-sm font-medium">Escala</Label>
            <Select value={selectedScheduleId || ''} onValueChange={(v) => { if (v === '__new__') { setNewScaleDialogOpen(true); return; } setSelectedScheduleId(v === '' ? null : v); }}>
              <SelectTrigger className="h-8 text-xs w-[200px]">
                <SelectValue placeholder="Nenhuma" />
              </SelectTrigger>
              <SelectContent>
                {monthlySchedulesForCompany.map(schedule => (
                  <SelectItem key={schedule.id} value={schedule.id}>{schedule.descricao}</SelectItem>
                ))}
                <SelectItem value="__new__" className="text-primary hover:bg-primary/5 flex items-center gap-2">
                  <Plus className="w-3 h-3" />
                  Nova Escala...
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => loadData()}><RefreshCw className="w-4 h-4" /></Button>
        </div>

        <div className="flex items-start gap-4">
          <div className="flex-1 overflow-auto scrollbar-thin">
            {selectedCompany === 'all' ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground border rounded-lg bg-muted/10">
                <Calendar className="w-12 h-12 mb-4 opacity-30" />
                <p className="text-lg font-medium">Selecione uma empresa</p>
                <p className="text-sm mt-1">Escolha uma empresa no filtro acima para gerenciar a escala mensal.</p>
              </div>
            ) : filteredEmployees.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground border rounded-lg bg-muted/10">
                <AlertTriangle className="w-12 h-12 mb-4 opacity-30" />
                <p className="text-lg font-medium">Nenhum funcionário com horário mensal</p>
                <p className="text-sm mt-1">Vincule funcionários a um horário do tipo <strong>Mensal</strong> no cadastro de Horários para que apareçam aqui.</p>
              </div>
            ) : (
            <table className={cn("w-full border-collapse text-[11px] select-none", pincelAtivo && "cursor-crosshair")}>
              <thead>
                <tr className="sticky top-0 bg-secondary text-secondary-foreground">
                  <th className="h-8 font-medium text-left px-2">Funcionário</th>
                  {daysInGrid.map(day => (
                    <th key={day.dayNum} className="w-8 font-medium text-center">
                      <TooltipProvider><Tooltip><TooltipTrigger>{day.dayNum}</TooltipTrigger><TooltipContent>{`${day.weekday.toUpperCase()} - ${format(day.date, 'dd/MM/yyyy')}`}</TooltipContent></Tooltip></TooltipProvider>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map(emp => {
                  const schedule = getScheduleForEmployee(emp);
                  const tiposDia = schedule ? getTiposDia(schedule) : [];
                  const escalaDias = getEscalaDias(emp.id, schedule);
                  return (
                    <tr key={emp.id} className="border-b hover:bg-accent">
                      <td className="h-8 font-medium px-2 whitespace-nowrap">{emp.nome}</td>
                      {daysInGrid.map((day, dayIndex) => {
                        const tipoId = escalaDias[dayIndex];
                        const tipo = tiposDiaGlobal.find(t => t.id === tipoId) || tiposDia.find(t => t.id === tipoId);
                        const cellColor = getCellColor(tipo, day.isSaturday, day.isSunday);
                        const alerta = getAlertaForDay(dayIndex);
                        const isSelected = isCellSelected(emp.id, dayIndex);
                        const isPopoverOpen = popoverCell?.empId === emp.id && popoverCell?.dayIndex === dayIndex;

                        return (
                          <td
                            key={day.dayNum}
                            className={cn(
                              "w-8 h-8 border-l last:border-r relative text-center text-[9px] font-bold",
                              isSelected && "ring-2 ring-primary/50"
                            )}
                            style={{ backgroundColor: cellColor }}
                            onMouseDown={(e) => handleCellMouseDown(emp.id, dayIndex, e)}
                            onMouseEnter={() => handleCellMouseEnter(emp.id, dayIndex)}
                            onMouseUp={handleCellMouseUp}
                            onClick={(e) => {
                              if (pincelAtivo) return; // brush handles via mouseDown
                              if (handleCellCtrlClick(emp.id, dayIndex, e)) return;
                              // Open popover for type selection
                              setPopoverCell(isPopoverOpen ? null : { empId: emp.id, dayIndex });
                            }}
                          >
                            {/* Sigla do tipo de dia */}
                            {tipo && (
                              <span style={{ color: isLightColor(tipo.cor) ? '#000' : '#fff' }}>
                                {tipo.sigla}
                              </span>
                            )}
                            {alerta && <AlertTriangle className="absolute top-0 right-0 w-3 h-3 text-red-500" />}

                            {/* Popover de seleção rápida */}
                            {isPopoverOpen && !pincelAtivo && (
                              <div
                                className="absolute z-50 top-full left-0 bg-popover border border-border rounded-md shadow-lg p-2 min-w-[120px]"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <p className="text-[10px] text-muted-foreground mb-1 font-normal">Selecionar tipo:</p>
                                {tiposDiaGlobal.length === 0 ? (
                                  <p className="text-[10px] text-muted-foreground font-normal">Nenhum tipo cadastrado. Crie um na paleta.</p>
                                ) : (
                                  <div className="flex flex-col gap-1">
                                    {tiposDiaGlobal.map(t => (
                                      <button
                                        key={t.id}
                                        className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-accent text-left text-[10px] font-normal"
                                        onClick={() => {
                                          handleDayChange(emp.id, dayIndex, t.id);
                                          setPopoverCell(null);
                                        }}
                                      >
                                        <span
                                          className="inline-block w-4 h-4 rounded border"
                                          style={{ backgroundColor: t.cor }}
                                        />
                                        <span className="font-bold">{t.sigla}</span>
                                        <span className="text-muted-foreground">{t.nome}</span>
                                      </button>
                                    ))}
                                    <button
                                      className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-accent text-left text-[10px] text-muted-foreground font-normal"
                                      onClick={() => {
                                        handleDayChange(emp.id, dayIndex, '');
                                        setPopoverCell(null);
                                      }}
                                    >
                                      Limpar
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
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

          {/* Sidebar */}
          <div className="w-[280px] shrink-0 space-y-4">
            <PaletaPincel
              tiposDia={tiposDiaGlobal}
              pincelAtivo={pincelAtivo}
              onPincelSelect={setPincelAtivo}
              onAdd={handleAddTipoDia}
              onEdit={handleEditTipoDia}
              onDelete={handleDeleteTipoDia}
              onQuickFill={handleQuickFill}
            />
            <DistribuicaoHelper
              employees={filteredEmployees}
              escalas={escalas}
              tiposDia={tiposDiaGlobal}
              daysCount={daysInGrid.length}
              getEscalaDias={(empId) => {
                const emp = employees.find(e => e.id === empId);
                const schedule = emp ? getScheduleForEmployee(emp) : undefined;
                return getEscalaDias(empId, schedule);
              }}
            />
            <GuiaEscalaMensal />
          </div>
        </div>
      </div>

      {/* TipoDiaEditor dialog */}
      <TipoDiaEditor
        open={editDialogOpen}
        onOpenChange={(open) => {
          setEditDialogOpen(open);
          if (!open) setEditingTipo(null);
        }}
        tipoDia={editingTipo}
        onSave={handleSaveTipoDia}
      />

      <FloatingActionBar
        selectedCount={Array.from(selectedCells.values()).reduce((acc, arr) => acc + arr.length, 0)}
        tiposDia={tiposDiaGlobal}
        onApplyTipo={(tipoId) => {
          selectedCells.forEach((dayIndices, empId) => {
            dayIndices.forEach(dayIndex => {
              handleDayChange(empId, dayIndex, tipoId);
            });
          });
          setSelectedCells(new Map());
        }}
        onClear={() => setSelectedCells(new Map())}
      />

      {/* Dialog Aplicar Escala ao Departamento */}
      <Dialog open={applyDeptDialogOpen} onOpenChange={setApplyDeptDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Aplicar Escala ao Departamento</DialogTitle>
            <DialogDescription>
              Aplique a escala padrão de um horário mensal a todos os funcionários do departamento <strong>{selectedDepartment}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-sm font-medium">Departamento</Label>
              <Input value={selectedDepartment === 'all' ? 'Todos' : selectedDepartment} disabled className="mt-1" />
            </div>
            <div>
              <Label className="text-sm font-medium">Escala (horário) a copiar</Label>
              <Select value={applyDeptScheduleId} onValueChange={setApplyDeptScheduleId}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Selecione um horário mensal" />
                </SelectTrigger>
                <SelectContent>
                  {monthlySchedulesForCompany.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.descricao}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApplyDeptDialogOpen(false)}>Cancelar</Button>
            <Button onClick={async () => {
              if (!applyDeptScheduleId) {
                toast({ title: 'Selecione uma escala', variant: 'destructive' });
                return;
              }
              const schedule = schedules.find(s => s.id === applyDeptScheduleId);
              if (!schedule) return;
              const padrao = getEscalaPadrao(schedule);
              const deptEmps = filteredEmployees.filter(e => e.departamento === selectedDepartment);
              let count = 0;
              for (const emp of deptEmps) {
                let escala = escalas.get(emp.id);
                if (!escala) {
                  escala = await createEscalaMensal({ employee_id: emp.id, horario_id: schedule.id, ano, mes, dias: [...padrao] });
                  setEscalas(prev => new Map(prev.set(emp.id, escala!)));
                } else {
                  const updated = await updateEscalaMensal(escala.id, { dias: [...padrao] });
                  if (updated) setEscalas(prev => new Map(prev.set(emp.id, updated)));
                }
                count++;
              }
              setHasUnsavedChanges(true);
              setApplyDeptDialogOpen(false);
              toast({ title: 'Escala aplicada', description: `Escala padrão aplicada a ${count} funcionário(s) do departamento "${selectedDepartment}".` });
            }}>
              Aplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
