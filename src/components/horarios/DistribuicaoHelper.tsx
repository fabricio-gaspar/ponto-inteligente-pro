import React from 'react';
import { AlertTriangle, CheckCircle, AlertCircle, Lightbulb } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Employee, TipoDia, EscalaMensal } from '@/types';

export interface DistribuicaoAnalise {
  dia: number;
  folgando: string[];
  trabalhando: string[];
  alerta: 'ok' | 'warning' | 'critical';
  mensagem: string;
  percentFolgando: number;
}

interface DistribuicaoHelperProps {
  employees: Employee[];
  escalas: Map<string, EscalaMensal>;
  tiposDia: TipoDia[];
  daysCount: number;
  getEscalaDias: (empId: string) => string[];
}

export function analisarDistribuicao(
  employees: Employee[],
  tiposDia: TipoDia[],
  daysCount: number,
  getEscalaDias: (empId: string) => string[]
): DistribuicaoAnalise[] {
  const analise: DistribuicaoAnalise[] = [];
  const totalFuncionarios = employees.length;

  if (totalFuncionarios === 0) return analise;

  for (let dia = 0; dia < daysCount; dia++) {
    const folgando: string[] = [];
    const trabalhando: string[] = [];

    employees.forEach(emp => {
      const dias = getEscalaDias(emp.id);
      const tipoId = dias[dia] || '';
      const tipo = tiposDia.find(t => t.id === tipoId);

      if (tipo?.is_folga) {
        folgando.push(emp.id);
      } else if (tipoId) {
        trabalhando.push(emp.id);
      }
    });

    const percentFolgando = totalFuncionarios > 0 
      ? (folgando.length / totalFuncionarios) * 100 
      : 0;

    let alerta: 'ok' | 'warning' | 'critical' = 'ok';
    let mensagem = '';

    if (percentFolgando > 50) {
      alerta = 'critical';
      mensagem = `${folgando.length}/${totalFuncionarios} folgando (${percentFolgando.toFixed(0)}%)`;
    } else if (percentFolgando > 30) {
      alerta = 'warning';
      mensagem = `${folgando.length} folgando`;
    }

    analise.push({ dia, folgando, trabalhando, alerta, mensagem, percentFolgando });
  }

  return analise;
}

export default function DistribuicaoHelper({
  employees,
  escalas,
  tiposDia,
  daysCount,
  getEscalaDias,
}: DistribuicaoHelperProps) {
  const analise = analisarDistribuicao(employees, tiposDia, daysCount, getEscalaDias);
  
  const warnings = analise.filter(a => a.alerta === 'warning');
  const criticals = analise.filter(a => a.alerta === 'critical');
  const hasProblems = warnings.length > 0 || criticals.length > 0;

  if (!hasProblems || employees.length === 0) {
    return (
      <div className="bg-primary/10 border border-primary/20 rounded-sm p-3">
        <div className="flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium text-primary">
            Distribuição OK
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          A cobertura de funcionários está equilibrada em todos os dias.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-sm overflow-hidden">
      <div className="px-3 py-2 bg-warning/10 border-b border-border flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-warning-foreground" />
        <span className="text-xs font-semibold uppercase text-warning-foreground">
          Análise de Cobertura
        </span>
      </div>
      
      <div className="p-3 space-y-2 max-h-[200px] overflow-y-auto">
        {criticals.map(item => (
          <div 
            key={item.dia} 
            className="flex items-center gap-2 text-xs p-2 bg-destructive/10 rounded border border-destructive/20"
          >
            <AlertCircle className="w-3.5 h-3.5 text-destructive shrink-0" />
            <span className="font-medium">Dia {item.dia + 1}:</span>
            <span className="text-muted-foreground">{item.mensagem}</span>
          </div>
        ))}
        
        {warnings.map(item => (
          <div 
            key={item.dia} 
            className="flex items-center gap-2 text-xs p-2 bg-warning/10 rounded border border-warning/20"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-warning-foreground shrink-0" />
            <span className="font-medium">Dia {item.dia + 1}:</span>
            <span className="text-muted-foreground">{item.mensagem}</span>
          </div>
        ))}
      </div>
      
      {(criticals.length > 0 || warnings.length > 0) && (
        <div className="p-3 border-t border-border bg-muted/30">
          <div className="flex items-start gap-2">
            <Lightbulb className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground">
              <strong>Sugestão:</strong> Redistribua folgas dos dias {
                [...criticals, ...warnings]
                  .slice(0, 3)
                  .map(c => c.dia + 1)
                  .join(', ')
              } para dias com melhor cobertura.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
