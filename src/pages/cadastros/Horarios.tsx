import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Clock, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { getSchedules, createSchedule } from '@/services/databaseService';
import { Schedule } from '@/types';
import { useToast } from '@/hooks/use-toast';

const DIAS_SEMANA = [
  { value: 0, label: 'Dom' },
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
];

export default function Horarios() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [tipoHorario, setTipoHorario] = useState<'SEMANAL' | 'CICLICO' | 'MENSAL'>('SEMANAL');
  const [formData, setFormData] = useState({
    descricao: '',
    carga_diaria_minutos: 480,
    dias_trabalho: [1, 2, 3, 4, 5],
    entrada1: '08:00',
    saida1: '12:00',
    entrada2: '13:00',
    saida2: '17:00',
    ciclo_trabalho: 5,
    ciclo_folga: 2,
  });
  const { toast } = useToast();

  useEffect(() => {
    loadSchedules();
  }, []);

  const loadSchedules = () => {
    setSchedules(getSchedules());
  };

  const handleDayToggle = (day: number) => {
    setFormData((prev) => ({
      ...prev,
      dias_trabalho: prev.dias_trabalho.includes(day)
        ? prev.dias_trabalho.filter((d) => d !== day)
        : [...prev.dias_trabalho, day].sort(),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const config: Schedule['config'] =
        tipoHorario === 'SEMANAL'
          ? {
              dias_trabalho: formData.dias_trabalho,
              horarios: formData.dias_trabalho.map((dia) => ({
                dia,
                entrada1: formData.entrada1,
                saida1: formData.saida1,
                entrada2: formData.entrada2,
                saida2: formData.saida2,
              })),
            }
          : tipoHorario === 'CICLICO'
          ? {
              ciclo: {
                trabalho: formData.ciclo_trabalho,
                folga: formData.ciclo_folga,
              },
            }
          : {};

      createSchedule({
        descricao: formData.descricao,
        tipo: tipoHorario,
        carga_diaria_minutos: formData.carga_diaria_minutos,
        config,
      });

      toast({
        title: 'Horário cadastrado',
        description: 'O horário foi cadastrado com sucesso.',
      });
      setIsDialogOpen(false);
      loadSchedules();
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível cadastrar o horário.',
        variant: 'destructive',
      });
    }
  };

  const getTipoLabel = (tipo: string) => {
    switch (tipo) {
      case 'SEMANAL':
        return { label: 'Semanal', variant: 'default' as const };
      case 'CICLICO':
        return { label: 'Cíclico', variant: 'secondary' as const };
      case 'MENSAL':
        return { label: 'Mensal', variant: 'outline' as const };
      default:
        return { label: tipo, variant: 'outline' as const };
    }
  };

  const formatMinutesToHours = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours}h${mins > 0 ? ` ${mins}min` : ''}`;
  };

  const filteredSchedules = schedules.filter((s) =>
    s.descricao.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Horários</h1>
            <p className="text-muted-foreground">
              Gerencie os horários e escalas de trabalho
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="w-4 h-4 mr-2" />
                Novo Horário
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle>Cadastrar Horário</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="descricao">Descrição</Label>
                  <Input
                    id="descricao"
                    value={formData.descricao}
                    onChange={(e) =>
                      setFormData({ ...formData, descricao: e.target.value })
                    }
                    placeholder="Ex: Horário Comercial 08:00-17:00"
                    required
                  />
                </div>

                <Tabs
                  value={tipoHorario}
                  onValueChange={(v) => setTipoHorario(v as typeof tipoHorario)}
                >
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="SEMANAL">Semanal</TabsTrigger>
                    <TabsTrigger value="CICLICO">Cíclico</TabsTrigger>
                    <TabsTrigger value="MENSAL">Mensal</TabsTrigger>
                  </TabsList>

                  <TabsContent value="SEMANAL" className="space-y-4 mt-4">
                    <div className="space-y-2">
                      <Label>Dias de Trabalho</Label>
                      <div className="flex gap-2">
                        {DIAS_SEMANA.map((dia) => (
                          <div
                            key={dia.value}
                            className="flex flex-col items-center gap-1"
                          >
                            <Checkbox
                              id={`dia-${dia.value}`}
                              checked={formData.dias_trabalho.includes(dia.value)}
                              onCheckedChange={() => handleDayToggle(dia.value)}
                            />
                            <Label
                              htmlFor={`dia-${dia.value}`}
                              className="text-xs"
                            >
                              {dia.label}
                            </Label>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-3">
                      <div className="space-y-2">
                        <Label>Entrada 1</Label>
                        <Input
                          type="time"
                          value={formData.entrada1}
                          onChange={(e) =>
                            setFormData({ ...formData, entrada1: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Saída 1</Label>
                        <Input
                          type="time"
                          value={formData.saida1}
                          onChange={(e) =>
                            setFormData({ ...formData, saida1: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Entrada 2</Label>
                        <Input
                          type="time"
                          value={formData.entrada2}
                          onChange={(e) =>
                            setFormData({ ...formData, entrada2: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Saída 2</Label>
                        <Input
                          type="time"
                          value={formData.saida2}
                          onChange={(e) =>
                            setFormData({ ...formData, saida2: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="CICLICO" className="space-y-4 mt-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Dias de Trabalho</Label>
                        <Input
                          type="number"
                          value={formData.ciclo_trabalho}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ciclo_trabalho: parseInt(e.target.value) || 0,
                            })
                          }
                          min={1}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Dias de Folga</Label>
                        <Input
                          type="number"
                          value={formData.ciclo_folga}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              ciclo_folga: parseInt(e.target.value) || 0,
                            })
                          }
                          min={1}
                        />
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Escala: {formData.ciclo_trabalho}x{formData.ciclo_folga} (
                      {formData.ciclo_trabalho} dias trabalhados,{' '}
                      {formData.ciclo_folga} dias de folga)
                    </p>
                  </TabsContent>

                  <TabsContent value="MENSAL" className="space-y-4 mt-4">
                    <p className="text-sm text-muted-foreground">
                      A configuração mensal permite definir horários específicos
                      para cada dia do mês. Esta funcionalidade será
                      implementada com um calendário visual.
                    </p>
                  </TabsContent>
                </Tabs>

                <div className="space-y-2">
                  <Label>Carga Horária Diária</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      value={Math.floor(formData.carga_diaria_minutos / 60)}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          carga_diaria_minutos:
                            parseInt(e.target.value) * 60 +
                            (formData.carga_diaria_minutos % 60),
                        })
                      }
                      className="w-20"
                      min={0}
                      max={24}
                    />
                    <span className="text-muted-foreground">horas</span>
                    <Input
                      type="number"
                      value={formData.carga_diaria_minutos % 60}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          carga_diaria_minutos:
                            Math.floor(formData.carga_diaria_minutos / 60) * 60 +
                            (parseInt(e.target.value) || 0),
                        })
                      }
                      className="w-20"
                      min={0}
                      max={59}
                    />
                    <span className="text-muted-foreground">minutos</span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Salvar</Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar horário..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Carga Diária</TableHead>
                  <TableHead>Configuração</TableHead>
                  <TableHead className="w-[100px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSchedules.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center text-muted-foreground py-8"
                    >
                      <Clock className="w-12 h-12 mx-auto mb-2 opacity-20" />
                      Nenhum horário encontrado
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredSchedules.map((schedule) => {
                    const tipoInfo = getTipoLabel(schedule.tipo);
                    return (
                      <TableRow key={schedule.id}>
                        <TableCell className="font-medium">
                          {schedule.descricao}
                        </TableCell>
                        <TableCell>
                          <Badge variant={tipoInfo.variant}>
                            {tipoInfo.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {formatMinutesToHours(schedule.carga_diaria_minutos)}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {schedule.tipo === 'SEMANAL' &&
                            schedule.config.dias_trabalho && (
                              <span>
                                {schedule.config.dias_trabalho
                                  .map(
                                    (d) =>
                                      DIAS_SEMANA.find((x) => x.value === d)
                                        ?.label
                                  )
                                  .join(', ')}
                              </span>
                            )}
                          {schedule.tipo === 'CICLICO' && schedule.config.ciclo && (
                            <span>
                              {schedule.config.ciclo.trabalho}x
                              {schedule.config.ciclo.folga}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="icon">
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon">
                              <Trash2 className="w-4 h-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
