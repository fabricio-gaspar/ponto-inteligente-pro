import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  History,
  Loader2,
  Save,
  UserRound,
} from 'lucide-react';
import { addDays, format, parseISO } from 'date-fns';
import { AppLayout } from '@/components/layout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { getEmployees, getSchedules } from '@/services/databaseService';
import {
  cancelEmployeeScheduleAssignment,
  cancelEmployeeScheduleDayOverride,
  createEmployeeScheduleAssignment,
  listEmployeeScheduleAssignments,
  listEmployeeScheduleDayOverrides,
  saveEmployeeScheduleDayOverride,
} from '@/services/employeeScheduleService';
import {
  buildCalendarDay,
  buildSchedulePreview,
  effectiveScheduleForDate,
  analyzeSchedulePreview,
  type ScheduleCalendarDay,
} from '@/services/scheduleCalendar';
import type {
  Employee,
  EmployeeScheduleAssignment,
  EmployeeScheduleDayOverride,
  Schedule,
} from '@/types';

function monthEnd(date: string): string {
  const start = parseISO(date);
  return format(new Date(start.getFullYear(), start.getMonth() + 1, 0), 'yyyy-MM-dd');
}

function minutesLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${hours}h${String(remainder).padStart(2, '0')}`;
}

function slotsLabel(day?: ScheduleCalendarDay): string {
  if (!day || day.dayOff) return 'Folga';
  return day.intervals.map((interval) => `${interval.start}–${interval.end}`).join(' · ');
}

export default function PlanejamentoJornada() {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [scheduleId, setScheduleId] = useState('');
  const [validFrom, setValidFrom] = useState(today);
  const [validTo, setValidTo] = useState(monthEnd(today));
  const [reason, setReason] = useState('Alteração planejada de jornada');
  const [assignments, setAssignments] = useState<EmployeeScheduleAssignment[]>([]);
  const [overrides, setOverrides] = useState<EmployeeScheduleDayOverride[]>([]);
  const [overrideDate, setOverrideDate] = useState(today);
  const [overrideScheduleId, setOverrideScheduleId] = useState('');
  const [overrideDayOff, setOverrideDayOff] = useState(false);
  const [overrideReason, setOverrideReason] = useState('Exceção operacional do dia');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const { toast } = useToast();

  const selectedEmployee = employees.find((item) => item.id === employeeId);
  const selectedSchedule = schedules.find((item) => item.id === scheduleId);
  const scheduleById = useMemo(
    () => new Map(schedules.map((schedule) => [schedule.id, schedule])),
    [schedules],
  );

  const loadHistory = useCallback(async (selectedEmployeeId: string) => {
    if (!selectedEmployeeId) {
      setAssignments([]);
      setOverrides([]);
      return;
    }
    try {
      const [assignmentRows, overrideRows] = await Promise.all([
        listEmployeeScheduleAssignments(selectedEmployeeId),
        listEmployeeScheduleDayOverrides(selectedEmployeeId),
      ]);
      setAssignments(assignmentRows);
      setOverrides(overrideRows);
      setStorageAvailable(true);
    } catch (error) {
      setAssignments([]);
      setOverrides([]);
      setStorageAvailable(false);
      console.warn('Planejamento ainda não implantado no banco remoto.', error);
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const [employeeRows, scheduleRows] = await Promise.all([
          getEmployees(),
          getSchedules(),
        ]);
        const activeEmployees = employeeRows.filter((employee) => employee.ativo);
        const activeSchedules = scheduleRows.filter((schedule) => !schedule.desativado);
        setEmployees(activeEmployees);
        setSchedules(activeSchedules);
        const firstEmployee = activeEmployees[0];
        if (firstEmployee) {
          setEmployeeId(firstEmployee.id);
          setScheduleId(firstEmployee.horario_id || activeSchedules[0]?.id || '');
          setOverrideScheduleId(firstEmployee.horario_id || activeSchedules[0]?.id || '');
        } else if (activeSchedules[0]) {
          setScheduleId(activeSchedules[0].id);
          setOverrideScheduleId(activeSchedules[0].id);
        }
      } catch (error) {
        toast({
          title: 'Não foi possível carregar o planejamento',
          description: error instanceof Error ? error.message : 'Tente novamente.',
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [toast]);

  useEffect(() => {
    void loadHistory(employeeId);
  }, [employeeId, loadHistory]);

  const proposedPreview = useMemo(() => {
    if (!selectedSchedule || !validFrom || !validTo || validTo < validFrom) return [];
    return buildSchedulePreview(selectedSchedule, validFrom, validTo);
  }, [selectedSchedule, validFrom, validTo]);

  const currentPreview = useMemo(() => {
    if (!selectedEmployee || !validFrom || !validTo || validTo < validFrom) return [];
    const result: ScheduleCalendarDay[] = [];
    for (let cursor = parseISO(validFrom); cursor <= parseISO(validTo); cursor = addDays(cursor, 1)) {
      const date = format(cursor, 'yyyy-MM-dd');
      const effective = effectiveScheduleForDate(
        selectedEmployee.horario_id,
        date,
        assignments,
        overrides,
      );
      const effectiveSchedule = effective.scheduleId
        ? scheduleById.get(effective.scheduleId)
        : undefined;
      if (effective.dayOff || !effectiveSchedule) {
        result.push({
          date,
          weekday: format(cursor, 'EEE'),
          scheduleId: effectiveSchedule?.id || '',
          scheduleDescription: effective.dayOff ? 'Folga programada' : 'Sem horário',
          source: effective.source,
          intervals: [],
          expectedMinutes: 0,
          dayOff: true,
          crossesMidnight: false,
          warnings: effectiveSchedule ? [] : ['Nenhum horário vigente'],
        });
      } else {
        result.push(buildCalendarDay(effectiveSchedule, cursor, effective.source));
      }
    }
    return result;
  }, [assignments, overrides, scheduleById, selectedEmployee, validFrom, validTo]);

  const comparison = useMemo(() => proposedPreview.map((proposed, index) => {
    const current = currentPreview[index];
    const changed = !current
      || current.scheduleId !== proposed.scheduleId
      || current.expectedMinutes !== proposed.expectedMinutes
      || slotsLabel(current) !== slotsLabel(proposed);
    return { current, proposed, changed };
  }), [currentPreview, proposedPreview]);

  const proposedMinutes = proposedPreview.reduce((total, day) => total + day.expectedMinutes, 0);
  const workdays = proposedPreview.filter((day) => !day.dayOff).length;
  const complianceWarnings = useMemo(
    () => analyzeSchedulePreview(proposedPreview),
    [proposedPreview],
  );
  const warningCount = proposedPreview.reduce(
    (total, day) => total + day.warnings.length,
    complianceWarnings.length,
  );

  const handleSaveAssignment = async () => {
    if (!selectedEmployee || !selectedSchedule) return;
    setSaving(true);
    try {
      await createEmployeeScheduleAssignment({
        employeeId: selectedEmployee.id,
        scheduleId: selectedSchedule.id,
        validFrom,
        validTo: validTo || null,
        reason,
      });
      await loadHistory(selectedEmployee.id);
      toast({
        title: 'Horário aplicado',
        description: `A vigência foi registrada para ${selectedEmployee.nome}.`,
      });
    } catch (error) {
      toast({
        title: 'Não foi possível aplicar',
        description: error instanceof Error ? error.message : 'Verifique sobreposição e período fechado.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOverride = async () => {
    if (!selectedEmployee) return;
    setSaving(true);
    try {
      await saveEmployeeScheduleDayOverride({
        employeeId: selectedEmployee.id,
        workDate: overrideDate,
        scheduleId: overrideDayOff ? null : overrideScheduleId,
        isDayOff: overrideDayOff,
        reason: overrideReason,
      });
      await loadHistory(selectedEmployee.id);
      toast({ title: 'Exceção aplicada', description: 'O dia foi atualizado no histórico da jornada.' });
    } catch (error) {
      toast({
        title: 'Não foi possível salvar a exceção',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelAssignment = async (id: string) => {
    const cancellationReason = window.prompt('Motivo do cancelamento (mínimo de 10 caracteres):');
    if (!cancellationReason || !selectedEmployee) return;
    try {
      await cancelEmployeeScheduleAssignment(id, cancellationReason);
      await loadHistory(selectedEmployee.id);
      toast({ title: 'Vigência cancelada' });
    } catch (error) {
      toast({
        title: 'Não foi possível cancelar',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const cancelOverride = async (id: string) => {
    const cancellationReason = window.prompt('Motivo do cancelamento (mínimo de 10 caracteres):');
    if (!cancellationReason || !selectedEmployee) return;
    try {
      await cancelEmployeeScheduleDayOverride(id, cancellationReason);
      await loadHistory(selectedEmployee.id);
      toast({ title: 'Exceção cancelada' });
    } catch (error) {
      toast({
        title: 'Não foi possível cancelar',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  if (loading) {
    return <AppLayout><div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div></AppLayout>;
  }

  return (
    <AppLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Planejamento de jornada</h1>
          <p className="text-muted-foreground">
            Simule, compare e aplique horários por funcionário com vigência e histórico.
          </p>
        </div>

        {!storageAvailable && (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Modo de visualização</AlertTitle>
            <AlertDescription>
              O simulador está disponível, mas a migration de planejamento ainda precisa ser aplicada no Supabase para salvar vigências e exceções.
            </AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><UserRound className="h-4 w-4" /> Quem e quando</CardTitle>
            <CardDescription>Escolha o funcionário, o novo horário e o período de validade.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <div className="space-y-1.5 xl:col-span-2">
              <Label>Funcionário</Label>
              <Select value={employeeId} onValueChange={(value) => {
                setEmployeeId(value);
                const employee = employees.find((item) => item.id === value);
                if (employee?.horario_id) {
                  setScheduleId(employee.horario_id);
                  setOverrideScheduleId(employee.horario_id);
                }
              }}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>{employees.map((employee) => (
                  <SelectItem key={employee.id} value={employee.id}>{employee.nome} · {employee.matricula}</SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Novo horário</Label>
              <Select value={scheduleId} onValueChange={setScheduleId}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>{schedules.map((schedule) => (
                  <SelectItem key={schedule.id} value={schedule.id}>{schedule.numero} · {schedule.descricao}</SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Início da vigência</Label>
              <Input type="date" value={validFrom} onChange={(event) => setValidFrom(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Fim da vigência</Label>
              <Input type="date" value={validTo} min={validFrom} onChange={(event) => setValidTo(event.target.value)} />
            </div>
            <div className="space-y-1.5 md:col-span-2 xl:col-span-4">
              <Label>Motivo</Label>
              <Input value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <div className="flex items-end">
              <Button className="w-full" onClick={handleSaveAssignment} disabled={saving || !storageAvailable || comparison.length === 0}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Confirmar aplicação
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="flex items-center gap-3 p-4"><CalendarDays className="h-8 w-8 text-primary" /><div><p className="text-2xl font-bold">{workdays}</p><p className="text-xs text-muted-foreground">dias de trabalho</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 p-4"><Clock3 className="h-8 w-8 text-primary" /><div><p className="text-2xl font-bold">{minutesLabel(proposedMinutes)}</p><p className="text-xs text-muted-foreground">carga prevista no período</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 p-4">{warningCount ? <AlertTriangle className="h-8 w-8 text-amber-500" /> : <CheckCircle2 className="h-8 w-8 text-emerald-500" />}<div><p className="text-2xl font-bold">{warningCount}</p><p className="text-xs text-muted-foreground">alertas para revisar</p></div></CardContent></Card>
        </div>

        {complianceWarnings.length > 0 && (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Pontos para validar antes de aplicar</AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {complianceWarnings.slice(0, 5).map((warning) => (
                  <li key={`${warning.code}-${warning.date}`}>{warning.message}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs">Alertas são preventivos; acordos individuais e normas coletivas podem alterar o enquadramento.</p>
            </AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="preview">
          <TabsList>
            <TabsTrigger value="preview">Preview comparativo</TabsTrigger>
            <TabsTrigger value="exception">Exceção diária</TabsTrigger>
            <TabsTrigger value="history">Histórico</TabsTrigger>
          </TabsList>

          <TabsContent value="preview">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Como o horário será aplicado</CardTitle>
                <CardDescription>Os valores à esquerda representam a regra vigente; à direita, a proposta antes de confirmar.</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Atual</TableHead><TableHead>Proposta</TableHead><TableHead>Carga</TableHead><TableHead>Situação</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {comparison.map(({ current, proposed, changed }) => (
                      <TableRow key={proposed.date} className={changed ? 'bg-primary/[0.03]' : ''}>
                        <TableCell className="whitespace-nowrap font-medium">{format(parseISO(proposed.date), 'dd/MM/yyyy')} · {proposed.weekday}</TableCell>
                        <TableCell><div className="text-xs"><p className="font-medium">{current?.scheduleDescription || 'Sem horário'}</p><p className="text-muted-foreground">{slotsLabel(current)}</p></div></TableCell>
                        <TableCell><div className="text-xs"><p className="font-medium">{proposed.scheduleDescription}</p><p className="text-muted-foreground">{slotsLabel(proposed)}</p>{proposed.warnings.map((warning) => <p key={warning} className="text-amber-700">{warning}</p>)}</div></TableCell>
                        <TableCell>{minutesLabel(proposed.expectedMinutes)}</TableCell>
                        <TableCell>{changed ? <Badge>Será alterado</Badge> : <Badge variant="secondary">Sem mudança</Badge>}</TableCell>
                      </TableRow>
                    ))}
                    {comparison.length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">Selecione funcionário, horário e período válidos.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="exception">
            <Card>
              <CardHeader><CardTitle className="text-base">Horário ou folga diferente em um dia</CardTitle><CardDescription>Use para troca de turno, cobertura, treinamento ou folga excepcional. A alteração fica auditável.</CardDescription></CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                <div className="space-y-1.5"><Label>Data</Label><Input type="date" value={overrideDate} onChange={(event) => setOverrideDate(event.target.value)} /></div>
                <div className="space-y-1.5 xl:col-span-2"><Label>Horário do dia</Label><Select value={overrideScheduleId} onValueChange={setOverrideScheduleId} disabled={overrideDayOff}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{schedules.map((schedule) => <SelectItem key={schedule.id} value={schedule.id}>{schedule.numero} · {schedule.descricao}</SelectItem>)}</SelectContent></Select></div>
                <div className="flex items-center gap-2 pt-7"><Checkbox id="day-off" checked={overrideDayOff} onCheckedChange={(checked) => setOverrideDayOff(checked === true)} /><Label htmlFor="day-off">Folga neste dia</Label></div>
                <div className="space-y-1.5 xl:col-span-4"><Label>Motivo</Label><Input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} /></div>
                <div className="flex items-end"><Button className="w-full" onClick={handleSaveOverride} disabled={saving || !storageAvailable}><Save className="mr-2 h-4 w-4" />Salvar exceção</Button></div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="history">
            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" />Vigências</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {assignments.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
                      <div><p className="font-medium">{item.schedule?.descricao || scheduleById.get(item.schedule_id)?.descricao || 'Horário'}</p><p className="text-muted-foreground">{format(parseISO(item.valid_from), 'dd/MM/yyyy')} até {item.valid_to ? format(parseISO(item.valid_to), 'dd/MM/yyyy') : 'sem data final'}</p><p className="text-xs text-muted-foreground">{item.reason}</p></div>
                      {item.status === 'active' ? <Button variant="outline" size="sm" onClick={() => void cancelAssignment(item.id)}>Cancelar</Button> : <Badge variant="secondary">Cancelada</Badge>}
                    </div>
                  ))}
                  {assignments.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma vigência registrada.</p>}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-4 w-4" />Exceções diárias</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {overrides.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
                      <div><p className="font-medium">{format(parseISO(item.work_date), 'dd/MM/yyyy')} · {item.is_day_off ? 'Folga' : item.schedule?.descricao || scheduleById.get(item.schedule_id || '')?.descricao}</p><p className="text-xs text-muted-foreground">{item.reason}</p></div>
                      {item.status === 'active' ? <Button variant="outline" size="sm" onClick={() => void cancelOverride(item.id)}>Cancelar</Button> : <Badge variant="secondary">Cancelada</Badge>}
                    </div>
                  ))}
                  {overrides.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma exceção registrada.</p>}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
