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
import { Clock, Settings, Monitor, Grid3X3 } from 'lucide-react';
import { getScheduleById, createSchedule, updateSchedule } from '@/services/databaseService';
import { 
  Schedule, 
  ScheduleDayConfig, 
  ScheduleType, 
  TipoDia, 
  ScheduleMonthlyConfig,
  isScheduleWeekConfig,
  isScheduleMonthlyConfig,
} from '@/types';
import { useToast } from '@/hooks/use-toast';
import { TipoDiaEditor, PaletaTiposDia, GridEscalaMensal } from '@/components/horarios';

const DIAS_SEMANA = [
  { value: 1, label: 'Segunda-feira' },
  { value: 2, label: 'Terça-feira' },
  { value: 3, label: 'Quarta-feira' },
  { value: 4, label: 'Quinta-feira' },
  { value: 5, label: 'Sexta-feira' },
  { value: 6, label: 'Sábado' },
  { value: 0, label: 'Domingo' },
];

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

export default function HorarioForm() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    numero: '',
    descricao: '',
    tipo: 'SEMANAL' as ScheduleType,
    desativado: false,
  });

  const [diasConfig, setDiasConfig] = useState<ScheduleDayConfig[]>(createDefaultWeekConfig());
  
  // Estado para configuração mensal
  const [tiposDia, setTiposDia] = useState<TipoDia[]>([]);
  const [escalaPadrao, setEscalaPadrao] = useState<string[]>(Array(31).fill(''));
  const [tipoDiaEditorOpen, setTipoDiaEditorOpen] = useState(false);
  const [editingTipoDia, setEditingTipoDia] = useState<TipoDia | null>(null);

  useEffect(() => {
    if (id) {
      const schedule = getScheduleById(id);
      if (schedule) {
        setFormData({
          numero: schedule.numero || '',
          descricao: schedule.descricao,
          tipo: schedule.tipo,
          desativado: schedule.desativado || false,
        });
        
        if (isScheduleWeekConfig(schedule.config) && schedule.config.dias) {
          setDiasConfig(schedule.config.dias);
        } else if (isScheduleMonthlyConfig(schedule.config)) {
          setTiposDia(schedule.config.tipos_dia || []);
          setEscalaPadrao(schedule.config.escala_padrao || Array(31).fill(''));
        }
      }
    }
  }, [id]);

  const updateDayConfig = (diaIndex: number, field: keyof ScheduleDayConfig, value: string | number | boolean) => {
    setDiasConfig(prev => {
      const newConfig = [...prev];
      newConfig[diaIndex] = { ...newConfig[diaIndex], [field]: value };
      
      // Recalcular carga automaticamente se mudou horários
      if (['entrada1', 'saida1', 'entrada2', 'saida2'].includes(field as string)) {
        const day = newConfig[diaIndex];
        if (!day.is_extra && day.entrada1 && day.saida1 && day.entrada2 && day.saida2) {
          const carga = calculateDayCarga(day);
          newConfig[diaIndex].carga = carga;
        }
      }
      
      return newConfig;
    });
  };

  const calculateDayCarga = (day: ScheduleDayConfig): string => {
    try {
      const [h1e, m1e] = day.entrada1.split(':').map(Number);
      const [h1s, m1s] = day.saida1.split(':').map(Number);
      const [h2e, m2e] = day.entrada2.split(':').map(Number);
      const [h2s, m2s] = day.saida2.split(':').map(Number);
      
      const periodo1 = (h1s * 60 + m1s) - (h1e * 60 + m1e);
      const periodo2 = (h2s * 60 + m2s) - (h2e * 60 + m2e);
      const totalMinutos = periodo1 + periodo2;
      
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
          tipos_dia: tiposDia,
          escala_padrao: escalaPadrao,
        } as ScheduleMonthlyConfig;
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
  
  // Handlers para tipos de dia (mensal)
  const handleAddTipoDia = () => {
    setEditingTipoDia(null);
    setTipoDiaEditorOpen(true);
  };
  
  const handleEditTipoDia = (tipo: TipoDia) => {
    setEditingTipoDia(tipo);
    setTipoDiaEditorOpen(true);
  };
  
  const handleSaveTipoDia = (tipo: Omit<TipoDia, 'id'> & { id?: string }) => {
    if (editingTipoDia) {
      // Editar existente
      setTiposDia(prev => prev.map(t => t.id === tipo.id ? tipo as TipoDia : t));
    } else {
      // Adicionar novo
      setTiposDia(prev => [...prev, tipo as TipoDia]);
    }
  };
  
  const handleDeleteTipoDia = (id: string) => {
    if (window.confirm('Tem certeza que deseja excluir este tipo de dia?')) {
      setTiposDia(prev => prev.filter(t => t.id !== id));
      // Limpar referências na escala
      setEscalaPadrao(prev => prev.map(d => d === id ? '' : d));
    }
  };

  return (
    <AppLayout>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-muted-foreground" />
            <h1 className="text-lg font-semibold text-foreground">HORÁRIO</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Settings className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Monitor className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Grid3X3 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Campos principais */}
          <div className="space-y-4 max-w-xl">
            <div className="grid grid-cols-[120px_1fr] gap-4 items-center">
              <Label className="text-right text-sm">
                Número <span className="text-destructive">*</span>
              </Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                className="h-8 max-w-[200px]"
                required
              />
            </div>

            <div className="grid grid-cols-[120px_1fr] gap-4 items-center">
              <Label className="text-right text-sm">
                Descrição <span className="text-destructive">*</span>
              </Label>
              <Input
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="HORARIO - 08:00 as 18:00"
                className="h-8"
                required
              />
            </div>

            <div className="grid grid-cols-[120px_1fr] gap-4 items-center">
              <Label className="text-right text-sm">
                Tipo de Horário <span className="text-destructive">*</span>
              </Label>
              <Select
                value={formData.tipo}
                onValueChange={(v) => setFormData({ ...formData, tipo: v as ScheduleType })}
              >
                <SelectTrigger className="h-8 max-w-[300px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SEMANAL">Semanal</SelectItem>
                  <SelectItem value="CICLICO">Cíclico</SelectItem>
                  <SelectItem value="MENSAL">Mensal</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-[120px_1fr] gap-4 items-center">
              <div />
              <div className="flex items-center gap-2">
                <Checkbox
                  id="desativado"
                  checked={formData.desativado}
                  onCheckedChange={(checked) => 
                    setFormData({ ...formData, desativado: checked as boolean })
                  }
                />
                <Label htmlFor="desativado" className="text-sm font-normal cursor-pointer">
                  Horário desativado
                </Label>
              </div>
            </div>
          </div>

          {/* Tabela de configuração semanal */}
          {formData.tipo === 'SEMANAL' && (
            <div className="border rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="w-[120px] font-medium text-xs py-2"></TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Entrada 1</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Saída 1</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Entrada 2</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Saída 2</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Entrada 3</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Saída 3</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Tempo +/-</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Tol. de Extra</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px]">Tol. de Falta</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[80px]">Almoço Livre</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[80px]">Compensado</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[60px]">Neutro</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[80px]">Fechamento</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[80px]">Grupo Extra</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[60px]">Somar T</TableHead>
                      <TableHead className="font-medium text-xs py-2 text-center min-w-[70px] bg-accent/50">Carga</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {diasConfig.map((dia, index) => (
                      <TableRow key={dia.dia} className="hover:bg-muted/20">
                        <TableCell className="font-medium text-xs py-1 px-2">
                          {getDayLabel(dia.dia)}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          {dia.is_extra ? (
                            <span className="text-xs text-muted-foreground block text-center">Extra</span>
                          ) : (
                            <Input
                              type="time"
                              value={dia.entrada1}
                              onChange={(e) => updateDayConfig(index, 'entrada1', e.target.value)}
                              className="h-7 text-xs px-1 text-center"
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          {dia.is_extra ? (
                            <span className="text-xs text-muted-foreground block text-center">Extra</span>
                          ) : (
                            <Input
                              type="time"
                              value={dia.saida1}
                              onChange={(e) => updateDayConfig(index, 'saida1', e.target.value)}
                              className="h-7 text-xs px-1 text-center"
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          {dia.is_extra ? (
                            <span className="text-xs text-muted-foreground block text-center">Extra</span>
                          ) : (
                            <Input
                              type="time"
                              value={dia.entrada2}
                              onChange={(e) => updateDayConfig(index, 'entrada2', e.target.value)}
                              className="h-7 text-xs px-1 text-center"
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          {dia.is_extra ? (
                            <span className="text-xs text-muted-foreground block text-center">Extra</span>
                          ) : (
                            <Input
                              type="time"
                              value={dia.saida2}
                              onChange={(e) => updateDayConfig(index, 'saida2', e.target.value)}
                              className="h-7 text-xs px-1 text-center"
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          {dia.is_extra ? (
                            <span className="text-xs text-muted-foreground block text-center">Extra</span>
                          ) : (
                            <Input
                              type="time"
                              value={dia.entrada3}
                              onChange={(e) => updateDayConfig(index, 'entrada3', e.target.value)}
                              className="h-7 text-xs px-1 text-center"
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          {dia.is_extra ? (
                            <span className="text-xs text-muted-foreground block text-center">Extra</span>
                          ) : (
                            <Input
                              type="time"
                              value={dia.saida3}
                              onChange={(e) => updateDayConfig(index, 'saida3', e.target.value)}
                              className="h-7 text-xs px-1 text-center"
                            />
                          )}
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          <Input
                            type="text"
                            value={dia.tempo_mais_menos}
                            onChange={(e) => updateDayConfig(index, 'tempo_mais_menos', e.target.value)}
                            className="h-7 text-xs px-1 text-center w-16"
                            placeholder=""
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          <Input
                            type="number"
                            value={dia.tolerancia_extra}
                            onChange={(e) => updateDayConfig(index, 'tolerancia_extra', parseInt(e.target.value) || 0)}
                            className="h-7 text-xs px-1 text-center w-12"
                            min={0}
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          <Input
                            type="number"
                            value={dia.tolerancia_falta}
                            onChange={(e) => updateDayConfig(index, 'tolerancia_falta', parseInt(e.target.value) || 0)}
                            className="h-7 text-xs px-1 text-center w-12"
                            min={0}
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center">
                          <Checkbox
                            checked={dia.almoco_livre}
                            onCheckedChange={(checked) => updateDayConfig(index, 'almoco_livre', checked as boolean)}
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center">
                          <Checkbox
                            checked={dia.compensado}
                            onCheckedChange={(checked) => updateDayConfig(index, 'compensado', checked as boolean)}
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center">
                          <Checkbox
                            checked={dia.neutro}
                            onCheckedChange={(checked) => updateDayConfig(index, 'neutro', checked as boolean)}
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          <Input
                            type="text"
                            value={dia.fechamento}
                            onChange={(e) => updateDayConfig(index, 'fechamento', e.target.value)}
                            className="h-7 text-xs px-1 text-center w-16"
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1">
                          <Input
                            type="text"
                            value={dia.grupo_extra}
                            onChange={(e) => updateDayConfig(index, 'grupo_extra', e.target.value)}
                            className="h-7 text-xs px-1 text-center w-16"
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 text-center">
                          <Checkbox
                            checked={dia.somar_t}
                            onCheckedChange={(checked) => updateDayConfig(index, 'somar_t', checked as boolean)}
                          />
                        </TableCell>
                        <TableCell className="py-1 px-1 bg-accent/50">
                          <span className="text-xs font-medium block text-center">{dia.carga}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {/* Configuração Mensal */}
          {formData.tipo === 'MENSAL' && (
            <div className="space-y-6">
              <PaletaTiposDia
                tiposDia={tiposDia}
                onAdd={handleAddTipoDia}
                onEdit={handleEditTipoDia}
                onDelete={handleDeleteTipoDia}
              />
              
              <GridEscalaMensal
                tiposDia={tiposDia}
                escalaPadrao={escalaPadrao}
                onChange={setEscalaPadrao}
              />
              
              <TipoDiaEditor
                open={tipoDiaEditorOpen}
                onOpenChange={setTipoDiaEditorOpen}
                tipoDia={editingTipoDia}
                onSave={handleSaveTipoDia}
              />
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between border-t pt-4">
            <p className="text-sm text-destructive">* Preenchimento obrigatório.</p>
            <div className="flex items-center gap-2">
              <Button type="submit" className="bg-primary hover:bg-primary/90">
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
    </AppLayout>
  );
}
