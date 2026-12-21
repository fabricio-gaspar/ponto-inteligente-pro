import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { displayDate, money, type MasterSession, canMaster } from '@/services/master/masterApi';

interface UsageRow {
  id: string;
  name: string;
  organization_status: string;
  subscription_status: string | null;
  active_employees: number;
  unit_cents: number | null;
  estimate_cents: number | null;
  next_due: string | null;
  schedule_enabled: boolean | null;
  schedule_attempts: number | null;
}
interface UsagePage { items: UsageRow[]; total: number }

function billingStatus(row: UsageRow): string {
  if (row.subscription_status === 'trialing') return 'Em avaliação';
  if (row.subscription_status === 'past_due') return 'Assinatura em atraso';
  if (row.subscription_status === 'suspended' || ['suspensa', 'suspended'].includes(row.organization_status.toLowerCase())) return 'Suspensa';
  if (row.subscription_status !== 'active') return 'Assinatura inativa';
  if (row.schedule_attempts != null && row.schedule_attempts > 0) return 'Cobrança requer revisão';
  if (row.schedule_enabled === true) return 'Fatura interna programada';
  if (row.schedule_enabled === false) return 'Programação pausada';
  return 'Sem programação';
}

export function FinanceUsage({ session }: { session: MasterSession }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const usage = useQuery({
    queryKey: ['master', 'finance-usage', search, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('master_finance_usage' as never, {
        p_search: search, p_limit: 25, p_offset: page * 25,
      } as never);
      if (error) throw new Error(error.message);
      return data as UsagePage;
    },
    refetchInterval: 60000,
  });

  return <section className="master-panel master-customer-preview master-finance-usage" aria-label="Acompanhamento de funcionários e valores">
    <div className="master-list-top">
      <div><h2>Funcionários e mensalidades</h2><p>Acompanhe a quantidade ativa e a previsão de cada cliente.</p></div>
      <div className="master-finance-controls">
        <div className="master-search"><Search size={17} /><input aria-label="Buscar empresa no financeiro" placeholder="Buscar empresa" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /></div>
        <button type="button" className="master-button master-button--secondary master-button--small" onClick={() => void usage.refetch()}><RefreshCw size={15}/> Atualizar</button>
      </div>
    </div>
    {usage.isLoading ? <p role="status">Carregando empresas...</p> : usage.error ?
      <p role="alert">Não foi possível consultar as empresas. <button type="button" onClick={() => void usage.refetch()}>Tentar novamente</button></p> :
      !usage.data?.items.length ? <p>Nenhuma empresa encontrada.</p> :
      <div className="master-table-wrap"><table className="master-table master-finance-usage__table">
        <thead><tr><th>EMPRESA</th><th>FUNCIONÁRIOS ATIVOS</th><th>VALOR POR FUNCIONÁRIO</th><th>ESTIMATIVA MENSAL</th><th>PRÓXIMO VENCIMENTO</th><th>SITUAÇÃO</th></tr></thead>
        <tbody>{usage.data.items.map(row => <tr key={row.id}>
          <td>{canMaster(session, 'customers.read') ? <button className="master-inline-action" onClick={() => navigate(`/master/clientes/${row.id}`)}>{row.name}</button> : <strong>{row.name}</strong>}</td>
          <td>{row.active_employees}</td>
          <td>{row.unit_cents == null ? 'Não configurado' : money(row.unit_cents)}</td>
          <td>{row.estimate_cents == null ? '—' : money(row.estimate_cents)}</td>
          <td>{row.schedule_enabled && row.next_due ? displayDate(row.next_due) : '—'}</td>
          <td>{billingStatus(row)}</td>
        </tr>)}</tbody>
      </table></div>}
    {usage.data && usage.data.total > 25 && <div className="master-pagination">
      <button disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button><span>Página {page + 1}</span>
      <button disabled={(page + 1) * 25 >= usage.data.total} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>}
    <p className="master-panel__foot">A estimativa acompanha os funcionários ativos. Empresas em avaliação não são faturadas. A fatura registra o valor na data de emissão.</p>
  </section>;
}
