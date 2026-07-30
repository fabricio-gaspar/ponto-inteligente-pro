import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { Palmtree, Loader2, AlertTriangle, Calendar } from 'lucide-react';

export default function PortalFerias() {
  const { employee, portalFetch } = usePortal();
  const [loading, setLoading] = useState(true);
  const [dataAdmissao, setDataAdmissao] = useState<string | null>(null);
  const [feriasGozadas, setFeriasGozadas] = useState<Array<{
    starts_on: string;
    ends_on: string;
  }>>([]);

  useEffect(() => {
    if (!employee) return;
    portalFetch<{
      data_admissao: string | null;
      ferias_gozadas: Array<{ starts_on: string; ends_on: string }>;
    }>('ferias', { employee_id: employee.id })
      .then((data) => {
        setDataAdmissao(data.data_admissao);
        setFeriasGozadas(data.ferias_gozadas || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [employee, portalFetch]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(200,98%,39%)]" />
      </div>
    );
  }

  // Calculate vacation periods
  const calcPeriodos = () => {
    if (!dataAdmissao) return [];
    const admissao = new Date(dataAdmissao + 'T00:00:00');
    const hoje = new Date();
    const periodos = [];

    let start = new Date(admissao);
    while (start < hoje) {
      const end = new Date(start);
      end.setFullYear(end.getFullYear() + 1);
      end.setDate(end.getDate() - 1);

      const limitDate = new Date(end);
      limitDate.setMonth(limitDate.getMonth() + 11);

      // Count vacation days taken in this period
      const diasGozados = feriasGozadas
        .filter((f) => {
          const fStart = new Date(f.starts_on + 'T00:00:00');
          return fStart >= start && fStart <= end;
        })
        .reduce((sum, vacation) => {
          if (!vacation.ends_on) return sum + 1;
          const s = new Date(vacation.starts_on + 'T00:00:00');
          const e = new Date(vacation.ends_on + 'T00:00:00');
          return sum + Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        }, 0);

      const isPeriodComplete = hoje > end;
      const diasRestantes = Math.max(0, 30 - diasGozados);
      const vencimento = limitDate;
      const diasParaVencer = Math.ceil((vencimento.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
      const vencido = isPeriodComplete && diasRestantes > 0 && diasParaVencer < 0;
      const proximo = isPeriodComplete && diasRestantes > 0 && diasParaVencer >= 0 && diasParaVencer <= 90;

      periodos.push({
        inicio: start.toLocaleDateString('pt-BR'),
        fim: end.toLocaleDateString('pt-BR'),
        diasDireito: 30,
        diasGozados,
        diasRestantes,
        vencimento: vencimento.toLocaleDateString('pt-BR'),
        diasParaVencer,
        isPeriodComplete,
        vencido,
        proximo,
      });

      start = new Date(end);
      start.setDate(start.getDate() + 1);
    }

    return periodos.reverse();
  };

  const periodos = calcPeriodos();

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <Palmtree className="w-5 h-5 text-[hsl(280,60%,55%)]" />
        Férias
      </h1>

      {!dataAdmissao ? (
        <div className="text-center py-20 text-[hsl(215,20%,50%)]">
          <p>Data de admissão não informada. Não é possível calcular férias.</p>
        </div>
      ) : periodos.length === 0 ? (
        <div className="text-center py-20 text-[hsl(215,20%,50%)]">
          <p>Nenhum período aquisitivo encontrado.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {periodos.map((p, i) => (
            <div
              key={i}
              className={`bg-[hsl(220,25%,15%)] border rounded-2xl p-5 ${
                p.vencido
                  ? 'border-[hsl(0,72%,50%,0.5)]'
                  : p.proximo
                  ? 'border-[hsl(38,90%,50%,0.5)]'
                  : 'border-[hsl(215,20%,22%)]'
              }`}
            >
              {(p.vencido || p.proximo) && (
                <div className={`flex items-center gap-2 mb-3 text-xs font-medium ${p.vencido ? 'text-[hsl(0,84%,65%)]' : 'text-[hsl(38,90%,60%)]'}`}>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {p.vencido ? 'Férias vencidas!' : `Vence em ${p.diasParaVencer} dias`}
                </div>
              )}

              <div className="flex items-center gap-2 mb-3">
                <Calendar className="w-4 h-4 text-[hsl(215,20%,50%)]" />
                <h3 className="text-sm font-semibold">
                  Período Aquisitivo: {p.inicio} a {p.fim}
                </h3>
                {!p.isPeriodComplete && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[hsl(200,98%,39%,0.15)] text-[hsl(198,93%,65%)]">
                    Em andamento
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[hsl(215,20%,45%)]">Direito</p>
                  <p className="text-lg font-bold">{p.diasDireito} dias</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[hsl(215,20%,45%)]">Gozados</p>
                  <p className="text-lg font-bold text-[hsl(152,55%,55%)]">{p.diasGozados} dias</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[hsl(215,20%,45%)]">Restantes</p>
                  <p className={`text-lg font-bold ${p.diasRestantes === 0 ? 'text-[hsl(215,20%,50%)]' : ''}`}>{p.diasRestantes} dias</p>
                </div>
                {p.isPeriodComplete && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-[hsl(215,20%,45%)]">Vencimento</p>
                    <p className={`text-sm font-medium ${p.vencido ? 'text-[hsl(0,84%,65%)]' : p.proximo ? 'text-[hsl(38,90%,60%)]' : ''}`}>
                      {p.vencimento}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
