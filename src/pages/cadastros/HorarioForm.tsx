import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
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
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { 
  Clock, 
  Settings, 
  Monitor, 
  Grid3X3, 
  Plus, 
  Minus,
  Calendar,
  Loader2,
} from 'lucide-react';
import { getScheduleById, createSchedule, updateSchedule } from '@/services/databaseService';
import { 
  Schedule, 
  ScheduleDayConfig, 
  ScheduleType, 
  isScheduleWeekConfig,
  isScheduleMonthlyConfig,
  HorasExtrasConfig,
  defaultHorasExtrasConfig,
} from '@/types';
import { HorasExtrasConfigDialog } from '@/components/horarios';
import { useToast } from '@/hooks/use-toast';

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

  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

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
    const loadSchedule = async () => {
      if (isEditing && id) {
        setIsInitializing(true);
        try {
          const schedule = await getScheduleById(id);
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
            }
            
            if (schedule.horas_extras_config) {
              setHorasExtrasConfig(schedule.horas_extras_config);
            }
          }
        } catch (error) {
          toast({
            title: 'Erro',
            description: 'Erro ao carregar horário.',
            variant: 'destructive',
          });
        } finally {
          setIsInitializing(false);
        }
      } else {
        setIsInitializing(false);
      }
    };

    loadSchedule();
  }, [id, isEditing, toast]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    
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
        horas_extras_config: horasExtrasConfig,
      };

      if (isEditing && id) {
        await updateSchedule(id, scheduleData);
        toast({
          title: 'Horário atualizado',
          description: 'O horário foi atualizado com sucesso.',
        });
      } else {
        await createSchedule(scheduleData);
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
    } finally {
      setIsLoading(false);
    }
  };

  const getDayLabel = (dia: number): string => {
    return DIAS_SEMANA.find(d => d.value === dia)?.label || '';
  };

  // Estilo de input padrão para a tabela
  const inputStyle = "h-7 text-xs px-1 text-center border-0 bg-transparent focus:bg-white focus:border focus:border-input";

  if (isInitializing) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-full">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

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
                    <TableRow className="bg-muted/20 text-xs hover:bg-muted/20 border-b">
                      <TableHead className="py-1 px-2 w-[100px] font-medium text-xs">Dia</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Ent. 1</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Saí. 1</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Ent. 2</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Saí. 2</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Ent. 3</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Saí. 3</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs" title="Tempo +ou-">Comp.</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[40px] font-medium text-xs" title="Tolerância Extra">Tol.E</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[40px] font-medium text-xs" title="Tolerância Falta">Tol.F</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[30px] font-medium text-xs" title="Almoço Livre">A.L</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[30px] font-medium text-xs" title="Compensado">Com</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[30px] font-medium text-xs" title="Neutro">Neu</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[40px] font-medium text-xs" title="Fechamento">Fech</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[60px] font-medium text-xs">Carga</TableHead>
                      <TableHead className="py-1 px-1 text-center w-[30px] font-medium text-xs" title="Dia Extra">Ext</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {diasConfig.map((day, index) => (
                      <TableRow key={day.dia} className="border-b hover:bg-muted/10">
                        <TableCell className="py-1 px-2 font-medium text-xs whitespace-nowrap bg-muted/5">
                          {getDayLabel(day.dia)}
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.entrada1}
                            onChange={(e) => updateDayConfig(index, 'entrada1', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.saida1}
                            onChange={(e) => updateDayConfig(index, 'saida1', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.entrada2}
                            onChange={(e) => updateDayConfig(index, 'entrada2', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.saida2}
                            onChange={(e) => updateDayConfig(index, 'saida2', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.entrada3}
                            onChange={(e) => updateDayConfig(index, 'entrada3', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.saida3}
                            onChange={(e) => updateDayConfig(index, 'saida3', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.tempo_mais_menos}
                            onChange={(e) => updateDayConfig(index, 'tempo_mais_menos', e.target.value)}
                            maxLength={5}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.tolerancia_extra}
                            onChange={(e) => updateDayConfig(index, 'tolerancia_extra', parseInt(e.target.value) || 0)}
                            type="number"
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.tolerancia_falta}
                            onChange={(e) => updateDayConfig(index, 'tolerancia_falta', parseInt(e.target.value) || 0)}
                            type="number"
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center border-l border-muted">
                          <Checkbox 
                            checked={day.almoco_livre}
                            onCheckedChange={(checked) => updateDayConfig(index, 'almoco_livre', checked as boolean)}
                            className="h-3.5 w-3.5"
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center border-l border-muted">
                          <Checkbox 
                            checked={day.compensado}
                            onCheckedChange={(checked) => updateDayConfig(index, 'compensado', checked as boolean)}
                            className="h-3.5 w-3.5"
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center border-l border-muted">
                          <Checkbox 
                            checked={day.neutro}
                            onCheckedChange={(checked) => updateDayConfig(index, 'neutro', checked as boolean)}
                            className="h-3.5 w-3.5"
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={inputStyle}
                            value={day.fechamento}
                            onChange={(e) => updateDayConfig(index, 'fechamento', e.target.value)}
                          />
                        </TableCell>
                        <TableCell className="p-0 border-l border-muted">
                          <input 
                            className={`${inputStyle} bg-muted/10 font-medium text-slate-700`}
                            value={day.carga}
                            readOnly
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center border-l border-muted">
                          <Checkbox 
                            checked={day.is_extra}
                            onCheckedChange={(checked) => updateDayConfig(index, 'is_extra', checked as boolean)}
                            className="h-3.5 w-3.5"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t bg-card flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/cadastros/horarios')}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Salvando...
                </>
              ) : (
                'Salvar'
              )}
            </Button>
          </div>
        </form>

        <HorasExtrasConfigDialog 
          open={horasExtrasDialogOpen} 
          onOpenChange={setHorasExtrasDialogOpen}
          config={horasExtrasConfig}
          onConfigChange={setHorasExtrasConfig}
        />
      </div>
    </AppLayout>
  );
}