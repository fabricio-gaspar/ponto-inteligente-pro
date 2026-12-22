import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertTriangle, Clock, UserX, CalendarX } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Alerta {
  id: string;
  tipo: 'ATRASO' | 'FALTA' | 'HORA_EXTRA' | 'PENDENCIA';
  funcionario: string;
  descricao: string;
  data: string;
}

interface AlertasCriticosProps {
  alertas: Alerta[];
}

const iconMap = {
  ATRASO: Clock,
  FALTA: UserX,
  HORA_EXTRA: CalendarX,
  PENDENCIA: AlertTriangle,
};

const colorMap = {
  ATRASO: 'text-warning bg-warning/10',
  FALTA: 'text-destructive bg-destructive/10',
  HORA_EXTRA: 'text-primary bg-primary/10',
  PENDENCIA: 'text-warning bg-warning/10',
};

export function AlertasCriticos({ alertas }: AlertasCriticosProps) {
  if (alertas.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" />
            Pendências de jornada
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-muted-foreground">
            <AlertTriangle className="h-12 w-12 mx-auto mb-2 opacity-20" />
            <p className="text-sm">Nenhuma pendência no momento</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-warning" />
          Pendências de jornada
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {alertas.length} {alertas.length === 1 ? 'alerta' : 'alertas'}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 max-h-[280px] overflow-y-auto scrollbar-thin">
        {alertas.map((alerta) => {
          const Icon = iconMap[alerta.tipo];
          const colors = colorMap[alerta.tipo];

          return (
            <div
              key={alerta.id}
              className={cn(
                'flex items-start gap-3 p-3 rounded-lg border border-destructive/20 bg-destructive/5'
              )}
            >
              <div className={cn('p-1.5 rounded', colors.split(' ')[1])}>
                <Icon className={cn('h-4 w-4', colors.split(' ')[0])} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{alerta.funcionario}</p>
                <p className="text-xs text-muted-foreground">{alerta.descricao}</p>
                <p className="text-xs text-muted-foreground/70 mt-1">{alerta.data}</p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export default AlertasCriticos;
