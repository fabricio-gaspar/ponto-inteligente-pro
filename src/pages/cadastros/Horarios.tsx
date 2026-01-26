import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { Badge } from '@/components/ui/badge';
import { Clock, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { getSchedules, deleteSchedule } from '@/services/databaseService';
import { Schedule, isScheduleWeekConfig, isScheduleMonthlyConfig } from '@/types';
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
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    loadSchedules();
  }, []);

  const loadSchedules = () => {
    setSchedules(getSchedules());
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Tem certeza que deseja excluir este horário?')) {
      const success = deleteSchedule(id);
      if (success) {
        toast({
          title: 'Horário excluído',
          description: 'O horário foi excluído com sucesso.',
        });
        loadSchedules();
      } else {
        toast({
          title: 'Erro',
          description: 'Não foi possível excluir o horário.',
          variant: 'destructive',
        });
      }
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

  const getCargaTotal = (schedule: Schedule): string => {
    if (isScheduleMonthlyConfig(schedule.config)) {
      // Para horário mensal, mostrar quantidade de tipos de dia
      return `${schedule.config.tipos_dia?.length || 0} turnos`;
    }
    if (!isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return '-';
    const diasTrabalho = schedule.config.dias.filter(d => !d.is_extra);
    if (diasTrabalho.length === 0) return '-';
    return diasTrabalho[0]?.carga || '-';
  };

  const getDiasTrabalhoLabel = (schedule: Schedule): string => {
    if (isScheduleMonthlyConfig(schedule.config)) {
      return 'Escala 31 dias';
    }
    if (!isScheduleWeekConfig(schedule.config) || !schedule.config.dias) return '-';
    const diasTrabalho = schedule.config.dias.filter(d => !d.is_extra);
    return diasTrabalho.map(d => 
      DIAS_SEMANA.find(ds => ds.value === d.dia)?.label
    ).filter(Boolean).join(', ');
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
          <Button onClick={() => navigate('/cadastros/horarios/novo')}>
            <Plus className="w-4 h-4 mr-2" />
            Novo Horário
          </Button>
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
                  <TableHead>Número</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Carga Diária</TableHead>
                  <TableHead>Dias de Trabalho</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[100px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSchedules.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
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
                          {schedule.numero || '-'}
                        </TableCell>
                        <TableCell>{schedule.descricao}</TableCell>
                        <TableCell>
                          <Badge variant={tipoInfo.variant}>
                            {tipoInfo.label}
                          </Badge>
                        </TableCell>
                        <TableCell>{getCargaTotal(schedule)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {getDiasTrabalhoLabel(schedule)}
                        </TableCell>
                        <TableCell>
                          {schedule.desativado ? (
                            <Badge variant="secondary">Desativado</Badge>
                          ) : (
                            <Badge variant="default">Ativo</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => navigate(`/cadastros/horarios/${schedule.id}`)}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(schedule.id)}
                            >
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
