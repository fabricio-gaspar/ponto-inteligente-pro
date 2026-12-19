import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { canMaster, displayDate, money, type MasterCustomerDetail, type MasterSession } from '@/services/master/masterApi';

type Diagnostics = {
  checked_at: string;
  billing?: { total: number; open: number; overdue: number; paid: number; last: {status:string;due_on:string;amount_cents:number}|null };
  kiosks?: { active: number; without_recent_contact: number; last_seen_at: string|null };
  tickets?: { open: number };
};

export function CustomerDiagnostics({customer,session}:{customer:MasterCustomerDetail;session:MasterSession}) {
  const client=useQueryClient();
  const [open,setOpen]=useState(false); const [endsOn,setEndsOn]=useState(''); const [reason,setReason]=useState('');
  const diagnostic=useQuery({queryKey:['master','customer-diagnostics',customer.id],queryFn:async()=>{
    const {data,error}=await supabase.rpc('master_customer_diagnostics',{p_organization_id:customer.id});
    if(error)throw new Error(error.message);return data as unknown as Diagnostics;
  }});
  const trial=useMutation({mutationFn:async()=>{
    const {error}=await supabase.rpc('master_adjust_trial',{p_organization_id:customer.id,p_ends_on:endsOn,p_expected_ends_at:customer.trial_ends_at,p_reason:reason});
    if(error)throw new Error(error.message);
  },onSuccess:()=>{toast.success('Prazo da avaliação atualizado. Nenhuma cobrança foi criada.');setOpen(false);void client.invalidateQueries({queryKey:['master']});}});
  const d=diagnostic.data;
  const paymentLabel=(s:string)=>({paid:'Paga',partial:'Parcial',issued:'Em aberto'} as Record<string,string>)[s]||s;
  return <section className="master-panel master-customer-preview" aria-label="Diagnóstico do cliente">
    <div className="master-panel__heading"><div><p>ACOMPANHAMENTO</p><h2>Diagnóstico do cliente</h2><span>Uma visão da estrutura, dos registros financeiros e do suporte disponíveis para seu perfil.</span></div><button type="button" className="master-button master-button--secondary master-button--small" onClick={()=>void diagnostic.refetch()}>Atualizar</button></div>
    {diagnostic.isLoading?<p>Carregando diagnóstico...</p>:diagnostic.error?<p role="alert">Não foi possível carregar o diagnóstico. Tente atualizar.</p>:d&&<>
      <p className="master-form-note">Consulta realizada em {new Date(d.checked_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}.</p>
      <dl className="master-detail-list">
        <div><dt>Assinatura</dt><dd>{({trialing:'Em avaliação',active:'Ativa',past_due:'Em atraso',suspended:'Suspensa',cancelled:'Cancelada'} as Record<string,string>)[customer.subscription_status||'']||'Não informada'}</dd></div>
        <div><dt>Avaliação até</dt><dd>{displayDate(customer.trial_ends_at)}</dd></div>
        {d.billing&&<><div><dt>Faturas vencidas / em aberto</dt><dd>{d.billing.overdue} / {d.billing.open}</dd></div><div><dt>Faturas pagas</dt><dd>{d.billing.paid}</dd></div><div><dt>Última fatura por vencimento</dt><dd>{d.billing.last?`${paymentLabel(d.billing.last.status)} · ${displayDate(d.billing.last.due_on)} · ${money(d.billing.last.amount_cents)}`:'Nenhuma fatura registrada'}</dd></div></>}
        {d.kiosks&&<><div><dt>Quiosques ativos</dt><dd>{d.kiosks.active}</dd></div><div><dt>Sem comunicação recente</dt><dd>{d.kiosks.without_recent_contact}</dd></div><div><dt>Última comunicação registrada</dt><dd>{displayDate(d.kiosks.last_seen_at)}</dd></div></>}
        {d.tickets&&<div><dt>Chamados em atendimento</dt><dd>{d.tickets.open}</dd></div>}
      </dl>
      <p className="master-panel__foot master-detail-note">Os pagamentos refletem os registros internos e eventos conciliados; a ausência de fatura não confirma pagamento. Quiosques sem comunicação nos últimos 15 minutos podem estar desligados ou sem monitoramento.</p>
      <div className="master-row-actions">{d.billing&&<Link className="master-button master-button--secondary master-button--small" to="/master/financeiro">Ver financeiro</Link>}{d.kiosks&&<Link className="master-button master-button--secondary master-button--small" to="/master/quiosques">Ver quiosques</Link>}{d.tickets&&<Link className="master-button master-button--secondary master-button--small" to="/master/suporte">Ver suporte</Link>}{customer.subscription_status==='trialing'&&canMaster(session,'customers.access')&&canMaster(session,'terms.write')&&<button type="button" className="master-button master-button--secondary master-button--small" onClick={()=>{setEndsOn('');setReason('');trial.reset();setOpen(!open);}}>Ajustar prazo da avaliação</button>}</div>
    </>}
    {open&&<form className="master-form" onSubmit={event=>{event.preventDefault();trial.mutate();}}><label htmlFor="trial-ends">Avaliação válida até</label><input id="trial-ends" type="date" required value={endsOn} onChange={event=>setEndsOn(event.target.value)}/><label htmlFor="trial-reason">Motivo da alteração</label><textarea id="trial-reason" required minLength={5} maxLength={500} rows={2} value={reason} onChange={event=>setReason(event.target.value)}/><p className="master-form-note">A alteração é auditada e não cria cobrança nem muda os limites do cliente.</p>{trial.error&&<p role="alert" className="master-form-error">{trial.error instanceof Error?trial.error.message:'Não foi possível ajustar a avaliação.'}</p>}<button className="master-button master-button--primary" disabled={trial.isPending}>Salvar prazo</button></form>}
  </section>;
}
