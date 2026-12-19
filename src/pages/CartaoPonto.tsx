import { toast as exportToast } from 'sonner';
const reportExportError = (cause: unknown) => exportToast.error(cause instanceof Error ? cause.message : 'Exportação não realizada.');
import { requireCommercialFeature } from '@/services/commercialAccessService';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ChevronLeft, ChevronRight, Save, Users, Grid3X3, Pencil, Trash2, Monitor, Coffee, Stethoscope, Plane, FileText, Home, LockKeyhole, LockOpen,
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  getEmployees, getCompanyById, getTimecardEdits, saveTimecardEdits,
} from '@/services/databaseService';
import { Employee, TimecardEdits, Schedule } from '@/types';
import { calculateSummary } from '@/services/calculationEngine';
import { exportEspelhoCSV } from '@/services/exportService';
import { generateTimecard, type TimecardResult } from '@/services/timecardService';
import { timecardReportNotes } from '@/services/timecardReport';
import { useOrganization } from '@/contexts/OrganizationContext';
import { JourneyDayPanel } from '@/components/ponto/JourneyDayPanel';
import { HourBankSummary } from '@/components/ponto/HourBankSummary';
import { FuncionarioInfoCard } from '@/components/ponto/FuncionarioInfoCard';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, ContextMenuLabel } from '@/components/ui/context-menu';
import { Badge } from '@/components/ui/badge';
import {
  closeCompanyPeriod,
  getPeriodClosureStatus,
  reopenCompanyPeriod,
} from '@/services/periodClosureService';
import {
  cancelAttendanceOccurrence,
  createAttendanceOccurrence,
  type AttendanceOccurrence,
  type AttendanceOccurrenceType,
} from '@/services/attendanceOccurrenceService';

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
  occurrenceLabel?: string;
  additionalPunches?: string[];
  punchCount?: number;
  justificativa?: { tipo: string; observacao?: string };
  occurrenceConflict?: boolean;
  toleranceApplied?: { missingMinutes: number; extraMinutes: number };
}

interface ManualEdit { dateObj: string; field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3'; value: string; reason?: string; isManual: boolean; }
type JustificativaTipo = 'FOLGA' | 'AFASTAMENTO' | 'ATESTADO' | 'FERIAS' | 'LICENCA';
interface Justificativa {
  dateObj: string;
  tipo: JustificativaTipo;
  observacao?: string;
  occurrenceId?: string;
  legacy?: boolean;
}
type FlagField = 'almocoLivre' | 'compensado' | 'neutro' | 'isFolga' | 'refeicao';
interface FlagOverride { dateObj: string; field: FlagField; value: boolean; }

const JUSTIFICATIVAS_CONFIG: Record<JustificativaTipo, { label: string; color: string; icon: React.ElementType }> = {
  FOLGA: { label: 'Folga', color: 'bg-emerald-100 text-emerald-700 border-emerald-300', icon: Coffee },
  AFASTAMENTO: { label: 'Afastamento', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: Home },
  ATESTADO: { label: 'Atestado Médico', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: Stethoscope },
  FERIAS: { label: 'Férias', color: 'bg-purple-100 text-purple-700 border-purple-300', icon: Plane },
  LICENCA: { label: 'Licença', color: 'bg-rose-100 text-rose-700 border-rose-300', icon: FileText },
};

const OCCURRENCE_TYPE_BY_JUSTIFICATION: Record<JustificativaTipo, AttendanceOccurrenceType> = {
  FOLGA: 'justification',
  AFASTAMENTO: 'leave',
  ATESTADO: 'justification',
  FERIAS: 'vacation',
  LICENCA: 'leave',
};

const occurrenceJustificationType = (
  occurrence: AttendanceOccurrence,
): JustificativaTipo => {
  const evidence = occurrence.evidence && typeof occurrence.evidence === 'object'
    && !Array.isArray(occurrence.evidence)
    ? occurrence.evidence as Record<string, unknown>
    : {};
  const legacyType = evidence.justificationType;
  if (
    typeof legacyType === 'string'
    && legacyType in JUSTIFICATIVAS_CONFIG
  ) {
    return legacyType as JustificativaTipo;
  }
  if (occurrence.occurrence_type === 'vacation') return 'FERIAS';
  if (occurrence.occurrence_type === 'leave') return 'AFASTAMENTO';
  return 'ATESTADO';
};

export default function CartaoPonto() {
  const { activeOrganizationId } = useOrganization();
  return <CartaoPontoOrganizacao key={activeOrganizationId || ''} />;
}

function CartaoPontoOrganizacao() {
  const [simpleView, setSimpleView] = useState(false);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => setPrinting(true);
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [canonicalTimecard, setCanonicalTimecard] = useState<TimecardResult | null>(null);
  const [loadedScope, setLoadedScope] = useState('');
  const [assinaturaExistente, setAssinaturaExistente] = useState<{
    closureId: string;
    hash: string;
    timestamp: string;
  } | null>(null);
  const [closingPeriod, setClosingPeriod] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [manualEdits, setManualEdits] = useState<ManualEdit[]>([]);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingCell, setEditingCell] = useState<{ dateObj: string; field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3'; currentValue: string } | null>(null);
  const [editReason, setEditReason] = useState('');
  const [editValue, setEditValue] = useState('');
  const [justificativas, setJustificativas] = useState<Justificativa[]>([]);
  const [flagOverrides, setFlagOverrides] = useState<FlagOverride[]>([]);
  const [schedule, setSchedule] = useState<Schedule | undefined>(undefined);
  const [periodoDialogOpen, setPeriodoDialogOpen] = useState(false);
  const [periodoTipo, setPeriodoTipo] = useState<JustificativaTipo>('FERIAS');
  const [periodoInicio, setPeriodoInicio] = useState('');
  const [periodoFim, setPeriodoFim] = useState('');
  const [periodoObs, setPeriodoObs] = useState('');
  const { toast } = useToast();
  const { user } = useAuth();
  const { canManage, activeOrganizationId } = useOrganization();
  const { config: systemConfig } = useSystemConfig();

  const currentYear = currentDate.getFullYear();
  const currentMonthNumber = currentDate.getMonth() + 1;
  const currentScope = `${activeOrganizationId || ''}/${selectedEmployeeId}/${currentYear}/${currentMonthNumber}`;
  const currentScopeRef = useRef(currentScope);
  currentScopeRef.current = currentScope;
  const scopeTokenRef = useRef({ scope: currentScope });
  if (scopeTokenRef.current.scope !== currentScope) scopeTokenRef.current = { scope: currentScope };
  const refreshSequenceRef = useRef(0);
  const companyScope = `${activeOrganizationId || ''}/${employees.find(employee => employee.id === selectedEmployeeId)?.empresa_id || ''}/${currentYear}/${currentMonthNumber}`;
  const companyScopeRef = useRef(companyScope);
  companyScopeRef.current = companyScope;
  const cardReady = Boolean(activeOrganizationId && selectedEmployeeId && loadedScope === currentScope);
  const monthStart = useMemo(() => startOfMonth(currentDate), [currentDate]);
  const monthEnd = useMemo(() => endOfMonth(currentDate), [currentDate]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const emps = await getEmployees();
      if (cancelled) return;
      setEmployees(emps);
      if (emps.length > 0 && !selectedEmployeeId) {
        setSelectedEmployeeId(emps[0].id);
      }
    };
    void load().catch((cause: unknown) => {
      if (!cancelled) toast({ title: 'Não foi possível carregar funcionários', description: cause instanceof Error ? cause.message : 'Tente novamente.', variant: 'destructive' });
    });
    return () => { cancelled = true; };
  }, [currentDate, selectedEmployeeId, toast]);

  useEffect(() => {
    setEditDialogOpen(false);
    setEditingCell(null);
    setPeriodoDialogOpen(false);
  }, [currentScope]);

  // Invalida operações anteriores mesmo quando o usuário retorna ao mesmo escopo.
  useEffect(() => {
    if (!scopeTokenRef.current.scope) scopeTokenRef.current = { scope: currentScopeRef.current };
    return () => { scopeTokenRef.current = { scope: '' }; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadedScope('');
    setCanonicalTimecard(null);
    const loadData = async () => {
      if (selectedEmployeeId) {
        const edits = await getTimecardEdits(selectedEmployeeId, currentYear, currentMonthNumber);
        if (cancelled) return;
        
        const legacyJustifications: Justificativa[] = [];
        if (edits) {
          setManualEdits((edits.manualEdits as any[] || []).map(e => ({ dateObj: e.dateObj, field: e.field, value: e.value, reason: e.reason, isManual: true })));
          setFlagOverrides((edits.flagOverrides as any[] || []).map(o => ({ dateObj: o.dateObj, field: o.field, value: o.value })));
          legacyJustifications.push(
            ...(edits.justificativas as any[] || []).map(j => ({
              dateObj: j.dateObj,
              tipo: j.tipo as JustificativaTipo,
              observacao: j.observacao,
              legacy: true,
            })),
          );
        } else {
          setManualEdits([]); setFlagOverrides([]); setJustificativas([]);
        }

        const emp = employees.find(e => e.id === selectedEmployeeId);
        if (emp) {
          const closures = await getPeriodClosureStatus(
            emp.empresa_id,
            currentYear,
            currentMonthNumber,
          );
          if (cancelled) return;
          const activeClosure = closures.find((closure) => closure.status === 'closed');
          setAssinaturaExistente(activeClosure ? {
            closureId: activeClosure.id,
            hash: activeClosure.snapshot_hash,
            timestamp: activeClosure.closed_at,
          } : null);
          const timecard = await generateTimecard(
            emp.id,
            currentYear,
            currentMonthNumber,
          );
          if (cancelled) return;
          if (!timecard) throw new Error('Funcionário não encontrado para o cartão.');
          setCanonicalTimecard(timecard);
          setSchedule(timecard?.schedule);
          const occurrenceJustifications = (timecard?.rows || []).flatMap((row) =>
            (row.occurrences || [])
              .filter((occurrence) =>
                row.justificativa?.tipo !== 'FALTA_INJUSTIFICADA' &&
                ['leave', 'vacation', 'justification'].includes(
                  occurrence.occurrence_type,
                ) && occurrence.minutes_credit === 0)
              .map((occurrence) => ({
                dateObj: row.dateObj,
                tipo: occurrenceJustificationType(occurrence),
                observacao: occurrence.reason,
                occurrenceId: occurrence.id,
              })));
          setJustificativas([
            ...legacyJustifications,
            ...occurrenceJustifications,
          ]);
          const company = await getCompanyById(emp.empresa_id);
          if (!cancelled) {
            setCompanyName(company?.nome || '');
            setLoadedScope(currentScope);
          }
        }
      }
    };
    void loadData().catch((cause: unknown) => {
      if (!cancelled) toast({ title: 'Não foi possível carregar o cartão', description: cause instanceof Error ? cause.message : 'Tente novamente.', variant: 'destructive' });
    });
    return () => { cancelled = true; };
  }, [
    currentMonthNumber,
    currentYear,
    employees,
    selectedEmployeeId,
    toast,
    currentScope,
  ]);

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);
  const changeMonth = (offset: number) => {
    setCurrentDate((date) => new Date(date.getFullYear(), date.getMonth() + offset, 1));
  };

  const gridRows = useMemo((): TimeCardRow[] => {
    if (!canonicalTimecard) return [];
    return canonicalTimecard.rows.map((row) => ({
      ...row,
      almocoLivre: row.almocoLivre ?? false,
      compensado: row.tipoDia?.compensado ?? false,
      neutro: row.tipoDia?.neutro ?? false,
      isFolga: row.folga,
      refeicao: row.tipoDia?.somar_t ?? false,
      e1Edited: false,
      s1Edited: false,
      e2Edited: false,
      s2Edited: false,
      e3Edited: false,
      s3Edited: false,
      tipoDiaSigla: row.tipoDia?.sigla,
      tipoDiaCor: row.tipoDia?.cor,
      occurrenceLabel: row.justificativa?.tipo,
    }));
  }, [canonicalTimecard]);

  const summary = useMemo(() => calculateSummary(gridRows), [gridRows]);

  const goToPreviousEmployee = () => {
    const currentIndex = employees.findIndex(e => e.id === selectedEmployeeId);
    if (currentIndex > 0) setSelectedEmployeeId(employees[currentIndex - 1].id);
  };

  const goToNextEmployee = () => {
    const currentIndex = employees.findIndex(e => e.id === selectedEmployeeId);
    if (currentIndex < employees.length - 1) setSelectedEmployeeId(employees[currentIndex + 1].id);
  };

  const invalidateReturnedScope = (token: { scope: string }) => {
    if (scopeTokenRef.current !== token && scopeTokenRef.current.scope === token.scope) {
      setLoadedScope('');
      setCanonicalTimecard(null);
      toast({ title: 'Atualize o cartão', description: 'Uma operação anterior terminou após a troca de contexto. Recarregue para consultar os dados atuais.', variant: 'destructive' });
    }
  };

  const refreshAfterMutation = async (token: { scope: string }) => {
    if (scopeTokenRef.current !== token) { invalidateReturnedScope(token); return false; }
    const sequence = ++refreshSequenceRef.current;
    try {
      const refreshed = await generateTimecard(selectedEmployeeId, currentYear, currentMonthNumber);
      if (scopeTokenRef.current !== token) { invalidateReturnedScope(token); return false; }
      if (!refreshed) throw new Error('Funcionário não encontrado para o cartão.');
      if (sequence === refreshSequenceRef.current) setCanonicalTimecard(refreshed);
      return true;
    } catch {
      if (scopeTokenRef.current !== token) { invalidateReturnedScope(token); return false; }
      if (sequence === refreshSequenceRef.current) {
        setCanonicalTimecard(null);
        setLoadedScope('');
        toast({ title: 'Alteração registrada', description: 'Não foi possível atualizar a prévia. Recarregue o cartão.', variant: 'destructive' });
      }
      return false;
    }
  };

  const invalidateCompanyScope = (token: { scope: string }, affectedCompanyScope: string) => {
    if (scopeTokenRef.current !== token && companyScopeRef.current === affectedCompanyScope) {
      setLoadedScope('');
      setCanonicalTimecard(null);
      toast({ title: 'Atualize o cartão', description: 'O fechamento da empresa mudou durante a troca de contexto. Recarregue para consultar o período.', variant: 'destructive' });
    }
  };

  const handleSave = async () => {
    if (!selectedEmployeeId) { toast({ title: 'Erro', description: 'Selecione um funcionário primeiro.', variant: 'destructive' }); return; }
    if (!cardReady || currentScopeRef.current !== currentScope) return;
    if (assinaturaExistente) {
      toast({ title: 'Período fechado', description: 'Não é possível editar um espelho já assinado.', variant: 'destructive' });
      return;
    }
    const token = scopeTokenRef.current;
    
    const editsToSave: TimecardEdits = {
      employee_id: selectedEmployeeId,
      year: currentDate.getFullYear(),
      month: currentDate.getMonth() + 1,
      manualEdits: manualEdits.map(e => ({ dateObj: e.dateObj, field: e.field, value: e.value, reason: e.reason, editedAt: new Date().toISOString(), editedBy: user?.id ?? null })),
      flagOverrides: flagOverrides.map(o => ({ dateObj: o.dateObj, field: o.field, value: o.value, editedAt: new Date().toISOString(), editedBy: user?.id ?? null })),
      justificativas: justificativas
        .filter((justification) => justification.legacy)
        .map(j => ({ dateObj: j.dateObj, tipo: j.tipo, observacao: j.observacao, createdAt: new Date().toISOString(), createdBy: user?.id ?? null })),
      updatedAt: new Date().toISOString(),
    };
    
    try {
      await saveTimecardEdits(editsToSave);
    } catch (cause) {
      toast({ title: 'Não foi possível salvar', description: cause instanceof Error ? cause.message : 'Verifique a gravação e tente novamente.', variant: 'destructive' });
      return;
    }
    if (await refreshAfterMutation(token)) {
      toast({ title: 'Salvo com sucesso', description: 'As alterações do cartão ponto foram persistidas e propagarão para os relatórios.' });
    }
  };

  const handleExportCSV = async () => {
    if (!cardReady) return;
    const token = scopeTokenRef.current;
    try {
      await requireCommercialFeature('exportacao');
    if (scopeTokenRef.current !== token) return;
    if (!selectedEmployeeId) return;
    await exportEspelhoCSV(selectedEmployeeId, currentDate.getMonth() + 1, currentDate.getFullYear(), gridRows);
    toast({ title: 'Exportado', description: 'Espelho exportado com sucesso.' });
    } catch (cause) { reportExportError(cause); }
  };

  const handleClosePeriod = async () => {
    if (!selectedEmployee || !cardReady) return;
    const token = scopeTokenRef.current;
    const affectedCompanyScope = companyScope;
    setClosingPeriod(true);
    try {
      const result = await closeCompanyPeriod(
        selectedEmployee.empresa_id,
        currentDate.getFullYear(),
        currentDate.getMonth() + 1,
      );
      if (scopeTokenRef.current === token) setAssinaturaExistente({
        closureId: result.closure.id,
        hash: result.snapshotHash,
        timestamp: result.closure.closed_at,
      });
      else invalidateCompanyScope(token, affectedCompanyScope);
      toast({
        title: 'Período fechado',
        description: 'Regras, ocorrências, marcações e resultados foram congelados.',
      });
    } catch (cause) {
      toast({
        title: 'Fechamento não concluído',
        description: cause instanceof Error ? cause.message : 'Verifique as pendências.',
        variant: 'destructive',
      });
    } finally {
      setClosingPeriod(false);
    }
  };

  const handleReopenPeriod = async () => {
    if (!assinaturaExistente || !cardReady) return;
    const token = scopeTokenRef.current;
    const affectedCompanyScope = companyScope;
    const reason = window.prompt(
      'Justifique a reabertura (mínimo 20 caracteres). Esta ação será auditada:',
    );
    if (!reason) return;
    try {
      await reopenCompanyPeriod(assinaturaExistente.closureId, reason);
      if (scopeTokenRef.current === token) setAssinaturaExistente(null);
      else invalidateCompanyScope(token, affectedCompanyScope);
      toast({ title: 'Período reaberto', description: 'Alterações voltaram a ser permitidas.' });
    } catch (cause) {
      toast({
        title: 'Reabertura não concluída',
        description: cause instanceof Error ? cause.message : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const openEditDialog = (dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', currentValue: string) => {
    setEditingCell({ dateObj, field, currentValue });
    setEditValue(currentValue);
    setEditReason(manualEdits.find(e => e.dateObj === dateObj && e.field === field)?.reason || '');
    setEditDialogOpen(true);
  };

  const saveManualEdit = () => {
    if (!editingCell) return;
    if (assinaturaExistente) {
      toast({ title: 'Período fechado', description: 'Não é possível editar um espelho já assinado.', variant: 'destructive' });
      return;
    }
    if (!editReason.trim()) { toast({ title: 'Informe o motivo da alteração', variant: 'destructive' }); return; }
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (editValue && !timeRegex.test(editValue)) { toast({ title: 'Formato inválido', description: 'Use o formato HH:MM (ex: 08:00)', variant: 'destructive' }); return; }
    setManualEdits(prev => {
      const filtered = prev.filter(e => !(e.dateObj === editingCell.dateObj && e.field === editingCell.field));
      return [...filtered, { dateObj: editingCell.dateObj, field: editingCell.field, value: editValue ? editValue.padStart(5, '0') : '', reason: editReason.trim(), isManual: true }];
    });
    toast({ title: 'Horário atualizado', description: `Horário ${editValue || 'removido'} com sucesso.` });
    setEditDialogOpen(false); setEditingCell(null); setEditValue('');
  };

  const deleteTime = (dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3') => {
    openEditDialog(dateObj, field, '');
  };

  const getTimeValue = useCallback((dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3', originalValue: string) => {
    const edit = manualEdits.find(e => e.dateObj === dateObj && e.field === field);
    return edit !== undefined ? edit.value : originalValue;
  }, [manualEdits]);

  const isManuallyEdited = useCallback((dateObj: string, field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3') => {
    return manualEdits.some(e => e.dateObj === dateObj && e.field === field && e.isManual);
  }, [manualEdits]);

  const addJustificativa = async (dateObj: string, tipo: JustificativaTipo) => {
    if (!selectedEmployeeId || !cardReady || assinaturaExistente) return;
    const token = scopeTokenRef.current;
    try {
      await createAttendanceOccurrence({
        employeeId: selectedEmployeeId,
        occurrenceType: OCCURRENCE_TYPE_BY_JUSTIFICATION[tipo],
        startsOn: dateObj,
        endsOn: dateObj,
        reason: JUSTIFICATIVAS_CONFIG[tipo].label,
        status: 'pending',
        evidence: { source: 'timecard', justificationType: tipo },
      });
      await refreshAfterMutation(token);
      toast({ title: 'Aguardando aprovação', description: `${JUSTIFICATIVAS_CONFIG[tipo].label} enviada para aprovação independente para ${format(parseISO(dateObj), 'dd/MM/yyyy')}.` });
    } catch (cause) {
      toast({
        title: 'Não foi possível registrar',
        description: cause instanceof Error ? cause.message : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const removeJustificativa = async (dateObj: string) => {
    if (!cardReady || assinaturaExistente) return;
    const token = scopeTokenRef.current;
    const justification = justificativas.find((item) => item.dateObj === dateObj);
    if (!justification) return;
    if (justification.occurrenceId) {
      const reason = window.prompt(
        'Informe o motivo do cancelamento (mínimo 10 caracteres). Se a ocorrência abranger vários dias, todo o período será cancelado:',
      );
      if (!reason) return;
      try {
        await cancelAttendanceOccurrence(justification.occurrenceId, reason);
      } catch (cause) {
        toast({
          title: 'Não foi possível cancelar',
          description: cause instanceof Error ? cause.message : 'Tente novamente.',
          variant: 'destructive',
        });
        return;
      }
      if (scopeTokenRef.current === token) {
        setJustificativas(prev => prev.filter(j => j.occurrenceId !== justification.occurrenceId));
      }
      await refreshAfterMutation(token);
    } else {
      setJustificativas(prev => prev.filter(j => j.dateObj !== dateObj));
    }
    toast({ title: 'Ocorrência cancelada', description: `O histórico do dia ${format(parseISO(dateObj), 'dd/MM/yyyy')} foi preservado na auditoria.` });
  };

  const addJustificativaPeriodo = async () => {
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
    if (!selectedEmployeeId || !cardReady || assinaturaExistente) return;
    const token = scopeTokenRef.current;
    const days = eachDayOfInterval({ start, end });
    try {
      await createAttendanceOccurrence({
        employeeId: selectedEmployeeId,
        occurrenceType: OCCURRENCE_TYPE_BY_JUSTIFICATION[periodoTipo],
        startsOn: periodoInicio,
        endsOn: periodoFim,
        reason: periodoObs.trim() || JUSTIFICATIVAS_CONFIG[periodoTipo].label,
        status: 'pending',
        evidence: { source: 'timecard', justificationType: periodoTipo },
      });
      await refreshAfterMutation(token);
    } catch (cause) {
      toast({
        title: 'Não foi possível registrar o período',
        description: cause instanceof Error ? cause.message : 'Tente novamente.',
        variant: 'destructive',
      });
      return;
    }
    toast({
      title: 'Período aguardando aprovação',
      description: `${JUSTIFICATIVAS_CONFIG[periodoTipo].label} enviada para aprovação independente de ${format(start, 'dd/MM/yyyy')} a ${format(end, 'dd/MM/yyyy')} (${days.length} dias).`,
    });
    if (scopeTokenRef.current === token) {
      setPeriodoDialogOpen(false);
      setPeriodoInicio('');
      setPeriodoFim('');
      setPeriodoObs('');
    }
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
            <Button variant="default" size="sm" className="bg-primary hover:bg-primary/90 h-8 px-3" onClick={handleSave} disabled={!cardReady} title="Salvar alterações" aria-label="Salvar alterações"><Save className="w-4 h-4" /></Button>
            {assinaturaExistente ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 border-amber-300 text-amber-700"
                onClick={handleReopenPeriod}
                disabled={!cardReady || closingPeriod}
                title="Reabrir período fechado"
              >
                <LockOpen className="h-4 w-4" />
                <span className="hidden sm:inline text-xs">Reabrir</span>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 border-emerald-300 text-emerald-700"
                onClick={handleClosePeriod}
                disabled={!cardReady || closingPeriod}
                title="Fechar período para toda a empresa"
              >
                <LockKeyhole className="h-4 w-4" />
                <span className="hidden sm:inline text-xs">
                  {closingPeriod ? 'Fechando...' : 'Fechar período'}
                </span>
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-8 px-3 gap-1 text-purple-700 border-purple-300 hover:bg-purple-50" disabled={!cardReady} onClick={() => { setPeriodoTipo('FERIAS'); setPeriodoInicio(format(monthStart, 'yyyy-MM-dd')); setPeriodoFim(format(monthEnd, 'yyyy-MM-dd')); setPeriodoDialogOpen(true); }} title="Registrar Férias/Afastamento em lote"><Plane className="w-4 h-4" /><span className="text-xs hidden sm:inline">Férias/Afast.</span></Button>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center gap-2 sm:gap-4 px-4 py-3 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-500 uppercase">Período</span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => changeMonth(-1)} aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></Button>
              <div className="min-w-32 text-center text-xs font-medium capitalize">{format(currentDate, 'MMMM yyyy', { locale: ptBR })}</div>
              <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => changeMonth(1)} aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="flex items-center gap-2"><span className="text-[10px] font-medium text-slate-500 uppercase">Nº Folha</span><span className="text-xs font-medium">{selectedEmployee?.numero_folha || '—'}</span></div>
          <div className="flex items-center gap-2 flex-1 min-w-0 w-full sm:w-auto">
            <span className="text-[10px] font-medium text-slate-500 uppercase shrink-0">Nome</span>
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}><SelectTrigger className="h-8 text-xs flex-1 max-w-md"><SelectValue placeholder="Selecione o funcionário" /></SelectTrigger><SelectContent>{employees.map((emp) => (<SelectItem key={emp.id} value={emp.id}>{emp.nome.toUpperCase()}</SelectItem>))}</SelectContent></Select>
            {selectedEmployee && (<FuncionarioInfoCard employee={selectedEmployee} schedule={schedule} companyName={companyName}><Button variant="outline" size="sm" className="h-8 w-8 p-0 border-primary/30 hover:bg-primary/10" title="Ver informações do funcionário"><Users className="w-4 h-4 text-primary" /></Button></FuncionarioInfoCard>)}
          </div>
          <div className="flex items-center gap-1 flex-wrap"><Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={goToPreviousEmployee} aria-label="Funcionário anterior"><ChevronLeft className="w-4 h-4" /></Button><Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={goToNextEmployee} aria-label="Próximo funcionário"><ChevronRight className="w-4 h-4" /></Button></div>
        </div>
        {canManage && activeOrganizationId && selectedEmployee && canonicalTimecard?.employee.id === selectedEmployee.id
          && canonicalTimecard.year === currentYear && canonicalTimecard.month === currentMonthNumber && (
          <>
          <HourBankSummary key={'summary/' + [activeOrganizationId, selectedEmployee.id, currentYear, currentMonthNumber].join('/')}
            scope={{ organizationId: activeOrganizationId, companyId: selectedEmployee.empresa_id, employeeId: selectedEmployee.id,
              startsOn: format(monthStart, 'yyyy-MM-dd'), endsOn: format(monthEnd, 'yyyy-MM-dd') }} />
          <JourneyDayPanel key={[activeOrganizationId, selectedEmployee.id, currentYear, currentMonthNumber].join('/')}
            closed={Boolean(assinaturaExistente) || closingPeriod}
            rows={canonicalTimecard.rows.filter(r => (!selectedEmployee.data_admissao || r.dateObj >= selectedEmployee.data_admissao)
              && (!selectedEmployee.data_demissao || r.dateObj <= selectedEmployee.data_demissao))}
            scope={{ organizationId: activeOrganizationId, companyId: selectedEmployee.empresa_id, employeeId: selectedEmployee.id,
              startsOn: format(monthStart, 'yyyy-MM-dd'), endsOn: format(monthEnd, 'yyyy-MM-dd') }} />
          </>
        )}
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
              <p className="font-semibold">Período: {format(monthStart, 'dd/MM/yyyy')} até {format(monthEnd, 'dd/MM/yyyy')}</p>
              <p className="text-muted-foreground">Sistema de Ponto Eletrônico</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b bg-slate-50 print:hidden">
          <span className="text-sm font-medium">Visualização</span>
          <Button size="sm" variant={simpleView?'default':'outline'} aria-pressed={simpleView} onClick={()=>setSimpleView(true)}>Resumida</Button>
          <Button size="sm" variant={!simpleView?'default':'outline'} aria-pressed={!simpleView} onClick={()=>setSimpleView(false)}>Completa</Button>
          <span className="text-xs text-muted-foreground">{assinaturaExistente?'Período fechado':'Fechar período abrange toda a empresa selecionada.'}</span>
        </div>
        <div className="flex-1 overflow-auto">
          {gridRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">Selecione um funcionário para exibir o cartão ponto.</div>
          ) : simpleView && !printing ? (
            <table className="w-full border-collapse text-sm min-w-[560px]">
              <thead className="sticky top-0 bg-slate-100 text-slate-700"><tr>{['Data','Entrada','Saída / intervalo','Retorno','Saída','Situação'].map(label=><th key={label} className="text-left p-2 border-b">{label}</th>)}</tr></thead>
              <tbody>{gridRows.map(row=><tr key={row.dateObj} className="border-b hover:bg-slate-50">
                <td className="p-2 font-medium">{format(parseISO(row.dateObj),'dd/MM')} · {row.weekday}</td>
                {(['e1','s1','e2','s2'] as const).map(field=>{const value=getTimeValue(row.dateObj,field,row[field]);return <td key={field} className="p-2"><button type="button" disabled={!cardReady||Boolean(assinaturaExistente)} className="rounded border px-2 py-1 tabular-nums hover:bg-slate-100" aria-label={`Editar ${field} em ${row.dateObj}`} onClick={()=>openEditDialog(row.dateObj,field,value)}>{value||'--:--'}</button></td>})}
                <td className="p-2 text-xs">{getJustificativa(row.dateObj)?JUSTIFICATIVAS_CONFIG[getJustificativa(row.dateObj)!.tipo].label:row.isFolga?'Folga':timecardReportNotes(row).join(' · ')||'—'}{row.additionalPunches?.length>0&&<span className="block">Mais marcações na visão completa</span>}</td>
              </tr>)}</tbody>
            </table>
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
                        {!!row.additionalPunches?.length && <div>Demais marcações: {row.additionalPunches.join(' · ')}</div>}
                        {timecardReportNotes(row).map(note => <div className="text-red-700 whitespace-normal" key={note}>{note}</div>)}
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
        <DialogContent><DialogHeader><DialogTitle>Editar Horário</DialogTitle></DialogHeader><div className="py-4"><Input value={editValue} onChange={(e) => setEditValue(e.target.value)} placeholder="HH:MM" className="text-center text-lg" autoFocus /><Label className="mt-3 block">Motivo da alteração<Input value={editReason} onChange={e => setEditReason(e.target.value)} maxLength={150} /></Label></div><DialogFooter><Button variant="outline" onClick={() => setEditDialogOpen(false)}>Cancelar</Button><Button onClick={saveManualEdit}>Salvar</Button></DialogFooter></DialogContent>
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
