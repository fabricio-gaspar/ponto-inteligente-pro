import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ShieldCheck, FileText } from 'lucide-react';
import { Punch } from '@/types';

interface AuditoriaIACardProps {
  employeeName?: string;
  punches: Pick<Punch, 'timestamp'>[];
  anomalies?: string[];
}

export function AuditoriaIACard({
  employeeName = 'Todos os Funcionários',
  punches,
  anomalies = [],
}: AuditoriaIACardProps) {
  const [parecer, setParecer] = useState<string | null>(null);

  const handleGerarParecer = () => {
    const orderedPunches = [...punches].sort(
      (left, right) =>
        new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime(),
    );
    const firstPunch = orderedPunches[0]?.timestamp;
    const lastPunch = orderedPunches[orderedPunches.length - 1]?.timestamp;
    const anomalySummary = anomalies.length
      ? `${anomalies.length} ocorrência(s) requerem análise: ${anomalies.join('; ')}.`
      : 'Nenhuma ocorrência informada para o período.';

    setParecer(
      `${employeeName}: ${orderedPunches.length} marcação(ões) analisadas. ` +
        `${firstPunch ? `Primeira marcação em ${new Date(firstPunch).toLocaleString('pt-BR')}` : 'Sem marcações'} ` +
        `${lastPunch ? `e última em ${new Date(lastPunch).toLocaleString('pt-BR')}. ` : '. '}` +
        `${anomalySummary} Este parecer é determinístico e deve ser validado pelo RH antes do fechamento.`,
    );
  };

  return (
    <Card className="audit-summary-card">
      <CardHeader className="pb-3">
        <div className="audit-summary-card__heading">
          <div className="audit-summary-card__title">
            <span><ShieldCheck aria-hidden="true" size={20} /></span>
            <div>
              <CardTitle className="text-lg">Parecer de auditoria</CardTitle>
              <p>Consolidação operacional das marcações</p>
            </div>
          </div>
          <Button onClick={handleGerarParecer} size="sm">
            <FileText aria-hidden="true" /> Gerar parecer
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {parecer ? (
          <div className="space-y-2" role="status">
            <p className="text-sm text-foreground leading-relaxed">{parecer}</p>
            <p className="text-xs text-muted-foreground">
              Análise determinística · {new Date().toLocaleString('pt-BR')}
            </p>
          </div>
        ) : (
          <p className="audit-summary-card__description">
            Gere o resumo do período para revisão do RH. A análise usa os registros disponíveis neste painel.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default AuditoriaIACard;
