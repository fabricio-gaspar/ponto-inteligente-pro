import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Badge } from '@/components/ui/badge';
import { ChevronLeft, ChevronRight, Calendar, Printer, Download, Copy } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  getEmployees,
  getSchedules,
  getScheduleById,
  getEscalaMensal,
  createEscalaMensal,
  updateEscalaMensal,
} from '@/services/databaseService';
import { Employee, Schedule, EscalaMensal as EscalaMensalType, TipoDia, isScheduleMonthlyConfig } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

export default function EscalaMensal() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [escalas, setEscalas] = useState<Map<string, EscalaMensalType>>(new Map());
  const { toast } = useToast();

  const ano = currentDate.getFullYear();
  const mes = currentDate.getMonth() + 1;

  useEffect(() => {
    loadData();
  }, [ano, mes]);

  const loadData = () => {
    const allEmployees = getEmployees();
    const allSchedules = getSchedules();
    
    // Filtrar apenas funcionários com horários mensais
    const monthlyScheduleIds = allSchedules
      .filter(s => s.tipo === 'MENSAL')
      .map(s => s.id);
    
    const employeesWithMonthly = allEmployees.filter(
      e => monthlyScheduleIds.includes(e.horario_id) && e.ativo
    );
    
    setEmployees(employeesWithMonthly);
    setSchedules(allSchedules.filter(s => s.tipo === 'MENSAL'));
    
    // Carregar escalas mensais
    const escalaMap = new Map<string, EscalaMensalType>();
    employeesWithMonthly.forEach(emp => {
      const escala = getEscalaMensal(emp.id, ano, mes);
      if (escala) {
        escalaMap.set(emp.id, escala);
      }
    });
    setEscalas(escalaMap);
  };

  const goToPreviousMonth = () => {
    setCurrentDate(prev => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() - 1);
      return newDate;
    });
  };

  const goToNextMonth = () => {
    setCurrentDate(prev => {
      const newDate = new Date(prev);
      newDate.setMonth(newDate.getMonth() + 1);
      return newDate;
    });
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

  const getEscalaDias = (empId: string, schedule: Schedule): string[] => {
    const escala = escalas.get(empId);
    if (escala) {
      return escala.dias;
    }
    return getEscalaPadrao(schedule);
  };

  const handleDayChange = (empId: string, dayIndex: number, tipoId: string) => {
    const schedule = getScheduleForEmployee(employees.find(e => e.id === empId)!);
    if (!schedule) return;
    
    let escala = escalas.get(empId);
    
    if (!escala) {
      // Criar nova escala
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
      toast({
        title: 'Escala atualizada',
        description: `Dia ${dayIndex + 1} alterado.`,
      });
    }
  };

  const copyFromEmployee = (sourceEmpId: string, targetEmpId: string) => {
    const sourceDias = escalas.get(sourceEmpId)?.dias;
    if (!sourceDias) {
      toast({
        title: 'Erro',
        description: 'Funcionário de origem não tem escala configurada.',
        variant: 'destructive',
      });
      return;
    }

    const targetEmp = employees.find(e => e.id === targetEmpId);
    if (!targetEmp) return;

    const schedule = getScheduleForEmployee(targetEmp);
    if (!schedule) return;

    let escala = escalas.get(targetEmpId);
    
    if (!escala) {
      escala = createEscalaMensal({
        employee_id: targetEmpId,
        horario_id: schedule.id,
        ano,
        mes,
        dias: [...sourceDias],
      });
    } else {
      escala = updateEscalaMensal(escala.id, { dias: [...sourceDias] })!;
    }
    
    setEscalas(prev => new Map(prev.set(targetEmpId, escala!)));
    toast({
      title: 'Escala copiada',
      description: 'A escala foi copiada com sucesso.',
    });
  };

  const isLightColor = (hex: string): boolean => {
    const c = hex.replace('#', '');
    const r = parseInt(c.substring(0, 2), 16);
    const g = parseInt(c.substring(2, 4), 16);
    const b = parseInt(c.substring(4, 6), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness > 128;
  };

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Escala Mensal</h1>
            <p className="text-muted-foreground">
              Gerencie as escalas mensais dos funcionários
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm">
              <Printer className="w-4 h-4 mr-2" />
              Imprimir
            </Button>
            <Button variant="outline" size="sm">
              <Download className="w-4 h-4 mr-2" />
              Exportar
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" onClick={goToPreviousMonth}>
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <div className="flex items-center gap-2 px-3 py-1.5 bg-muted rounded-md min-w-[180px] justify-center">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium capitalize">
                    {format(currentDate, 'MMMM yyyy', { locale: ptBR })}
                  </span>
                </div>
                <Button variant="outline" size="icon" onClick={goToNextMonth}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {employees.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <Calendar className="w-12 h-12 mx-auto mb-4 opacity-20" />
              <p>Nenhum funcionário com horário mensal encontrado.</p>
              <p className="text-sm mt-1">Atribua horários mensais aos funcionários primeiro.</p>
            </CardContent>
          </Card>
        ) : (
          employees.map(emp => {
            const schedule = getScheduleForEmployee(emp);
            if (!schedule) return null;
            
            const tiposDia = getTiposDia(schedule);
            const dias = getEscalaDias(emp.id, schedule);
            
            return (
              <Card key={emp.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <span>{emp.nome}</span>
                      <Badge variant="outline">{emp.matricula}</Badge>
                      <Badge variant="secondary">{schedule.descricao}</Badge>
                    </CardTitle>
                    
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="sm">
                          <Copy className="w-4 h-4 mr-2" />
                          Copiar de...
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-64" align="end">
                        <div className="space-y-2">
                          <p className="text-sm font-medium">Copiar escala de:</p>
                          {employees.filter(e => e.id !== emp.id).map(sourceEmp => (
                            <Button
                              key={sourceEmp.id}
                              variant="ghost"
                              size="sm"
                              className="w-full justify-start"
                              onClick={() => copyFromEmployee(sourceEmp.id, emp.id)}
                            >
                              {sourceEmp.nome}
                            </Button>
                          ))}
                        </div>
                      </PopoverContent>
                    </Popover>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <div className="flex min-w-max">
                      {/* Sticky column for employee info */}
                      <div className="sticky left-0 z-10 bg-card pr-3 flex items-center min-w-[120px] border-r border-border">
                        <span className="text-xs font-medium text-muted-foreground truncate">
                          {schedule.descricao}
                        </span>
                      </div>
                      
                      {/* Days grid */}
                      <div className="flex gap-1 pl-3">
                        {Array.from({ length: 31 }, (_, i) => {
                          const tipoId = dias[i] || '';
                          const tipo = tiposDia.find(t => t.id === tipoId);
                          
                          return (
                            <Popover key={i}>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  className={cn(
                                    "flex flex-col items-center justify-center w-10 h-12 rounded border transition-all cursor-pointer hover:scale-105",
                                    !tipo && "border-dashed border-muted-foreground/30 bg-muted/20"
                                  )}
                                  style={tipo ? {
                                    backgroundColor: tipo.cor,
                                    borderColor: tipo.cor,
                                  } : undefined}
                                >
                                  <span 
                                    className={cn(
                                      "text-[9px] font-medium",
                                      tipo ? (isLightColor(tipo.cor) ? 'text-gray-700' : 'text-white') : 'text-muted-foreground'
                                    )}
                                  >
                                    {i + 1}
                                  </span>
                                  {tipo ? (
                                    <span 
                                      className={cn(
                                        "text-xs font-bold",
                                        isLightColor(tipo.cor) ? 'text-gray-900' : 'text-white'
                                      )}
                                    >
                                      {tipo.sigla}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">-</span>
                                  )}
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-2" align="center">
                                <div className="flex flex-wrap gap-1 max-w-[180px]">
                                  {tiposDia.map(t => (
                                    <button
                                      key={t.id}
                                      type="button"
                                      className="flex items-center gap-1 px-2 py-1 rounded hover:bg-muted transition-colors"
                                      onClick={() => handleDayChange(emp.id, i, t.id)}
                                    >
                                      <span
                                        className="inline-block w-4 h-4 rounded-sm"
                                        style={{ backgroundColor: t.cor }}
                                      />
                                      <span className="text-xs font-medium">{t.sigla}</span>
                                    </button>
                                  ))}
                                </div>
                              </PopoverContent>
                            </Popover>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  
                  {/* Legenda */}
                  <div className="flex flex-wrap gap-3 mt-3 pt-3 border-t">
                    {tiposDia.map(t => (
                      <div key={t.id} className="flex items-center gap-1.5">
                        <span
                          className="inline-block w-3 h-3 rounded-sm"
                          style={{ backgroundColor: t.cor }}
                        />
                        <span className="text-xs">
                          <strong>{t.sigla}</strong> = {t.nome}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </AppLayout>
  );
}
