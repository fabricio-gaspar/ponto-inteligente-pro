import React, { useState, useMemo } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Shield, Sparkles, Play, AlertTriangle, CheckCircle, Clock, XCircle, Users, Calendar } from 'lucide-react';
import { getEmployees, getPunches, getSchedules } from '@/services/databaseService';
import { generateTimecard } from '@/services/timecardService';
import { toMins, toHHMM } from '@/services/calculationEngine';
import { format, parseISO, differenceInMinutes } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

interface AuditFinding {
  id: string;
  tipo: 'CRITICO' | 'ALERTA' | 'INFO';
  categoria: string;
  funcionario: string;
  data: string;
  descricao: string;
  detalhes?: string;
}

export default function Auditoria() {
  const [isRunning, setIsRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const { toast } = useToast();

  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  const runAudit = async () => {
    setIsRunning(true);
    setFindings([]);

    // Simular delay de processamento
    await new Promise(resolve => setTimeout(resolve, 1500));

    const employees = getEmployees().filter(e => e.ativo);
    const allFindings: AuditFinding[] = [];
    const allPunches = getPunches();

    employees.forEach(emp => {
      const timecard = generateTimecard(emp.id, selectedYear, selectedMonth);
      if (!timecard) return;

      // Verificar batidas sequenciais muito rápidas (< 1 minuto)
      const empPunches = allPunches
        .filter(p => p.employee_id === emp.id && p.timestamp.startsWith(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

      for (let i = 1; i < empPunches.length; i++) {
        const prev = empPunches[i - 1];
        const curr = empPunches[i];
        const diffMinutes = differenceInMinutes(parseISO(curr.timestamp), parseISO(prev.timestamp));
        
        if (diffMinutes < 1 && prev.timestamp.split('T')[0] === curr.timestamp.split('T')[0]) {
          allFindings.push({
            id: `rapid-${emp.id}-${i}`,
            tipo: 'ALERTA',
            categoria: 'Batidas Rápidas',
            funcionario: emp.nome,
            data: format(parseISO(curr.timestamp), 'dd/MM/yyyy'),
            descricao: 'Batidas registradas em menos de 1 minuto',
            detalhes: `Intervalo de apenas ${diffMinutes} minuto(s) entre marcações`,
          });
        }
      }

      // Verificar excesso de horas extras (> 10h no mês)
      const totalExtras = toMins(timecard.summary.totalExtras);
      if (totalExtras > 600) { // > 10 horas
        allFindings.push({
          id: `overtime-${emp.id}`,
          tipo: totalExtras > 1200 ? 'CRITICO' : 'ALERTA',
          categoria: 'Excesso de Extras',
          funcionario: emp.nome,
          data: `${meses[selectedMonth - 1]}/${selectedYear}`,
          descricao: `${timecard.summary.totalExtras} de horas extras no mês`,
          detalhes: totalExtras > 1200 ? 'Ultrapassou 20 horas extras - verificar se há banco de horas' : 'Acima de 10 horas extras mensais',
        });
      }

      // Verificar dias sem batida esperada
      const diasSemBatida = timecard.rows.filter(r => !r.folga && r.e1 === '--:--');
      if (diasSemBatida.length > 3) {
        allFindings.push({
          id: `missing-${emp.id}`,
          tipo: 'ALERTA',
          categoria: 'Batidas Faltantes',
          funcionario: emp.nome,
          data: `${meses[selectedMonth - 1]}/${selectedYear}`,
          descricao: `${diasSemBatida.length} dias úteis sem nenhuma marcação`,
          detalhes: 'Pode indicar esquecimento ou faltas não justificadas',
        });
      }

      // Verificar jornadas muito longas calculando horas trabalhadas
      timecard.rows.forEach(row => {
        // Calcular horas trabalhadas: normais + extras
        const normaisMins = toMins(row.normais);
        const ex50Mins = toMins(row.ex50);
        const ex70Mins = toMins(row.ex70);
        const ex100Mins = toMins(row.ex100);
        const totalTrabalhado = normaisMins + ex50Mins + ex70Mins + ex100Mins;
        
        if (totalTrabalhado > 720) { // > 12 horas
          allFindings.push({
            id: `long-shift-${emp.id}-${row.dateObj}`,
            tipo: 'CRITICO',
            categoria: 'Jornada Excessiva',
            funcionario: emp.nome,
            data: format(parseISO(row.dateObj), 'dd/MM/yyyy'),
            descricao: `Jornada de ${toHHMM(totalTrabalhado)} (> 12 horas)`,
            detalhes: 'Possível violação da legislação trabalhista',
          });
        }

        // Verificar intervalos muito curtos - se saiu para almoço e voltou muito rápido
        if (row.s1 !== '--:--' && row.e2 !== '--:--' && totalTrabalhado > 360) {
          const s1Mins = toMins(row.s1);
          const e2Mins = toMins(row.e2);
          const intervalo = e2Mins - s1Mins;
          
          if (intervalo > 0 && intervalo < 30) {
            allFindings.push({
              id: `short-break-${emp.id}-${row.dateObj}`,
              tipo: 'ALERTA',
              categoria: 'Intervalo Curto',
              funcionario: emp.nome,
              data: format(parseISO(row.dateObj), 'dd/MM/yyyy'),
              descricao: `Intervalo de apenas ${toHHMM(intervalo)} para jornada > 6h`,
              detalhes: 'Mínimo legal é 1 hora para jornadas superiores a 6 horas',
            });
          }
        }
      });
    });

    setFindings(allFindings);
    setHasRun(true);
    setIsRunning(false);

    toast({
      title: 'Auditoria concluída',
      description: `${allFindings.length} ocorrência(s) encontrada(s) em ${employees.length} funcionário(s).`,
    });
  };

  const criticos = findings.filter(f => f.tipo === 'CRITICO');
  const alertas = findings.filter(f => f.tipo === 'ALERTA');
  const infos = findings.filter(f => f.tipo === 'INFO');

  const getBadgeColor = (tipo: AuditFinding['tipo']) => {
    switch (tipo) {
      case 'CRITICO':
        return 'bg-red-100 text-red-700 border-red-200';
      case 'ALERTA':
        return 'bg-yellow-100 text-yellow-700 border-yellow-200';
      default:
        return 'bg-blue-100 text-blue-700 border-blue-200';
    }
  };

  const getTipoIcon = (tipo: AuditFinding['tipo']) => {
    switch (tipo) {
      case 'CRITICO':
        return <XCircle className="w-4 h-4 text-red-600" />;
      case 'ALERTA':
        return <AlertTriangle className="w-4 h-4 text-yellow-600" />;
      default:
        return <CheckCircle className="w-4 h-4 text-blue-600" />;
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Auditoria IA</h1>
            <p className="text-muted-foreground">
              Análise inteligente de inconsistências e fraudes
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
              <SelectTrigger className="w-[130px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {meses.map((mes, i) => (
                  <SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
              <SelectTrigger className="w-[90px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[2023, 2024, 2025, 2026].map(ano => (
                  <SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={runAudit} disabled={isRunning}>
              {isRunning ? (
                <>
                  <Clock className="w-4 h-4 mr-2 animate-spin" />
                  Analisando...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-2" />
                  Executar Auditoria
                </>
              )}
            </Button>
          </div>
        </div>

        {!hasRun ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-primary" />
                Auditoria Inteligente
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-center py-12 text-muted-foreground">
                <div className="text-center">
                  <Shield className="w-16 h-16 mx-auto mb-4 opacity-20" />
                  <p className="text-lg font-medium">Pronto para Análise</p>
                  <p className="text-sm max-w-md mx-auto mt-2">
                    A auditoria irá verificar: batidas duplicadas, jornadas excessivas,
                    intervalos irregulares, excesso de horas extras e outras inconsistências.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Cards de Resumo */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="border-red-200 bg-red-50/50 dark:bg-red-900/10">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-red-700 dark:text-red-400 flex items-center gap-2">
                    <XCircle className="w-4 h-4" />
                    Críticos
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-red-700 dark:text-red-400">{criticos.length}</p>
                </CardContent>
              </Card>

              <Card className="border-yellow-200 bg-yellow-50/50 dark:bg-yellow-900/10">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-yellow-700 dark:text-yellow-400 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" />
                    Alertas
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-yellow-700 dark:text-yellow-400">{alertas.length}</p>
                </CardContent>
              </Card>

              <Card className="border-blue-200 bg-blue-50/50 dark:bg-blue-900/10">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-blue-700 dark:text-blue-400 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4" />
                    Informativos
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-blue-700 dark:text-blue-400">{infos.length}</p>
                </CardContent>
              </Card>
            </div>

            {/* Lista de Ocorrências */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="w-5 h-5" />
                  Ocorrências Encontradas
                </CardTitle>
                <CardDescription>
                  {findings.length} ocorrência(s) identificada(s) em {meses[selectedMonth - 1]}/{selectedYear}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {findings.length === 0 ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    <div className="text-center">
                      <CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-500" />
                      <p className="font-medium">Nenhuma inconsistência encontrada</p>
                      <p className="text-sm">Todas as marcações estão dentro dos padrões esperados.</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {findings.map((finding) => (
                      <div
                        key={finding.id}
                        className={`p-4 rounded-lg border ${
                          finding.tipo === 'CRITICO'
                            ? 'border-red-200 bg-red-50/30 dark:bg-red-900/10'
                            : finding.tipo === 'ALERTA'
                            ? 'border-yellow-200 bg-yellow-50/30 dark:bg-yellow-900/10'
                            : 'border-blue-200 bg-blue-50/30 dark:bg-blue-900/10'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5">{getTipoIcon(finding.tipo)}</div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-medium">{finding.funcionario}</span>
                              <Badge variant="outline" className="text-xs">
                                {finding.categoria}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {finding.data}
                              </span>
                            </div>
                            <p className="text-sm">{finding.descricao}</p>
                            {finding.detalhes && (
                              <p className="text-xs text-muted-foreground mt-1">
                                {finding.detalhes}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}
