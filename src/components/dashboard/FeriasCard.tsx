import React, { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plane, User } from 'lucide-react';
import { Employee, TimecardEdits, PersistedDayJustificativa } from '@/types';

interface FeriasInfo {
  employeeName: string;
  dateObj: string;
  tipo: 'ativa' | 'proxima' | 'retornando';
  diasRestantes?: number;
}

interface FeriasCardProps {
  employees: Employee[];
  timecardEdits: TimecardEdits[];
}

export const FeriasCard: React.FC<FeriasCardProps> = ({ employees, timecardEdits }) => {
  const feriasList = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in30Days = new Date(today);
    in30Days.setDate(in30Days.getDate() + 30);
    const in7Days = new Date(today);
    in7Days.setDate(in7Days.getDate() + 7);

    const employeeMap = new Map(employees.map(e => [e.id, e.nome]));
    const result: FeriasInfo[] = [];

    for (const edit of timecardEdits) {
      const name = employeeMap.get(edit.employee_id);
      if (!name) continue;

      const justificativas = (edit.justificativas || []) as PersistedDayJustificativa[];

      // Group FERIAS justificativas by contiguous date ranges
      const feriasDates = justificativas
        .filter(j => j.tipo === 'FERIAS')
        .map(j => j.dateObj)
        .sort();

      if (feriasDates.length === 0) continue;

      // Find min/max dates for this employee's vacation in this month
      const startDate = new Date(feriasDates[0] + 'T00:00:00');
      const endDate = new Date(feriasDates[feriasDates.length - 1] + 'T00:00:00');

      // Check if currently on vacation
      if (startDate <= today && endDate >= today) {
        const diffDays = Math.ceil((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        result.push({ employeeName: name, dateObj: feriasDates[0], tipo: 'ativa', diasRestantes: diffDays });
      }
      // Starting soon (within 30 days)
      else if (startDate > today && startDate <= in30Days) {
        const diffDays = Math.ceil((startDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        result.push({ employeeName: name, dateObj: feriasDates[0], tipo: 'proxima', diasRestantes: diffDays });
      }
      // Returning soon (ending within 7 days from today, but still active)
      else if (endDate >= today && endDate <= in7Days && startDate < today) {
        const diffDays = Math.ceil((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        result.push({ employeeName: name, dateObj: feriasDates[0], tipo: 'retornando', diasRestantes: diffDays });
      }
    }

    // Deduplicate by employee name (take first occurrence)
    const seen = new Set<string>();
    return result.filter(f => {
      if (seen.has(f.employeeName)) return false;
      seen.add(f.employeeName);
      return true;
    });
  }, [employees, timecardEdits]);

  const ativas = feriasList.filter(f => f.tipo === 'ativa');
  const proximas = feriasList.filter(f => f.tipo === 'proxima');
  const retornando = feriasList.filter(f => f.tipo === 'retornando');
  const totalCount = ativas.length + proximas.length + retornando.length;

  return (
    <Card className="shadow-sm hover:shadow-md transition-shadow">
      <CardContent className="pt-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plane className="w-5 h-5 text-blue-500" />
            <h3 className="font-semibold">Férias</h3>
          </div>
          {totalCount > 0 && (
            <Badge variant="secondary" className="bg-blue-100 text-blue-700">
              {totalCount}
            </Badge>
          )}
        </div>

        {totalCount === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum registro de férias no período.</p>
        ) : (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {ativas.map((f, i) => (
              <div key={`a-${i}`} className="flex items-center gap-2 text-sm">
                <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="truncate flex-1">{f.employeeName}</span>
                <Badge variant="secondary" className="bg-blue-50 text-blue-600 text-xs shrink-0">
                  Em férias ({f.diasRestantes}d)
                </Badge>
              </div>
            ))}
            {retornando.map((f, i) => (
              <div key={`r-${i}`} className="flex items-center gap-2 text-sm">
                <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="truncate flex-1">{f.employeeName}</span>
                <Badge variant="secondary" className="bg-green-50 text-green-600 text-xs shrink-0">
                  Retorna em {f.diasRestantes}d
                </Badge>
              </div>
            ))}
            {proximas.map((f, i) => (
              <div key={`p-${i}`} className="flex items-center gap-2 text-sm">
                <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="truncate flex-1">{f.employeeName}</span>
                <Badge variant="secondary" className="bg-amber-50 text-amber-600 text-xs shrink-0">
                  Inicia em {f.diasRestantes}d
                </Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
