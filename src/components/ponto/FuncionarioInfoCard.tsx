import React from 'react';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { 
  Users, 
  Building2, 
  Clock, 
  Calendar, 
  Briefcase,
  MapPin,
  Phone,
  Mail,
  CalendarDays,
  User,
} from 'lucide-react';
import { Employee, Schedule, isScheduleMonthlyConfig, isScheduleWeekConfig } from '@/types';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface FuncionarioInfoCardProps {
  employee: Employee;
  schedule?: Schedule | null;
  companyName?: string;
  children: React.ReactNode;
  cargaDiaria?: string;
  diasTrabalho?: string;
}

export function FuncionarioInfoCard({
  employee,
  schedule,
  companyName,
  children,
  cargaDiaria,
  diasTrabalho,
}: FuncionarioInfoCardProps) {
  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const getTipoHorario = () => {
    if (!schedule) return 'Não definido';
    switch (schedule.tipo) {
      case 'SEMANAL':
        return 'Semanal';
      case 'CICLICO':
        return 'Cíclico';
      case 'MENSAL':
        return 'Escala Mensal';
      default:
        return schedule.tipo;
    }
  };

  const getHorarioDetalhes = () => {
    if (!schedule) return null;
    
    if (isScheduleWeekConfig(schedule.config) && schedule.config.dias) {
      // Para horário semanal, mostrar os dias de trabalho
      const diasAtivos = schedule.config.dias
        .filter(d => !d.is_extra)
        .map(d => {
          const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
          return dias[d.dia];
        });
      
      // Pegar carga do primeiro dia
      const primeiroDia = schedule.config.dias.find(d => !d.is_extra);
      const carga = primeiroDia?.carga || '08:00';
      
      return {
        diasTrabalho: diasAtivos.join(', '),
        cargaDiaria: carga,
        periodos: primeiroDia ? `${primeiroDia.entrada1} - ${primeiroDia.saida1}${primeiroDia.entrada2 ? ` / ${primeiroDia.entrada2} - ${primeiroDia.saida2}` : ''}` : null,
      };
    }
    
    if (isScheduleMonthlyConfig(schedule.config)) {
      // Para escala mensal, contar tipos de dia
      const tiposDia = schedule.config.tipos_dia?.length || 0;
      return {
        diasTrabalho: `${tiposDia} tipos de dia`,
        cargaDiaria: 'Variável',
        periodos: 'Conforme escala',
      };
    }
    
    return null;
  };

  const horarioDetalhes = getHorarioDetalhes();

  const formatDataAdmissao = () => {
    if (!employee.data_admissao) return null;
    try {
      return format(parseISO(employee.data_admissao), "dd 'de' MMMM 'de' yyyy", { locale: ptBR });
    } catch {
      return employee.data_admissao;
    }
  };

  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>
        {children}
      </HoverCardTrigger>
      <HoverCardContent className="w-80 p-0" align="start" side="bottom">
        {/* Header com Avatar e Nome */}
        <div className="bg-gradient-to-r from-primary/10 to-primary/5 p-4 border-b">
          <div className="flex items-start gap-3">
            <Avatar className="w-12 h-12 border-2 border-primary/20">
              <AvatarImage src={employee.foto_base64} alt={employee.nome} />
              <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                {getInitials(employee.nome)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <h4 className="font-semibold text-sm text-foreground truncate">
                {employee.nome}
              </h4>
              <p className="text-xs text-muted-foreground">
                Matrícula: {employee.matricula}
              </p>
              <div className="flex items-center gap-2 mt-1">
                {employee.ativo ? (
                  <Badge variant="default" className="text-[10px] h-5 px-1.5 bg-primary hover:bg-primary">
                    Ativo
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-[10px] h-5 px-1.5">
                    Inativo
                  </Badge>
                )}
                {employee.facial_enabled && (
                  <Badge variant="outline" className="text-[10px] h-5 px-1.5 border-primary/30 text-primary">
                    Biometria
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Informações Principais */}
        <div className="p-3 space-y-3">
          {/* Empresa e Departamento */}
          <div className="grid grid-cols-2 gap-2">
            {companyName && (
              <div className="flex items-start gap-2">
                <Building2 className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase">Empresa</p>
                  <p className="text-xs font-medium truncate">{companyName}</p>
                </div>
              </div>
            )}
            {employee.departamento && (
              <div className="flex items-start gap-2">
                <Users className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase">Departamento</p>
                  <p className="text-xs font-medium truncate">{employee.departamento}</p>
                </div>
              </div>
            )}
          </div>

          {/* Função */}
          {employee.funcao && (
            <div className="flex items-start gap-2">
              <Briefcase className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">Função</p>
                <p className="text-xs font-medium">{employee.funcao}</p>
              </div>
            </div>
          )}

          <Separator />

          {/* Horário/Escala */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-semibold text-primary">Horário de Trabalho</span>
            </div>
            
            <div className="bg-muted/40 rounded-lg p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-muted-foreground">Tipo:</span>
                <Badge variant="outline" className="text-[10px] h-5 px-1.5">
                  {getTipoHorario()}
                </Badge>
              </div>
              
              {schedule && (
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted-foreground">Escala:</span>
                  <span className="text-xs font-medium">{schedule.descricao}</span>
                </div>
              )}
              
              {horarioDetalhes && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-muted-foreground">Carga:</span>
                    <span className="text-xs font-medium">{horarioDetalhes.cargaDiaria}h/dia</span>
                  </div>
                  
                  {horarioDetalhes.periodos && (
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-muted-foreground">Período:</span>
                      <span className="text-xs font-mono">{horarioDetalhes.periodos}</span>
                    </div>
                  )}
                  
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-muted-foreground">Dias:</span>
                    <span className="text-xs">{horarioDetalhes.diasTrabalho}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Data de Admissão */}
          {employee.data_admissao && (
            <>
              <Separator />
              <div className="flex items-start gap-2">
                <CalendarDays className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase">Admissão</p>
                  <p className="text-xs font-medium">{formatDataAdmissao()}</p>
                </div>
              </div>
            </>
          )}

          {/* CPF */}
          <div className="flex items-start gap-2">
            <User className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
            <div>
              <p className="text-[10px] text-muted-foreground uppercase">CPF</p>
              <p className="text-xs font-mono">{employee.cpf}</p>
            </div>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
