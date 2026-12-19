import { useQuery } from '@tanstack/react-query';
import { journeyRequest, type BankStatement, type JourneyScope } from './JourneyDayPanel';
import type { JourneyDay } from '../../../supabase/functions/_shared/journey-days';

const duration = (n: number) => (n < 0 ? '−' : '') + Math.floor(Math.abs(n) / 60) + 'h' + String(Math.abs(n) % 60).padStart(2, '0');

export function HourBankSummary({ scope }: { scope: JourneyScope }) {
  const statement = useQuery({
    queryKey: ['hour-bank-statement', scope],
    queryFn: () => journeyRequest<BankStatement>(scope, 'bank-statement'),
    refetchOnWindowFocus: false,
  });
  const days = useQuery({
    queryKey: ['journey-days', scope],
    queryFn: () => journeyRequest<JourneyDay[]>(scope, 'journey-list'),
    refetchOnWindowFocus: false,
  });
  if (statement.isPending || days.isPending) return <p role="status" className="text-sm">Consultando banco de horas…</p>;
  if (statement.isError || days.isError) return <p role="alert" className="text-sm">Extrato do banco de horas indisponível. <button type="button" className="underline print:hidden" onClick={() => { void statement.refetch(); void days.refetch(); }}>Tentar novamente</button></p>;
  const allocation = (days.data || []).reduce((a, d) => ({
    ex50: a.ex50 + d.credit50, ex70: a.ex70 + d.credit70, ex100: a.ex100 + d.credit100,
  }), { ex50: 0, ex70: 0, ex100: 0 });
  const value = statement.data!;
  return <section aria-label="Resumo do banco de horas" className="my-3 rounded border p-3 text-sm">
    <h2 className="font-semibold">Banco de horas</h2>
    <p>Saldo anterior {duration(value.opening)} · Créditos {duration(value.credits)} · Compensações {duration(value.used)} · Saldo final {duration(value.closing)}</p>
    <p className="text-xs">Extras destinadas ao banco · 50% {duration(allocation.ex50)} · 70% {duration(allocation.ex70)} · 100% {duration(allocation.ex100)}</p>
  </section>;
}
