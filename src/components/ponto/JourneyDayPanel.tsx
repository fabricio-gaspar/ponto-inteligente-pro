import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import type { TimecardDayRow } from '@/services/timecardService';
import { indexJourneyDays, minutes, type JourneyDay } from '../../../supabase/functions/_shared/journey-days';

export type JourneyScope = { organizationId: string; companyId: string; employeeId: string; startsOn: string; endsOn: string };
const restNames = { none: 'Sem classificação de descanso', dsr: 'Descanso semanal remunerado', holiday_rest: 'Folga compensatória de feriado' };
const minuteFields = { credit50: 'Extra 50% para o banco', credit70: 'Extra 70% para o banco', credit100: 'Extra 100% para o banco', used: 'Compensação utilizada' } as const;
type MinuteField = keyof typeof minuteFields;
export type BankStatement = {
  opening: number; credits: number; used: number; closing: number;
  history: Array<{ date: string; revision: number; credit50: number; credit70: number; credit100: number;
    used: number; reason: string; actor: string; recordedAt: string }>;
};
const duration = (n: number) => (n < 0 ? '−' : '') + Math.floor(Math.abs(n) / 60) + 'h' + String(Math.abs(n) % 60).padStart(2, '0');
const shortDate = (date: string) => date.split('-').reverse().join('/');

export async function journeyRequest<T>(scope: JourneyScope, action: string, day?: JourneyDay): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('close-period', { body: { ...scope, action, day } });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || error.message);
  }
  if (data == null) throw new Error('O servidor não retornou os lançamentos.');
  return data;
}

function DayEditor({ initial, row, disabled, save }: {
  initial: JourneyDay; row: TimecardDayRow; disabled: boolean; save: (day: JourneyDay) => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      indexJourneyDays([draft], [row]);
      await save(draft);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao salvar o lançamento.');
    } finally { setBusy(false); }
  }
  return <form onSubmit={submit}>
    <fieldset disabled={disabled || busy} className="space-y-3">
      <Label className="block">Descanso
        <select className="block h-9 rounded-md border bg-background px-2" value={draft.rest}
          onChange={e => setDraft({ ...draft, rest: e.target.value as JourneyDay['rest'] })}>
          {Object.entries(restNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </Label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(minuteFields) as MinuteField[]).map(field =>
          <Label key={field}>{minuteFields[field]} (min)
            <Input type="number" step="1" min="0" max="1440" value={draft[field]}
              onChange={e => setDraft({ ...draft, [field]: Number(e.target.value) })} />
          </Label>)}
      </div>
      <p className="text-xs text-muted-foreground">Extras apuradas no dia em minutos · 50%: {minutes(row.ex50)} · 70%: {minutes(row.ex70)} · 100%: {minutes(row.ex100)}</p>
      <Label className="block">Justificativa
        <Input required maxLength={500} value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} />
      </Label>
      {!disabled && <Button type="submit" size="sm" disabled={!draft.reason.trim() || JSON.stringify(draft) === JSON.stringify(initial)}>Salvar lançamento</Button>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function JourneyDayPanel({ scope, rows, closed }: { scope: JourneyScope; rows: TimecardDayRow[]; closed: boolean }) {
  const [date, setDate] = useState(rows[0]?.dateObj || scope.startsOn);
  const [message, setMessage] = useState('');
  const query = useQuery({
    queryKey: ['journey-days', scope],
    queryFn: () => journeyRequest<JourneyDay[]>(scope, 'journey-list'),
    refetchOnWindowFocus: false,
  });
  const statement = useQuery({
    queryKey: ['hour-bank-statement', scope],
    queryFn: () => journeyRequest<BankStatement>(scope, 'bank-statement'),
    refetchOnWindowFocus: false,
  });
  const days = query.data || [];
  const credit = days.reduce((sum, d) => sum + d.credit50 + d.credit70 + d.credit100, 0);
  const used = days.reduce((sum, d) => sum + d.used, 0);
  const existing = days.find(d => d.date === date);
  const row = rows.find(r => r.dateObj === date);
  const initial: JourneyDay = existing || { employeeId: scope.employeeId, date, revision: 0, rest: 'none', credit50: 0, credit70: 0, credit100: 0, used: 0, reason: '' };
  return <>
    <details className="border-b bg-white px-4 py-3 text-sm print:hidden">
    <summary className="cursor-pointer font-medium">DSR e banco de horas</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-muted-foreground">Os minutos são destinados manualmente ao banco na proporção 1:1. A compensação reduz a ausência do dia e exige saldo disponível.</p>
      {query.isSuccess && <p>Movimentos confirmados no mês · Créditos {duration(credit)} · Compensações {duration(used)} · Saldo do mês {duration(credit - used)}</p>}
      {statement.isPending && <p role="status">Consultando saldo acumulado…</p>}
      {statement.isError && <p role="alert">Não foi possível consultar o saldo acumulado. <Button type="button" size="sm" variant="outline" onClick={() => void statement.refetch()}>Tentar novamente</Button></p>}
      {statement.data && <section aria-label="Extrato do banco de horas" className="space-y-2">
        <p>Saldo anterior {duration(statement.data.opening)} · Saldo final {duration(statement.data.closing)}</p>
        <details><summary className="cursor-pointer">Histórico de revisões ({statement.data.history.length})</summary>
          {statement.data.history.length === 0 ? <p>Sem movimentos neste período.</p> :
            <ul className="space-y-2">{statement.data.history.map(h => <li key={h.date + '/' + h.revision} className="rounded border p-2">
              {shortDate(h.date)} · Revisão {h.revision} · Crédito {duration(h.credit50 + h.credit70 + h.credit100)}
              {' · '}Compensação {duration(h.used)} · {h.reason}
              <span className="block text-xs text-muted-foreground">Responsável {h.actor} · {h.recordedAt}</span>
            </li>)}</ul>}
        </details>
      </section>}
      <Label className="block">Dia do lançamento
        <select className="ml-2 rounded border p-1" value={date} onChange={e => {setDate(e.target.value); setMessage('');}}>
          {rows.map(r => <option key={r.dateObj} value={r.dateObj}>{shortDate(r.dateObj)}{days.some(d => d.date === r.dateObj && (d.rest !== 'none' || d.credit50 || d.credit70 || d.credit100 || d.used)) ? ' · com lançamento' : ''}</option>)}
        </select>
      </Label>
      {closed && <p>Período fechado. A reabertura permite registrar uma correção.</p>}
      {query.isFetching && <p role="status">Carregando lançamentos…</p>}
      {query.isError && <p role="alert">{query.error.message}</p>}
      <Button type="button" size="sm" variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>Atualizar lançamentos</Button>
      {row && query.isSuccess && <DayEditor key={date + '/' + initial.revision} initial={initial} row={row}
        disabled={closed || query.isFetching} save={async day => {
          await journeyRequest(scope, 'journey-save', day);
          await Promise.all([query.refetch({ throwOnError: true }), statement.refetch()]);
          setMessage('Lançamento salvo.');
        }} />}
      {message && <p role="status">{message}</p>}
    </div>
  </details></>;
}
