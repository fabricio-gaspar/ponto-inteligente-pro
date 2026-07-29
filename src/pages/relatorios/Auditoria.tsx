import React, { useState } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Shield, ListChecks, Play, AlertTriangle, CheckCircle, Clock, XCircle } from 'lucide-react';
import { getEmployees, getPunches } from '@/services/databaseService';
import { generateTimecard } from '@/services/timecardService';
import { toMins, toHHMM } from '@/services/calculationEngine';
import { format, parseISO, differenceInMinutes } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

interface AuditFinding {
  id: string; tipo: 'CRITICO' | 'ALERTA' | 'INFO'; categoria: string; funcionario: string; data: string; descricao: string; detalhes?: string;
}

export default function Auditoria() {
  const [isRunning, setIsRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const { toast } = useToast();
  const currentYear = new Date().getFullYear();
  const availableYears = Array.from(
    { length: 7 },
    (_, index) => currentYear - 5 + index,
  );

  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const runAudit = async () => {
    setIsRunning(true);
    setFindings([]);

    const [employees, allPunches] = await Promise.all([
      getEmployees().then(e => e.filter(emp => emp.ativo)),
      getPunches(),
    ]);

    const allFindings: AuditFinding[] = [];

    for (const emp of employees) {
      const timecard = await generateTimecard(emp.id, selectedYear, selectedMonth);
      if (!timecard) continue;

      const empPunches = allPunches
        .filter(p => p.employee_id === emp.id && p.timestamp.startsWith(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

      for (let i = 1; i < empPunches.length; i++) {
        const prev = empPunches[i - 1];
        const curr = empPunches[i];
        const diffMinutes = differenceInMinutes(parseISO(curr.timestamp), parseISO(prev.timestamp));

        // Batidas rápidas no mesmo dia
        if (diffMinutes < 1 && prev.timestamp.split('T')[0] === curr.timestamp.split('T')[0]) {
          allFindings.push({ id: `rapid-${emp.id}-${i}`, tipo: 'ALERTA', categoria: 'Batidas Rápidas', funcionario: emp.nome, data: format(parseISO(curr.timestamp), 'dd/MM/yyyy'), descricao: 'Batidas registradas em menos de 1 minuto', detalhes: `Intervalo de apenas ${diffMinutes} minuto(s) entre marcações` });
        }

        // Regra padrão de interjornada: 11 horas (660 minutos).
        const prevDay = prev.timestamp.split('T')[0];
        const currDay = curr.timestamp.split('T')[0];
        if (prevDay !== currDay && prev.type === 'SAIDA' && curr.type === 'ENTRADA') {
          if (diffMinutes < 660) {
            const horasReais = Math.floor(diffMinutes / 60);
            const minutosReais = diffMinutes % 60;
            allFindings.push({
              id: `interjornada-${emp.id}-${i}`,
              tipo: 'CRITICO',
              categoria: 'Interjornada',
              funcionario: emp.nome,
              data: format(parseISO(currDay), 'dd/MM/yyyy'),
              descricao: `Descanso interjornada de apenas ${horasReais}h${minutosReais > 0 ? `${minutosReais}min` : ''} (regra configurada: 11 horas)`,
              detalhes: `Saída: ${format(parseISO(prev.timestamp), 'dd/MM HH:mm')} → Entrada: ${format(parseISO(curr.timestamp), 'dd/MM HH:mm')}. Validar conforme a regra e a convenção aplicáveis.`,
            });
          }
        }
      }

      const totalExtras = toMins(timecard.summary.totalExtras);
      if (totalExtras > 600) {
        allFindings.push({ id: `overtime-${emp.id}`, tipo: totalExtras > 1200 ? 'CRITICO' : 'ALERTA', categoria: 'Excesso de Extras', funcionario: emp.nome, data: `${meses[selectedMonth - 1]}/${selectedYear}`, descricao: `${timecard.summary.totalExtras} de horas extras no mês`, detalhes: totalExtras > 1200 ? 'Ultrapassou 20 horas extras' : 'Acima de 10 horas extras mensais' });
      }

      const today = format(new Date(), 'yyyy-MM-dd');
      const diasSemBatida = timecard.rows.filter((row) =>
        !row.folga
        && row.dateObj <= today
        && !row.e1
        && toMins(row.faltas) > 0);
      if (diasSemBatida.length > 3) {
        allFindings.push({ id: `missing-${emp.id}`, tipo: 'ALERTA', categoria: 'Batidas Faltantes', funcionario: emp.nome, data: `${meses[selectedMonth - 1]}/${selectedYear}`, descricao: `${diasSemBatida.length} dias úteis sem nenhuma marcação` });
      }

      timecard.rows.forEach(row => {
        const totalTrabalhado = toMins(row.normais) + toMins(row.ex50) + toMins(row.ex70) + toMins(row.ex100);
        if (totalTrabalhado > 720) {
          allFindings.push({ id: `long-shift-${emp.id}-${row.dateObj}`, tipo: 'CRITICO', categoria: 'Jornada Excessiva', funcionario: emp.nome, data: format(parseISO(row.dateObj), 'dd/MM/yyyy'), descricao: `Jornada de ${toHHMM(totalTrabalhado)} (> 12 horas)` });
        }
        if (row.s1 !== '--:--' && row.e2 !== '--:--' && totalTrabalhado > 360) {
          const intervalo = toMins(row.e2) - toMins(row.s1);
          if (intervalo > 0 && intervalo < 30) {
            allFindings.push({ id: `short-break-${emp.id}-${row.dateObj}`, tipo: 'ALERTA', categoria: 'Intervalo Curto', funcionario: emp.nome, data: format(parseISO(row.dateObj), 'dd/MM/yyyy'), descricao: `Intervalo de apenas ${toHHMM(intervalo)} para jornada > 6h` });
          }
        }
      });
    }

    setFindings(allFindings);
    setHasRun(true);
    setIsRunning(false);
    toast({ title: 'Auditoria concluída', description: `${allFindings.length} ocorrência(s) encontrada(s) em ${employees.length} funcionário(s).` });
  };

  const criticos = findings.filter(f => f.tipo === 'CRITICO');
  const alertas = findings.filter(f => f.tipo === 'ALERTA');
  const infos = findings.filter(f => f.tipo === 'INFO');

  const getTipoIcon = (tipo: AuditFinding['tipo']) => {
    switch (tipo) { case 'CRITICO': return <XCircle className="w-4 h-4 text-red-600" />; case 'ALERTA': return <AlertTriangle className="w-4 h-4 text-yellow-600" />; default: return <CheckCircle className="w-4 h-4 text-blue-600" />; }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-2xl font-bold text-foreground">Auditoria de Jornada</h1><p className="text-muted-foreground">Verificação determinística de inconsistências para tratamento pelo RH</p></div>
          <div className="flex items-center gap-3">
            <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}><SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger><SelectContent>{meses.map((mes, i) => (<SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>))}</SelectContent></Select>
            <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}><SelectTrigger className="w-[90px]"><SelectValue /></SelectTrigger><SelectContent>{availableYears.map(ano => (<SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>))}</SelectContent></Select>
            <Button onClick={runAudit} disabled={isRunning}>{isRunning ? (<><Clock className="w-4 h-4 mr-2 animate-spin" />Analisando...</>) : (<><Play className="w-4 h-4 mr-2" />Executar Auditoria</>)}</Button>
          </div>
        </div>

        {!hasRun ? (
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><ListChecks className="w-5 h-5 text-primary" />Motor de Regras de Jornada</CardTitle></CardHeader>
            <CardContent><div className="flex items-center justify-center py-12 text-muted-foreground"><div className="text-center"><Shield className="w-16 h-16 mx-auto mb-4 opacity-20" /><p className="text-lg font-medium">Pronto para Análise</p><p className="text-sm max-w-md mx-auto mt-2">A auditoria irá verificar: batidas duplicadas, jornadas excessivas, intervalos irregulares, excesso de horas extras e outras inconsistências.</p></div></div></CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="border-red-200 bg-red-50/50 dark:bg-red-900/10"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-red-700 dark:text-red-400 flex items-center gap-2"><XCircle className="w-4 h-4" />Críticos</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-red-700 dark:text-red-400">{criticos.length}</p></CardContent></Card>
              <Card className="border-yellow-200 bg-yellow-50/50 dark:bg-yellow-900/10"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-yellow-700 dark:text-yellow-400 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />Alertas</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-yellow-700 dark:text-yellow-400">{alertas.length}</p></CardContent></Card>
              <Card className="border-blue-200 bg-blue-50/50 dark:bg-blue-900/10"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-blue-700 dark:text-blue-400 flex items-center gap-2"><CheckCircle className="w-4 h-4" />Informativos</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-blue-700 dark:text-blue-400">{infos.length}</p></CardContent></Card>
            </div>

            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Shield className="w-5 h-5" />Ocorrências Encontradas</CardTitle><CardDescription>{findings.length} ocorrência(s) identificada(s) em {meses[selectedMonth - 1]}/{selectedYear}</CardDescription></CardHeader>
              <CardContent>
                {findings.length === 0 ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground"><div className="text-center"><CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-500" /><p className="font-medium">Nenhuma inconsistência encontrada</p></div></div>
                ) : (
                  <div className="space-y-3">
                    {findings.map((finding) => (
                      <div key={finding.id} className={`p-4 rounded-lg border ${finding.tipo === 'CRITICO' ? 'border-red-200 bg-red-50/30 dark:bg-red-900/10' : finding.tipo === 'ALERTA' ? 'border-yellow-200 bg-yellow-50/30 dark:bg-yellow-900/10' : 'border-blue-200 bg-blue-50/30 dark:bg-blue-900/10'}`}>
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5">{getTipoIcon(finding.tipo)}</div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1"><span className="font-medium">{finding.funcionario}</span><Badge variant="outline" className="text-xs">{finding.categoria}</Badge><span className="text-xs text-muted-foreground">{finding.data}</span></div>
                            <p className="text-sm">{finding.descricao}</p>
                            {finding.detalhes && (<p className="text-xs text-muted-foreground mt-1">{finding.detalhes}</p>)}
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
