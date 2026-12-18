import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { employeeStatus } from '@/services/employeeStatus';

type History = Database['public']['Tables']['employee_employment_history']['Row'];

export function EmploymentHistory({ employeeId, organizationId }: { employeeId: string; organizationId: string }) {
  const [history, setHistory] = useState<History[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    setHistory(null);
    setError(false);
    void (async () => {
      const result = await supabase.from('employee_employment_history').select('*')
        .eq('organization_id', organizationId).eq('employee_id', employeeId)
        .order('recorded_at', { ascending: false });
      if (current) { setError(Boolean(result.error)); setHistory(result.data); }
    })();
    return () => { current = false; };
  }, [employeeId, organizationId]);
  const date = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('pt-BR') : 'Não informada';
  return <section aria-label="Histórico de vínculo" className="space-y-2">
    <h4 className="font-medium">Histórico de vínculo</h4>
    <p className="text-xs text-muted-foreground">O registro inicial reflete os dados existentes na implantação. Alterações anteriores podem não estar disponíveis.</p>
    {error ? <p role="alert">Não foi possível carregar o histórico.</p> : !history ? <p>Carregando histórico...</p> : history.length === 0 ? <p>Nenhum registro encontrado.</p> :
      <ul className="max-h-48 overflow-auto space-y-2 text-sm">{history.map(item => <li key={item.id} className="border rounded p-2">
        <strong>{{ ativo: 'Ativo', desligado: 'Desligado', inativo: 'Inativo' }[employeeStatus(item)]}</strong> · {new Date(item.recorded_at).toLocaleString('pt-BR')}{item.source === 'baseline' ? ' · registro inicial' : ''}
        <div>Matrícula: {item.matricula} · Admissão: {date(item.data_admissao)}</div>
        {item.data_demissao && <div>Desligamento: {date(item.data_demissao)} · {item.motivo_demissao || 'Motivo não informado'}</div>}
      </li>)}</ul>}
  </section>;
}
