import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, Loader2, FileText } from 'lucide-react';
import { generateAuditNarrative } from '@/services/geminiService';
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
  const [isLoading, setIsLoading] = useState(false);
  const [parecer, setParecer] = useState<string | null>(null);

  const handleGerarParecer = async () => {
    setIsLoading(true);
    try {
      const punchesFormatted = punches.map((p) => ({
        timestamp: p.timestamp,
        type: p.type,
      }));
      const narrative = await generateAuditNarrative(
        employeeName,
        punchesFormatted,
        anomalies
      );
      setParecer(narrative);
    } catch (error) {
      console.error('Erro ao gerar parecer:', error);
      setParecer('Erro ao gerar parecer. Tente novamente.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="bg-[hsl(215_28%_17%)] border-l-4 border-l-primary text-white">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Parecer de Auditoria IA
          </CardTitle>
          <Button
            onClick={handleGerarParecer}
            disabled={isLoading}
            size="sm"
            className="bg-primary hover:bg-primary/90"
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Analisando...
              </>
            ) : (
              <>
                <FileText className="mr-2 h-4 w-4" />
                Gerar Parecer
              </>
            )}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {parecer ? (
          <div className="space-y-2">
            <p className="text-sm text-white/90 leading-relaxed">{parecer}</p>
            <p className="text-xs text-white/50 mt-4">
              Análise gerada por IA • {new Date().toLocaleString('pt-BR')}
            </p>
          </div>
        ) : (
          <div className="text-center py-4">
            <p className="text-sm text-white/60">
              Clique em "Gerar Parecer" para obter uma análise inteligente do
              período.
            </p>
            <p className="text-xs text-white/40 mt-2">
              A IA analisará padrões, detectará anomalias e gerará
              recomendações.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default AuditoriaIACard;
