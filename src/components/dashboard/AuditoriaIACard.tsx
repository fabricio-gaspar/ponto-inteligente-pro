import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ShieldCheck, FileText } from 'lucide-react';
import { Punch } from '@/types';

interface AuditoriaIACardProps {
  employeeName?: string;
  punches: Punch[];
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
    <Card className="bg-[hsl(215_28%_17%)] border-l-4 border-l-primary text-white">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Parecer de Auditoria
          </CardTitle>
          <Button
            onClick={handleGerarParecer}
            size="sm"
            className="bg-primary hover:bg-primary/90"
          >
            <FileText className="mr-2 h-4 w-4" />
            Gerar Parecer
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {parecer ? (
          <div className="space-y-2">
            <p className="text-sm text-white/90 leading-relaxed">{parecer}</p>
            <p className="text-xs text-white/50 mt-4">
              Análise determinística • {new Date().toLocaleString('pt-BR')}
            </p>
          </div>
        ) : (
          <div className="text-center py-4">
            <p className="text-sm text-white/60">
              Clique em "Gerar Parecer" para consolidar a análise operacional
              do período.
            </p>
            <p className="text-xs text-white/40 mt-2">
              O sistema consolidará marcações e ocorrências sem enviar dados
              pessoais para serviços externos.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default AuditoriaIACard;
