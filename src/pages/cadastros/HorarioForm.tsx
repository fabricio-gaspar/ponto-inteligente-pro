import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { 
  Clock, 
  Settings, 
  Monitor, 
  Grid3X3, 
  Plus, 
  Minus,
  ArrowLeftRight,
  PenLine,
  ListFilter,
  Calendar,
} from 'lucide-react';
import { getScheduleById, createSchedule, updateSchedule } from '@/services/databaseService';
import { 
  Schedule, 
  ScheduleDayConfig, 
  ScheduleType, 
  TipoDia, 
  ScheduleMonthlyConfig,
  isScheduleWeekConfig,
  isScheduleMonthlyConfig,
  HorasExtrasConfig,
  defaultHorasExtrasConfig,
} from '@/types';
import { HorasExtrasConfigDialog } from '@/components/horarios';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const DIAS_SEMANA = [
  { value: 1, label: 'Segunda-feira' },
  { value: 2, label: 'Terça-feira' },
  { value: 3, label: 'Quarta-feira' },
  { value: 4, label: 'Quinta-feira' },
  { value: 5, label: 'Sexta-feira' },
  { value: 6, label: 'Sábado' },
  { value: 0, label: 'Domingo' },
];

interface CicloConfig {
  id: string;
  duracao: number;
  entrada1: string;
  saida1: string;
  entrada2: string;
  saida2: string;
  entrada3: string;
  saida3: string;
  tempo_mais_menos: string;
  tolerancia_extra: number;
  tolerancia_falta: number;
  almoco_livre: boolean;
  compensado: boolean;
  neutro: boolean;
  fechamento: string;
  grupo_extra: string;
  somar_t: boolean;
  carga: string;
  is_folga: boolean;
}

const createDefaultDayConfig = (dia: number): ScheduleDayConfig => {
  const isWeekend = dia === 0 || dia === 6;
  return {
    dia,
    entrada1: isWeekend ? '' : '08:00',
    saida1: isWeekend ? '' : '12:00',
    entrada2: isWeekend ? '' : '13:00',
    saida2: isWeekend ? '' : (dia === 5 ? '17:00' : '18:00'),
    entrada3: '',
    saida3: '',
    tempo_mais_menos: '',
    tolerancia_extra: 5,
    tolerancia_falta: 5,
    almoco_livre: !isWeekend,
    compensado: false,
    neutro: false,
    fechamento: '0',
    grupo_extra: '',
    somar_t: false,
    carga: isWeekend ? '00:00' : (dia === 5 ? '08:00' : '09:00'),
    is_extra: isWeekend,
  };
};

const createDefaultWeekConfig = (): ScheduleDayConfig[] => {
  return DIAS_SEMANA.map(d => createDefaultDayConfig(d.value));
};

const createDefaultCicloConfig = (index: number): CicloConfig => ({
  id: `ciclo-${Date.now()}-${index}`,
  duracao: 1,
  entrada1: index < 5 ? '08:00' : '',
  saida1: index < 5 ? '12:00' : '',
  entrada2: index < 5 ? '13:00' : '',
  saida2: index < 5 ? '16:30' : '',
  entrada3: '',
  saida3: '',
  tempo_mais_menos: '',
  tolerancia_extra: 5,
  tolerancia_falta: 5,
  almoco_livre: false,
  compensado: false,
  neutro: index < 5,
  fechamento: '0',
  grupo_extra: '',
  somar_t: false,
  carga: index < 5 ? '07:30' : '00:00',
  is_folga: index >= 5,
});

const createDefaultCiclos = (): CicloConfig[] => {
  return Array.from({ length: 7 }, (_, i) => createDefaultCicloConfig(i));
};

export default function HorarioForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditing = id && id !== 'novo';
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    numero: '',
    descricao: '',
    tipo: 'SEMANAL' as ScheduleType,
    desativado: false,
    dataBase: '01/11/2025',
  });

  const [diasConfig, setDiasConfig] = useState<ScheduleDayConfig[]>(createDefaultWeekConfig());
  const [ciclosConfig, setCiclosConfig] = useState<CicloConfig[]>(createDefaultCiclos());
  const [horasExtrasConfig, setHorasExtrasConfig] = useState<HorasExtrasConfig>(defaultHorasExtrasConfig);
  const [horasExtrasDialogOpen, setHorasExtrasDialogOpen] = useState(false);
  const [horarioPadrao, setHorarioPadrao] = useState<ScheduleDayConfig>({
    dia: 0,
    entrada1: '',
    saida1: '',
    entrada2: '',
    saida2: '',
    entrada3: '',
    saida3: '',
    tempo_mais_menos: '',
    tolerancia_extra: 5,
    tolerancia_falta: 5,
    almoco_livre: false,
    compensado: false,
    neutro: false,
    fechamento: '0',
    grupo_extra: '',
    somar_t: false,
    carga: '00:00',
    is_extra: false,
  });

  useEffect(() => {
    if (isEditing && id) {
      const schedule = getScheduleById(id);
      if (schedule) {
        setFormData({
          numero: schedule.numero || '',
          descricao: schedule.descricao,
          tipo: schedule.tipo,
          desativado: schedule.desativado || false,
          dataBase: '01/11/2025',
        });
        
        if (isScheduleWeekConfig(schedule.config) && schedule.config.dias) {
          setDiasConfig(schedule.config.dias);
        } else if (isScheduleMonthlyConfig(schedule.config)) {
          // Handle monthly config if needed
        }
      }
    }
  }, [id, isEditing]);

  const updateDayConfig = (diaIndex: number, field: keyof ScheduleDayConfig, value: string | number | boolean) => {
    setDiasConfig(prev => {
      const newConfig = [...prev];
      newConfig[diaIndex] = { ...newConfig[diaIndex], [field]: value };
      
      // Recalcular carga automaticamente se mudou horários
      if (['entrada1', 'saida1', 'entrada2', 'saida2'].includes(field as string)) {
        const day = newConfig[diaIndex];
        if (!day.is_extra && day.entrada1 && day.saida1) {
          const carga = calculateDayCarga(day);
          newConfig[diaIndex].carga = carga;
        }
      }
      
      return newConfig;
    });
  };

  const updateCicloConfig = (index: number, field: keyof CicloConfig, value: string | number | boolean) => {
    setCiclosConfig(prev => {
      const newConfig = [...prev];
      newConfig[index] = { ...newConfig[index], [field]: value };
      
      // Recalcular carga automaticamente
      if (['entrada1', 'saida1', 'entrada2', 'saida2'].includes(field as string)) {
        if (!newConfig[index].is_folga && newConfig[index].entrada1 && newConfig[index].saida1) {
          const carga = calculateCicloCarga(newConfig[index]);
          newConfig[index].carga = carga;
        }
      }
      
      return newConfig;
    });
  };

  const addCiclo = () => {
    setCiclosConfig(prev => [...prev, createDefaultCicloConfig(prev.length)]);
  };

  const removeCiclo = () => {
    if (ciclosConfig.length > 1) {
      setCiclosConfig(prev => prev.slice(0, -1));
    }
  };

  const calculateDayCarga = (day: ScheduleDayConfig): string => {
    try {
      let totalMinutos = 0;
      
      if (day.entrada1 && day.saida1) {
        const [h1e, m1e] = day.entrada1.split(':').map(Number);
        const [h1s, m1s] = day.saida1.split(':').map(Number);
        totalMinutos += (h1s * 60 + m1s) - (h1e * 60 + m1e);
      }
      
      if (day.entrada2 && day.saida2) {
        const [h2e, m2e] = day.entrada2.split(':').map(Number);
        const [h2s, m2s] = day.saida2.split(':').map(Number);
        totalMinutos += (h2s * 60 + m2s) - (h2e * 60 + m2e);
      }
      
      if (day.entrada3 && day.saida3) {
        const [h3e, m3e] = day.entrada3.split(':').map(Number);
        const [h3s, m3s] = day.saida3.split(':').map(Number);
        totalMinutos += (h3s * 60 + m3s) - (h3e * 60 + m3e);
      }
      
      if (totalMinutos < 0) totalMinutos = 0;
      
      const horas = Math.floor(totalMinutos / 60);
      const minutos = totalMinutos % 60;
      return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
    } catch {
      return '00:00';
    }
  };

  const calculateCicloCarga = (ciclo: CicloConfig): string => {
    try {
      let totalMinutos = 0;
      
      if (ciclo.entrada1 && ciclo.saida1) {
        const [h1e, m1e] = ciclo.entrada1.split(':').map(Number);
        const [h1s, m1s] = ciclo.saida1.split(':').map(Number);
        totalMinutos += (h1s * 60 + m1s) - (h1e * 60 + m1e);
      }
      
      if (ciclo.entrada2 && ciclo.saida2) {
        const [h2e, m2e] = ciclo.entrada2.split(':').map(Number);
        const [h2s, m2s] = ciclo.saida2.split(':').map(Number);
        totalMinutos += (h2s * 60 + m2s) - (h2e * 60 + m2e);
      }
      
      if (totalMinutos < 0) totalMinutos = 0;
      
      const horas = Math.floor(totalMinutos / 60);
      const minutos = totalMinutos % 60;
      return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
    } catch {
      return '00:00';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      let config: any;
      
      if (formData.tipo === 'MENSAL') {
        config = {
          tipos_dia: [],
          escala_padrao: Array(31).fill(''),
          horario_padrao: horarioPadrao,
        };
      } else if (formData.tipo === 'CICLICO') {
        config = {
          dias: ciclosConfig.map((c, i) => ({
            ...c,
            dia: i,
          })),
          data_base: formData.dataBase,
        };
      } else {
        config = {
          dias: diasConfig,
        };
      }
      
      const scheduleData = {
        numero: formData.numero,
        descricao: formData.descricao,
        tipo: formData.tipo,
        desativado: formData.desativado,
        config,
      };

      if (isEditing && id) {
        updateSchedule(id, scheduleData);
        toast({
          title: 'Horário atualizado',
          description: 'O horário foi atualizado com sucesso.',
        });
      } else {
        createSchedule(scheduleData);
        toast({
          title: 'Horário cadastrado',
          description: 'O horário foi cadastrado com sucesso.',
        });
      }
      
      navigate('/cadastros/horarios');
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar o horário.',
        variant: 'destructive',
      });
    }
  };

  const getDayLabel = (dia: number): string => {
    return DIAS_SEMANA.find(d => d.value === dia)?.label || '';
  };

  // Estilo de input padrão para a tabela
  const inputStyle = "h-7 text-xs px-1 text-center border-0 bg-transparent focus:bg-white focus:border focus:border-input";

  return (
    <AppLayout>
      <div className="flex flex-col h-full bg-background">
        {/* Header */}
        <div className="flex items-center justify-between border-b bg-card px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-muted-foreground" />
            <h1 className="text-sm font-semibold text-foreground uppercase tracking-wide">HORÁRIO</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" className="h-8 w-8 border-muted-foreground/30">
              <Settings className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="icon" className="h-8 w-8 border-muted-foreground/30">
              <Monitor className="w-4 h-4" />
            </Button>
            <Button 
              type="button"
              variant="outline" 
              size="icon" 
              className="h-8 w-8 border-muted-foreground/30"
              onClick={() => setHorasExtrasDialogOpen(true)}
              title="Configurações de Horas Extras"
            >
              <Grid3X3 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          {/* Campos principais */}
          <div className="p-4 space-y-3 bg-card">
            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg">
              <Label className="text-right text-xs">
                Número <span className="text-red-500">★</span>
              </Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                className="h-8 max-w-[200px] text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg">
              <Label className="text-right text-xs">
                Descrição <span className="text-red-500">★</span>
              </Label>
              <Input
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="HORARIO - 08:00 as 18:00"
                className="h-8 text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg">
              <Label className="text-right text-xs">
                Tipo de Horário <span className="text-red-500">★</span>
              </Label>
              <Select
                value={formData.tipo}
                onValueChange={(v) => setFormData({ ...formData, tipo: v as ScheduleType })}
              >
                <SelectTrigger className="h-8 max-w-[280px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SEMANAL">Semanal</SelectItem>
                  <SelectItem value="CICLICO">Escala Cíclica</SelectItem>
                  <SelectItem value="MENSAL">Escala Mensal</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Data Base para Cíclico */}
            {formData.tipo === 'CICLICO' && (
              <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg">
                <Label className="text-right text-xs">
                  Data Base <span className="text-red-500">★</span>
                </Label>
                <div className="flex items-center gap-1">
                  <Input
                    value={formData.dataBase}
                    onChange={(e) => setFormData({ ...formData, dataBase: e.target.value })}
                    className="h-8 w-28 text-xs"
                    placeholder="01/11/2025"
                  />
                  <Button type="button" variant="outline" size="icon" className="h-8 w-8">
                    <Calendar className="w-4 h-4" />
                  </Button>
                  {/* Botões + e - para ciclos */}
                  <div className="ml-auto flex gap-1">
                    <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={addCiclo}>
                      <Plus className="w-4 h-4" />
                    </Button>
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="icon" 
                      className="h-8 w-8" 
                      onClick={removeCiclo}
                      disabled={ciclosConfig.length <= 1}
                    >
                      <Minus className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-[100px_1fr] gap-2 items-center max-w-lg">
              <div />
              <div className="flex items-center gap-2">
                <Checkbox
                  id="desativado"
                  checked={formData.desativado}
                  onCheckedChange={(checked) => 
                    setFormData({ ...formData, desativado: checked as boolean })
                  }
                />
                <Label htmlFor="desativado" className="text-xs font-normal cursor-pointer">
                  Horário desativado
                </Label>
              </div>
            </div>
          </div>

          {/* Tabela de configuração */}
          <div className="flex-1 overflow-auto border-t">
            {/* Tabela Semanal */}
            {formData.tipo === 'SEMANAL' && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30 hover:bg-muted/30 border-b">
                      <TableHead className="w-[100px] font-medium text-[11px] py-2 px-2 border-r"></TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 1</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 1</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 2</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 2</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 3</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 3</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[60px] border-r">Tempo +/-</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[70px] border-r">Tol. de Extra</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[70px] border-r">Tol. de Falta</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r bg-muted/50">Almoço Livre</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Compensado</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r">Neutro</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Fechamento</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Grupo Extra</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r">Somar T</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[60px] bg-amber-50 dark:bg-amber-900/30">Carga</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {diasConfig.map((dia, index) => {
                      const isWeekend = dia.dia === 0 || dia.dia === 6;
                      return (
                        <TableRow key={dia.dia} className={cn("border-b hover:bg-muted/20", isWeekend && 'bg-muted/10')}>
                          <TableCell className="font-medium text-xs py-1 px-2 border-r">
                            {getDayLabel(dia.dia)}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            {isWeekend ? (
                              <span className="text-[11px] text-muted-foreground block text-center">Extra</span>
                            ) : (
                              <Input
                                type="time"
                                value={dia.entrada1}
                                onChange={(e) => updateDayConfig(index, 'entrada1', e.target.value)}
                                className={inputStyle}
                              />
                            )}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            {isWeekend ? (
                              <span className="text-[11px] text-muted-foreground block text-center">Extra</span>
                            ) : (
                              <Input
                                type="time"
                                value={dia.saida1}
                                onChange={(e) => updateDayConfig(index, 'saida1', e.target.value)}
                                className={inputStyle}
                              />
                            )}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            {isWeekend ? (
                              <span className="text-[11px] text-muted-foreground block text-center">Extra</span>
                            ) : (
                              <Input
                                type="time"
                                value={dia.entrada2}
                                onChange={(e) => updateDayConfig(index, 'entrada2', e.target.value)}
                                className={inputStyle}
                              />
                            )}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            {isWeekend ? (
                              <span className="text-[11px] text-muted-foreground block text-center">Extra</span>
                            ) : (
                              <Input
                                type="time"
                                value={dia.saida2}
                                onChange={(e) => updateDayConfig(index, 'saida2', e.target.value)}
                                className={inputStyle}
                              />
                            )}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            {isWeekend ? (
                              <span className="text-[11px] text-muted-foreground block text-center">Extra</span>
                            ) : (
                              <Input
                                type="time"
                                value={dia.entrada3}
                                onChange={(e) => updateDayConfig(index, 'entrada3', e.target.value)}
                                className={inputStyle}
                              />
                            )}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            {isWeekend ? (
                              <span className="text-[11px] text-muted-foreground block text-center">Extra</span>
                            ) : (
                              <Input
                                type="time"
                                value={dia.saida3}
                                onChange={(e) => updateDayConfig(index, 'saida3', e.target.value)}
                                className={inputStyle}
                              />
                            )}
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            <Input
                              type="text"
                              value={dia.tempo_mais_menos}
                              onChange={(e) => updateDayConfig(index, 'tempo_mais_menos', e.target.value)}
                              className={cn(inputStyle, "w-12")}
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            <Input
                              type="number"
                              value={dia.tolerancia_extra}
                              onChange={(e) => updateDayConfig(index, 'tolerancia_extra', parseInt(e.target.value) || 0)}
                              className={cn(inputStyle, "w-10")}
                              min={0}
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            <Input
                              type="number"
                              value={dia.tolerancia_falta}
                              onChange={(e) => updateDayConfig(index, 'tolerancia_falta', parseInt(e.target.value) || 0)}
                              className={cn(inputStyle, "w-10")}
                              min={0}
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r text-center bg-muted/30">
                            <Checkbox 
                              checked={dia.almoco_livre} 
                              onCheckedChange={(c) => updateDayConfig(index, 'almoco_livre', c as boolean)}
                              className="data-[state=checked]:bg-cyan-500 data-[state=checked]:border-cyan-500"
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r text-center">
                            <Checkbox 
                              checked={dia.compensado} 
                              onCheckedChange={(c) => updateDayConfig(index, 'compensado', c as boolean)} 
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r text-center">
                            <Checkbox 
                              checked={dia.neutro} 
                              onCheckedChange={(c) => updateDayConfig(index, 'neutro', c as boolean)} 
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            <Input
                              type="text"
                              value={dia.fechamento}
                              onChange={(e) => updateDayConfig(index, 'fechamento', e.target.value)}
                              className={cn(inputStyle, "w-10")}
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r">
                            <Input
                              type="text"
                              value={dia.grupo_extra}
                              onChange={(e) => updateDayConfig(index, 'grupo_extra', e.target.value)}
                              className={cn(inputStyle, "w-12")}
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 border-r text-center">
                            <Checkbox 
                              checked={dia.somar_t} 
                              onCheckedChange={(c) => updateDayConfig(index, 'somar_t', c as boolean)} 
                            />
                          </TableCell>
                          <TableCell className="py-0.5 px-0.5 bg-amber-50 dark:bg-amber-900/30">
                            <span className="text-xs font-medium block text-center">{dia.carga}</span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Tabela Cíclica */}
            {formData.tipo === 'CICLICO' && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30 hover:bg-muted/30 border-b">
                      <TableHead className="w-[70px] font-medium text-[11px] py-2 px-2 border-r"></TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r">Duração</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 1</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 1</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 2</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 2</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 3</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 3</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[60px] border-r">Tempo +/-</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[70px] border-r">Tol. de Extra</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[70px] border-r">Tol. de Falta</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Almoço Livre</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Compensado</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r bg-cyan-50 dark:bg-cyan-900/30">Neutro</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Fechamento</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Grupo Extra</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r">Somar T</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[60px] bg-amber-50 dark:bg-amber-900/30">Carga</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ciclosConfig.map((ciclo, index) => (
                      <TableRow key={ciclo.id} className={cn("border-b hover:bg-muted/20", ciclo.is_folga && 'bg-muted/10')}>
                        <TableCell className="font-medium text-xs py-1 px-2 border-r">
                          {index + 1}° Ciclo
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r text-center">
                          <span className="text-xs text-primary font-medium cursor-pointer hover:underline">
                            {ciclo.duracao}
                          </span>
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          {ciclo.is_folga ? (
                            <span className="text-[11px] text-muted-foreground block text-center">Folga</span>
                          ) : (
                            <Input
                              type="time"
                              value={ciclo.entrada1}
                              onChange={(e) => updateCicloConfig(index, 'entrada1', e.target.value)}
                              className={inputStyle}
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          {ciclo.is_folga ? (
                            <span className="text-[11px] text-muted-foreground block text-center">Folga</span>
                          ) : (
                            <Input
                              type="time"
                              value={ciclo.saida1}
                              onChange={(e) => updateCicloConfig(index, 'saida1', e.target.value)}
                              className={inputStyle}
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          {ciclo.is_folga ? (
                            <span className="text-[11px] text-muted-foreground block text-center">Folga</span>
                          ) : (
                            <Input
                              type="time"
                              value={ciclo.entrada2}
                              onChange={(e) => updateCicloConfig(index, 'entrada2', e.target.value)}
                              className={inputStyle}
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          {ciclo.is_folga ? (
                            <span className="text-[11px] text-muted-foreground block text-center">Folga</span>
                          ) : (
                            <Input
                              type="time"
                              value={ciclo.saida2}
                              onChange={(e) => updateCicloConfig(index, 'saida2', e.target.value)}
                              className={inputStyle}
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          {ciclo.is_folga ? (
                            <span className="text-[11px] text-muted-foreground block text-center">Folga</span>
                          ) : (
                            <Input
                              type="time"
                              value={ciclo.entrada3}
                              onChange={(e) => updateCicloConfig(index, 'entrada3', e.target.value)}
                              className={inputStyle}
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          {ciclo.is_folga ? (
                            <span className="text-[11px] text-muted-foreground block text-center">Folga</span>
                          ) : (
                            <Input
                              type="time"
                              value={ciclo.saida3}
                              onChange={(e) => updateCicloConfig(index, 'saida3', e.target.value)}
                              className={inputStyle}
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          <Input
                            type="text"
                            value={ciclo.tempo_mais_menos}
                            onChange={(e) => updateCicloConfig(index, 'tempo_mais_menos', e.target.value)}
                            className={cn(inputStyle, "w-12")}
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          <Input
                            type="number"
                            value={ciclo.tolerancia_extra}
                            onChange={(e) => updateCicloConfig(index, 'tolerancia_extra', parseInt(e.target.value) || 0)}
                            className={cn(inputStyle, "w-10")}
                            min={0}
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          <Input
                            type="number"
                            value={ciclo.tolerancia_falta}
                            onChange={(e) => updateCicloConfig(index, 'tolerancia_falta', parseInt(e.target.value) || 0)}
                            className={cn(inputStyle, "w-10")}
                            min={0}
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r text-center">
                          <Checkbox 
                            checked={ciclo.almoco_livre} 
                            onCheckedChange={(c) => updateCicloConfig(index, 'almoco_livre', c as boolean)} 
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r text-center">
                          <Checkbox 
                            checked={ciclo.compensado} 
                            onCheckedChange={(c) => updateCicloConfig(index, 'compensado', c as boolean)} 
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r text-center bg-cyan-50/50 dark:bg-cyan-900/20">
                          <Checkbox 
                            checked={ciclo.neutro} 
                            onCheckedChange={(c) => updateCicloConfig(index, 'neutro', c as boolean)}
                            className="data-[state=checked]:bg-cyan-500 data-[state=checked]:border-cyan-500"
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          <Input
                            type="text"
                            value={ciclo.fechamento}
                            onChange={(e) => updateCicloConfig(index, 'fechamento', e.target.value)}
                            className={cn(inputStyle, "w-10")}
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r">
                          <Input
                            type="text"
                            value={ciclo.grupo_extra}
                            onChange={(e) => updateCicloConfig(index, 'grupo_extra', e.target.value)}
                            className={cn(inputStyle, "w-12")}
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 border-r text-center">
                          <Checkbox 
                            checked={ciclo.somar_t} 
                            onCheckedChange={(c) => updateCicloConfig(index, 'somar_t', c as boolean)} 
                          />
                        </TableCell>
                        <TableCell className="py-0.5 px-0.5 bg-amber-50 dark:bg-amber-900/30">
                          <span className="text-xs font-medium block text-center">{ciclo.carga}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Tabela Mensal - Horário Padrão único */}
            {formData.tipo === 'MENSAL' && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30 hover:bg-muted/30 border-b">
                      <TableHead className="w-[100px] font-medium text-[11px] py-2 px-2 border-r"></TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 1</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 1</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 2</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 2</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Entrada 3</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[65px] border-r">Saída 3</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[60px] border-r">Tempo +/-</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[70px] border-r">Tol. de Extra</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[70px] border-r">Tol. de Falta</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Almoço Livre</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Compensado</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r">Neutro</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Fechamento</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[75px] border-r">Grupo Extra</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[55px] border-r">Somar T</TableHead>
                      <TableHead className="font-medium text-[11px] py-2 text-center min-w-[60px] bg-amber-50 dark:bg-amber-900/30">Carga</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow className="border-b hover:bg-muted/20">
                      <TableCell className="font-medium text-xs py-1 px-2 border-r">Horário Padrão</TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="time"
                          value={horarioPadrao.entrada1}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, entrada1: e.target.value }))}
                          className={inputStyle}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="time"
                          value={horarioPadrao.saida1}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, saida1: e.target.value }))}
                          className={inputStyle}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="time"
                          value={horarioPadrao.entrada2}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, entrada2: e.target.value }))}
                          className={inputStyle}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="time"
                          value={horarioPadrao.saida2}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, saida2: e.target.value }))}
                          className={inputStyle}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="time"
                          value={horarioPadrao.entrada3}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, entrada3: e.target.value }))}
                          className={inputStyle}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="time"
                          value={horarioPadrao.saida3}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, saida3: e.target.value }))}
                          className={inputStyle}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="text"
                          value={horarioPadrao.tempo_mais_menos}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, tempo_mais_menos: e.target.value }))}
                          className={cn(inputStyle, "w-12")}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="number"
                          value={horarioPadrao.tolerancia_extra}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, tolerancia_extra: parseInt(e.target.value) || 0 }))}
                          className={cn(inputStyle, "w-10")}
                          min={0}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="number"
                          value={horarioPadrao.tolerancia_falta}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, tolerancia_falta: parseInt(e.target.value) || 0 }))}
                          className={cn(inputStyle, "w-10")}
                          min={0}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r text-center">
                        <Checkbox 
                          checked={horarioPadrao.almoco_livre} 
                          onCheckedChange={(c) => setHorarioPadrao(prev => ({ ...prev, almoco_livre: c as boolean }))} 
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r text-center">
                        <Checkbox 
                          checked={horarioPadrao.compensado} 
                          onCheckedChange={(c) => setHorarioPadrao(prev => ({ ...prev, compensado: c as boolean }))} 
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r text-center">
                        <Checkbox 
                          checked={horarioPadrao.neutro} 
                          onCheckedChange={(c) => setHorarioPadrao(prev => ({ ...prev, neutro: c as boolean }))} 
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="text"
                          value={horarioPadrao.fechamento}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, fechamento: e.target.value }))}
                          className={cn(inputStyle, "w-10")}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r">
                        <Input
                          type="text"
                          value={horarioPadrao.grupo_extra}
                          onChange={(e) => setHorarioPadrao(prev => ({ ...prev, grupo_extra: e.target.value }))}
                          className={cn(inputStyle, "w-12")}
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 border-r text-center">
                        <Checkbox 
                          checked={horarioPadrao.somar_t} 
                          onCheckedChange={(c) => setHorarioPadrao(prev => ({ ...prev, somar_t: c as boolean }))} 
                        />
                      </TableCell>
                      <TableCell className="py-0.5 px-0.5 bg-amber-50 dark:bg-amber-900/30">
                        <span className="text-xs font-medium block text-center">{horarioPadrao.carga}</span>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-red-500">* Preenchimento obrigatório.</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" className="h-8 w-8">
                  <ArrowLeftRight className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="icon" className="h-8 w-8">
                  <PenLine className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="icon" className="h-8 w-8">
                  <ListFilter className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="icon" className="h-8 w-8">
                  <Grid3X3 className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <Button 
                type="submit" 
                className="bg-cyan-500 hover:bg-cyan-600 text-white px-6"
              >
                Salvar
              </Button>
              <Button 
                type="button" 
                variant="outline"
                onClick={() => navigate('/cadastros/horarios')}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </form>
      </div>

      {/* Dialog de Configurações de Horas Extras */}
      <HorasExtrasConfigDialog
        open={horasExtrasDialogOpen}
        onOpenChange={setHorasExtrasDialogOpen}
        config={horasExtrasConfig}
        onSave={setHorasExtrasConfig}
      />
    </AppLayout>
  );
}
