import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Clock, Grid3X3, Plus, Minus, Loader2 } from 'lucide-react';
import { getScheduleById, createSchedule, updateSchedule } from '@/services/databaseService';
import { Schedule, ScheduleDayConfig, ScheduleType, isScheduleWeekConfig, isScheduleMonthlyConfig, HorasExtrasConfig, defaultHorasExtrasConfig } from '@/types';
import { HorasExtrasConfigDialog } from '@/components/horarios';
import ScheduleTemplatePicker from '@/components/horarios/ScheduleTemplatePicker';
import type { ScheduleTemplate, ScheduleCycleDay } from '@/services/scheduleTemplates';
import { useToast } from '@/hooks/use-toast';
import { format, isValid, parse } from 'date-fns';

const DIAS_SEMANA = [
  { value: 1, label: 'Segunda-feira' }, { value: 2, label: 'Terça-feira' }, { value: 3, label: 'Quarta-feira' },
  { value: 4, label: 'Quinta-feira' }, { value: 5, label: 'Sexta-feira' }, { value: 6, label: 'Sábado' }, { value: 0, label: 'Domingo' },
];

type CicloConfig = ScheduleCycleDay;

const createDefaultDayConfig = (dia: number): ScheduleDayConfig => {
  const isWeekend = dia === 0 || dia === 6;
  return { dia, entrada1: isWeekend ? '' : '08:00', saida1: isWeekend ? '' : '12:00', entrada2: isWeekend ? '' : '13:00', saida2: isWeekend ? '' : (dia === 5 ? '17:00' : '18:00'), entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: !isWeekend, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: isWeekend ? '00:00' : (dia === 5 ? '08:00' : '09:00'), is_extra: isWeekend };
};

const createDefaultWeekConfig = (): ScheduleDayConfig[] => DIAS_SEMANA.map(d => createDefaultDayConfig(d.value));

const createDefaultCicloConfig = (index: number): CicloConfig => ({
  id: `ciclo-${Date.now()}-${index}`, dia: index, duracao: 1, entrada1: index < 5 ? '08:00' : '', saida1: index < 5 ? '12:00' : '',
  entrada2: index < 5 ? '13:00' : '', saida2: index < 5 ? '16:30' : '', entrada3: '', saida3: '', tempo_mais_menos: '',
  tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: false, compensado: false, neutro: index < 5, fechamento: '0',
  grupo_extra: '', somar_t: false, carga: index < 5 ? '07:30' : '00:00', is_folga: index >= 5, is_extra: index >= 5,
});

const createDefaultCiclos = (): CicloConfig[] => Array.from({ length: 7 }, (_, i) => createDefaultCicloConfig(i));

export default function HorarioForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditing = id && id !== 'novo';
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [formData, setFormData] = useState({ numero: '', descricao: '', tipo: 'SEMANAL' as ScheduleType, desativado: false, dataBase: '01/11/2025' });
  const [diasConfig, setDiasConfig] = useState<ScheduleDayConfig[]>(createDefaultWeekConfig());
  const [ciclosConfig, setCiclosConfig] = useState<CicloConfig[]>(createDefaultCiclos());
  const [horasExtrasConfig, setHorasExtrasConfig] = useState<HorasExtrasConfig>(defaultHorasExtrasConfig);
  const [horasExtrasDialogOpen, setHorasExtrasDialogOpen] = useState(false);
  const [horarioPadrao, setHorarioPadrao] = useState<ScheduleDayConfig>({ dia: 0, entrada1: '', saida1: '', entrada2: '', saida2: '', entrada3: '', saida3: '', tempo_mais_menos: '', tolerancia_extra: 5, tolerancia_falta: 5, almoco_livre: false, compensado: false, neutro: false, fechamento: '0', grupo_extra: '', somar_t: false, carga: '00:00', is_extra: false });

  useEffect(() => {
    const loadSchedule = async () => {
      if (isEditing && id) {
        setIsInitializing(true);
        try {
          const schedule = await getScheduleById(id);
          if (schedule) {
            setFormData({ numero: schedule.numero || '', descricao: schedule.descricao, tipo: schedule.tipo, desativado: schedule.desativado || false, dataBase: '01/11/2025' });
            if (isScheduleWeekConfig(schedule.config) && schedule.config.dias) {
              if (schedule.tipo === 'CICLICO') {
                setCiclosConfig(schedule.config.dias.map((day, index) => ({
                  ...day,
                  id: (day as CicloConfig).id || `ciclo-loaded-${index}`,
                  duracao: (day as CicloConfig).duracao || 1,
                  is_folga: (day as CicloConfig).is_folga ?? day.is_extra,
                })));
                if (schedule.config.data_base) {
                  const dataBase = schedule.config.data_base;
                  const [year, month, day] = dataBase.split('-');
                  setFormData((current) => ({
                    ...current,
                    dataBase: day ? `${day}/${month}/${year}` : dataBase,
                  }));
                }
              } else {
                setDiasConfig(schedule.config.dias);
              }
            }
            if (isScheduleMonthlyConfig(schedule.config) && schedule.config.horario_padrao) {
              setHorarioPadrao(schedule.config.horario_padrao);
            }
            if (schedule.horas_extras_config) setHorasExtrasConfig(schedule.horas_extras_config);
          }
        } catch (error) { toast({ title: 'Erro', description: 'Erro ao carregar horário.', variant: 'destructive' }); } finally { setIsInitializing(false); }
      } else { setIsInitializing(false); }
    };
    loadSchedule();
  }, [id, isEditing, toast]);

  const updateDayConfig = (diaIndex: number, field: keyof ScheduleDayConfig, value: string | number | boolean) => {
    setDiasConfig(prev => {
      const newConfig = [...prev]; newConfig[diaIndex] = { ...newConfig[diaIndex], [field]: value };
      if (field === 'is_extra') {
        newConfig[diaIndex].carga = value === true ? '00:00' : calculateDayCarga(newConfig[diaIndex]);
      }
      if (['entrada1', 'saida1', 'entrada2', 'saida2'].includes(field as string)) {
        const day = newConfig[diaIndex];
        if (!day.is_extra) { newConfig[diaIndex].carga = calculateDayCarga(day); }
      }
      return newConfig;
    });
  };

  const updateCicloConfig = (index: number, field: keyof CicloConfig, value: string | number | boolean) => {
    setCiclosConfig(prev => {
      const newConfig = [...prev]; newConfig[index] = { ...newConfig[index], [field]: value };
      if (field === 'is_folga') {
        newConfig[index].is_extra = value === true;
        newConfig[index].carga = value === true ? '00:00' : calculateCicloCarga(newConfig[index]);
      }
      if (['entrada1', 'saida1', 'entrada2', 'saida2'].includes(field as string)) {
        if (!newConfig[index].is_folga) { newConfig[index].carga = calculateCicloCarga(newConfig[index]); }
      }
      return newConfig;
    });
  };

  const updateHorarioPadrao = (field: keyof ScheduleDayConfig, value: string | number | boolean) => {
    setHorarioPadrao((current) => {
      const next = { ...current, [field]: value };
      if (['entrada1', 'saida1', 'entrada2', 'saida2', 'entrada3', 'saida3'].includes(field as string)) {
        next.carga = calculateDayCarga(next);
      }
      return next;
    });
  };

  const addCiclo = () => setCiclosConfig(prev => [...prev, createDefaultCicloConfig(prev.length)]);
  const removeCiclo = () => { if (ciclosConfig.length > 1) setCiclosConfig(prev => prev.slice(0, -1)); };

  const applyTemplate = (template: ScheduleTemplate) => {
    setFormData((current) => ({
      ...current,
      tipo: template.type,
      descricao: current.descricao || template.label,
      dataBase: template.dataBase || current.dataBase,
    }));
    if (template.weeklyDays) setDiasConfig(template.weeklyDays.map((day) => ({ ...day })));
    if (template.cycleDays) setCiclosConfig(template.cycleDays.map((day) => ({ ...day })));
    if (template.monthlyDefault) setHorarioPadrao({ ...template.monthlyDefault });
    toast({ title: 'Template aplicado', description: `${template.label} carregado. Revise os horários e salve quando estiver tudo correto.` });
  };

  const calculateDayCarga = (day: ScheduleDayConfig): string => {
    try {
      let totalMinutos = 0;
      const addInterval = (start?: string, end?: string) => {
        if (!start || !end) return;
        const [startHour, startMinute] = start.split(':').map(Number);
        const [endHour, endMinute] = end.split(':').map(Number);
        let interval = (endHour * 60 + endMinute) - (startHour * 60 + startMinute);
        if (interval < 0) interval += 24 * 60;
        totalMinutos += interval;
      };
      addInterval(day.entrada1, day.saida1);
      addInterval(day.entrada2, day.saida2);
      addInterval(day.entrada3, day.saida3);
      if (totalMinutos < 0) totalMinutos = 0;
      const horas = Math.floor(totalMinutos / 60); const minutos = totalMinutos % 60;
      return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
    } catch { return '00:00'; }
  };

  const calculateCicloCarga = (ciclo: CicloConfig): string => {
    try {
      let totalMinutos = 0;
      const addInterval = (start?: string, end?: string) => {
        if (!start || !end) return;
        const [startHour, startMinute] = start.split(':').map(Number);
        const [endHour, endMinute] = end.split(':').map(Number);
        let interval = (endHour * 60 + endMinute) - (startHour * 60 + startMinute);
        if (interval < 0) interval += 24 * 60;
        totalMinutos += interval;
      };
      addInterval(ciclo.entrada1, ciclo.saida1);
      addInterval(ciclo.entrada2, ciclo.saida2);
      addInterval(ciclo.entrada3, ciclo.saida3);
      if (totalMinutos < 0) totalMinutos = 0;
      const horas = Math.floor(totalMinutos / 60); const minutos = totalMinutos % 60;
      return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
    } catch { return '00:00'; }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.tipo === 'CICLICO') {
      const parsed = parse(formData.dataBase, 'dd/MM/yyyy', new Date());
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(formData.dataBase) || !isValid(parsed) || format(parsed, 'dd/MM/yyyy') !== formData.dataBase) {
        toast({ title: 'Data base inválida', description: 'Informe uma data existente no formato DD/MM/AAAA.', variant: 'destructive' });
        return;
      }
    }
    setIsLoading(true);
    try {
      let config: any;
      if (formData.tipo === 'MENSAL') {
        config = { tipos_dia: [], escala_padrao: Array(31).fill(''), horario_padrao: horarioPadrao };
      } else if (formData.tipo === 'CICLICO') {
        config = { dias: ciclosConfig.map((c, i) => ({ ...c, dia: i })), data_base: formData.dataBase };
      } else {
        config = { dias: diasConfig };
      }
      const scheduleData = { numero: formData.numero, descricao: formData.descricao, tipo: formData.tipo, desativado: formData.desativado, config, horas_extras_config: horasExtrasConfig };
      if (isEditing && id) { await updateSchedule(id, scheduleData); toast({ title: 'Horário atualizado', description: 'O horário foi atualizado com sucesso.' }); } 
      else { await createSchedule(scheduleData); toast({ title: 'Horário cadastrado', description: 'O horário foi cadastrado com sucesso.' }); }
      navigate('/cadastros/horarios');
    } catch (error) { toast({ title: 'Erro', description: 'Não foi possível salvar o horário.', variant: 'destructive' }); } finally { setIsLoading(false); }
  };

  const getDayLabel = (dia: number): string => DIAS_SEMANA.find(d => d.value === dia)?.label || '';
  const inputStyle = "h-7 text-xs px-1 text-center border-0 bg-transparent focus:bg-white focus:border focus:border-input";

  if (isInitializing) return <AppLayout><div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div></AppLayout>;

  return (
    <AppLayout>
      <div className="flex flex-col h-full bg-background">
        <div className="flex items-center justify-between border-b bg-card px-4 py-2.5">
          <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-muted-foreground" /><h1 className="text-sm font-semibold text-foreground uppercase tracking-wide">HORÁRIO</h1></div>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" size="icon" className="h-8 w-8 border-muted-foreground/30" onClick={() => setHorasExtrasDialogOpen(true)} aria-label="Configurações de horas extras" title="Configurações de Horas Extras"><Grid3X3 className="w-4 h-4" /></Button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 space-y-3 bg-card">
            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg"><Label className="text-right text-xs">Número <span className="text-red-500">★</span></Label><Input value={formData.numero} onChange={(e) => setFormData({ ...formData, numero: e.target.value })} className="h-8 max-w-[200px] text-xs" required /></div>
            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg"><Label className="text-right text-xs">Descrição <span className="text-red-500">★</span></Label><Input value={formData.descricao} onChange={(e) => setFormData({ ...formData, descricao: e.target.value })} placeholder="HORARIO - 08:00 as 18:00" className="h-8 text-xs" required /></div>
            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg"><Label className="text-right text-xs">Tipo de Horário <span className="text-red-500">★</span></Label><Select value={formData.tipo} onValueChange={(v) => setFormData({ ...formData, tipo: v as ScheduleType })}><SelectTrigger className="h-8 max-w-[280px] text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="SEMANAL">Semanal</SelectItem><SelectItem value="CICLICO">Escala Cíclica</SelectItem><SelectItem value="MENSAL">Escala Mensal</SelectItem></SelectContent></Select></div>
            <ScheduleTemplatePicker onApply={applyTemplate} />
            {formData.tipo === 'CICLICO' && (<div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg"><Label htmlFor="schedule-base-date" className="text-right text-xs">Data Base <span className="text-red-500">★</span></Label><div className="flex items-center gap-1"><Input id="schedule-base-date" value={formData.dataBase} onChange={(e) => setFormData({ ...formData, dataBase: e.target.value })} className="h-8 w-28 text-xs" placeholder="01/11/2025" /><div className="ml-auto flex gap-1"><Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={addCiclo} aria-label="Adicionar dia ao ciclo"><Plus className="w-4 h-4" /></Button><Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={removeCiclo} disabled={ciclosConfig.length <= 1} aria-label="Remover último dia do ciclo"><Minus className="w-4 h-4" /></Button></div></div></div>)}
          </div>
          <div className="flex-1 overflow-auto p-4 pt-0">
            {formData.tipo === 'SEMANAL' && (
              <div className="border rounded-md bg-white">
                <Table>
                  <TableHeader className="bg-slate-100 sticky top-0"><TableRow className="h-8"><TableHead className="h-8 text-xs font-semibold text-slate-700 w-[120px]">Dia</TableHead><TableHead className="h-8 text-xs font-semibold text-slate-700 text-center">Ent 1</TableHead><TableHead className="h-8 text-xs font-semibold text-slate-700 text-center">Sai 1</TableHead><TableHead className="h-8 text-xs font-semibold text-slate-700 text-center">Ent 2</TableHead><TableHead className="h-8 text-xs font-semibold text-slate-700 text-center">Sai 2</TableHead><TableHead className="h-8 text-xs font-semibold text-slate-700 text-center">Carga</TableHead><TableHead className="h-8 text-xs font-semibold text-slate-700 text-center w-[50px]">Folga</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {diasConfig.map((dia, index) => (
                      <TableRow key={dia.dia} className="h-8 hover:bg-slate-50">
                        <TableCell className="h-8 py-0 text-xs font-medium">{getDayLabel(dia.dia)}</TableCell>
                        <TableCell className="h-8 p-0"><Input value={dia.entrada1} onChange={(e) => updateDayConfig(index, 'entrada1', e.target.value)} className={inputStyle} disabled={dia.is_extra} /></TableCell>
                        <TableCell className="h-8 p-0"><Input value={dia.saida1} onChange={(e) => updateDayConfig(index, 'saida1', e.target.value)} className={inputStyle} disabled={dia.is_extra} /></TableCell>
                        <TableCell className="h-8 p-0"><Input value={dia.entrada2} onChange={(e) => updateDayConfig(index, 'entrada2', e.target.value)} className={inputStyle} disabled={dia.is_extra} /></TableCell>
                        <TableCell className="h-8 p-0"><Input value={dia.saida2} onChange={(e) => updateDayConfig(index, 'saida2', e.target.value)} className={inputStyle} disabled={dia.is_extra} /></TableCell>
                        <TableCell className="h-8 p-0"><Input value={dia.carga} readOnly className={`${inputStyle} bg-slate-50 font-medium text-slate-600`} /></TableCell>
                        <TableCell className="h-8 p-0 text-center"><Checkbox checked={dia.is_extra} onCheckedChange={(checked) => updateDayConfig(index, 'is_extra', checked === true)} className="h-4 w-4" /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {formData.tipo === 'CICLICO' && (
              <div className="border rounded-md bg-white">
                <Table>
                  <TableHeader className="bg-slate-100 sticky top-0"><TableRow className="h-8"><TableHead className="h-8 text-xs font-semibold">Dia do ciclo</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Ent 1</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Sai 1</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Ent 2</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Sai 2</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Carga</TableHead><TableHead className="h-8 text-xs font-semibold text-center w-[70px]">Folga</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {ciclosConfig.map((ciclo, index) => (
                      <TableRow key={ciclo.id} className="h-8 hover:bg-slate-50">
                        <TableCell className="h-8 py-0 text-xs font-medium">{index + 1}</TableCell>
                        {(['entrada1', 'saida1', 'entrada2', 'saida2'] as const).map((field) => (
                          <TableCell key={field} className="h-8 p-0"><Input value={ciclo[field]} onChange={(event) => updateCicloConfig(index, field, event.target.value)} className={inputStyle} disabled={ciclo.is_folga} /></TableCell>
                        ))}
                        <TableCell className="h-8 p-0"><Input value={ciclo.carga} readOnly className={`${inputStyle} bg-slate-50 font-medium text-slate-600`} /></TableCell>
                        <TableCell className="h-8 p-0 text-center"><Checkbox checked={ciclo.is_folga} onCheckedChange={(checked) => updateCicloConfig(index, 'is_folga', checked === true)} className="h-4 w-4" /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {formData.tipo === 'MENSAL' && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">Defina o horário padrão. Os tipos de dia e a distribuição do mês podem ser ajustados depois na Escala Mensal.</p>
                <div className="border rounded-md bg-white">
                  <Table>
                    <TableHeader className="bg-slate-100"><TableRow className="h-8"><TableHead className="h-8 text-xs font-semibold">Padrão mensal</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Ent 1</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Sai 1</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Ent 2</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Sai 2</TableHead><TableHead className="h-8 text-xs font-semibold text-center">Carga</TableHead></TableRow></TableHeader>
                    <TableBody><TableRow className="h-8"><TableCell className="h-8 py-0 text-xs font-medium">Dia útil</TableCell>{(['entrada1', 'saida1', 'entrada2', 'saida2'] as const).map((field) => <TableCell key={field} className="h-8 p-0"><Input value={horarioPadrao[field]} onChange={(event) => updateHorarioPadrao(field, event.target.value)} className={inputStyle} /></TableCell>)}<TableCell className="h-8 p-0"><Input value={horarioPadrao.carga} readOnly className={`${inputStyle} bg-slate-50 font-medium text-slate-600`} /></TableCell></TableRow></TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
          <div className="p-4 border-t bg-card flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => navigate('/cadastros/horarios')}>Cancelar</Button><Button type="submit" disabled={isLoading}>{isLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}Salvar</Button></div>
        </form>
        <HorasExtrasConfigDialog open={horasExtrasDialogOpen} onOpenChange={setHorasExtrasDialogOpen} config={horasExtrasConfig} onSave={setHorasExtrasConfig} />
      </div>
    </AppLayout>
  );
}
