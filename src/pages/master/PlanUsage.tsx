import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { canMaster, money, type MasterSession } from '@/services/master/masterApi';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

type Usage={id:string;name:string;version_id:string;version:number;status:string;unit_cents:number|null;organizations:number;active_employees:number};
export async function planUsage<T>(action:string,params:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await supabase.rpc('master_plan_usage' as never,{p_action:action,...params} as never);
  if(error)throw new Error(error.message);return data as T;
}
export function PlanUsage({session}:{session:MasterSession}){
  const client=useQueryClient();
  const [selected,setSelected]=useState<Usage|null>(null);
  const [price,setPrice]=useState('6,99');
  const query=useQuery({queryKey:['master','plan-usage'],queryFn:()=>planUsage<Usage[]>('monitor')});
  const save=useMutation({mutationFn:()=>{
    const cents=Math.round(Number(price.replace(',','.'))*100);
    if(!/^\d+(,\d{1,2})?$/.test(price)||!Number.isSafeInteger(cents)||cents<1||cents>1000000)throw new Error('Informe um preço válido.');
    return planUsage('configure',{p_version_id:selected!.version_id,p_unit_cents:cents});
  },onSuccess:()=>{toast.success('Preço por usuário configurado para esta versão.');setSelected(null);void client.invalidateQueries({queryKey:['master']});}});
  return <section className="master-panel" style={{marginBottom:16}}><div className="master-list-top"><div><h2>Uso dos planos</h2><p>Funcionários ativos nas organizações com assinatura ativa, por versão.</p></div><button className="master-button master-button--secondary master-button--small" onClick={()=>void query.refetch()}>Atualizar</button></div>
    {query.isLoading?<p>Carregando uso...</p>:query.error?<p role="alert">{query.error.message}</p>:!query.data?.length?<p>Nenhuma versão cadastrada.</p>:<div className="master-table-wrap"><table className="master-table"><thead><tr><th>PLANO / VERSÃO</th><th>ORGANIZAÇÕES</th><th>ATIVOS</th><th>PREÇO / USUÁRIO</th><th>ESTIMATIVA MENSAL</th><th></th></tr></thead><tbody>{query.data.map(p=><tr key={p.version_id}><td>{p.name} · v{p.version}</td><td>{p.organizations}</td><td>{p.active_employees}</td><td>{p.unit_cents==null?'Não configurado':money(p.unit_cents)}</td><td>{p.unit_cents==null?'—':money(p.active_employees*p.unit_cents)}</td><td>{!p.unit_cents&&canMaster(session,'plans.write')&&canMaster(session,'plans.publish')&&<button className="master-inline-action" onClick={()=>{setPrice('6,99');save.reset();setSelected(p);}}>Definir preço</button>}</td></tr>)}</tbody></table></div>}
    <Dialog open={!!selected} onOpenChange={v=>{if(!v&&!save.isPending)setSelected(null);}}><DialogContent><DialogHeader><DialogTitle>Preço por usuário · {selected?.name}</DialogTitle><DialogDescription>Define o preço desta versão para estimativas e emissão manual por uso. Faturas existentes não serão alteradas. A programação existente usará a quantidade ativa no momento da emissão para todas as organizações desta versão. Faturas já emitidas permanecem intactas.</DialogDescription></DialogHeader>
    <form className="master-form" onSubmit={e=>{e.preventDefault();save.mutate();}}><label htmlFor="unit-price">Valor mensal por usuário (R$)</label><input id="unit-price" required value={price} onChange={e=>setPrice(e.target.value)}/>{save.error&&<p role="alert">{save.error.message}</p>}<button className="master-button master-button--primary" disabled={save.isPending}>Salvar preço</button></form></DialogContent></Dialog>
  </section>;
}
export function UsageInvoice({id,session}:{id:string;session:MasterSession}){
 const client=useQueryClient();const [open,setOpen]=useState(false);const [due,setDue]=useState('');
 const q=useQuery({queryKey:['master','usage-preview',id],queryFn:()=>planUsage<{active_count:number;unit_cents:number|null;estimated_cents:number|null}>('preview',{p_org_id:id})});
 const issue=useMutation({mutationFn:()=>planUsage<{id:string}>('invoice',{p_org_id:id,p_due_on:due,p_expected_quantity:q.data?.active_count}),
  onSuccess:()=>{toast.success('Fatura interna emitida.');setOpen(false);void client.invalidateQueries({queryKey:['master']});},
  onError:()=>{void q.refetch();}});
 if(!canMaster(session,'billing.read'))return null;
 return <section className="master-panel"><h2>Faturamento por usuário</h2>
 {q.isLoading?<p>Carregando...</p>:q.error?<p role="alert">Falha ao consultar uso.</p>:q.data&&<><p>{q.data.active_count} funcionário(s) ativo(s) · {q.data.unit_cents==null?'Preço por usuário não configurado':money(q.data.unit_cents)+' por usuário'}</p>
 <p>Estimativa mensal: {q.data.estimated_cents==null?'—':money(q.data.estimated_cents)}</p>
 {q.data.unit_cents!=null&&q.data.active_count>0&&canMaster(session,'billing.write')&&canMaster(session,'terms.write')&&<button className="master-button master-button--secondary" onClick={()=>{issue.reset();setDue('');setOpen(true);}}>Revisar emissão</button>}</>}
 <Dialog open={open} onOpenChange={v=>{if(!issue.isPending)setOpen(v);}}><DialogContent><DialogHeader><DialogTitle>Emitir fatura por uso</DialogTitle><DialogDescription>Será registrada uma fatura interna com a quantidade atual. Nenhuma cobrança externa será enviada por esta ação.</DialogDescription></DialogHeader>
 <form className="master-form" onSubmit={e=>{e.preventDefault();issue.mutate();}}><p>{q.data?.active_count} usuários · {money(q.data?.estimated_cents)}</p>
 <label htmlFor="usage-due">Vencimento</label><input id="usage-due" type="date" required value={due} onChange={e=>setDue(e.target.value)}/>
 {issue.error&&<p role="alert">{issue.error.message}</p>}<button className="master-button master-button--primary" disabled={issue.isPending}>Confirmar emissão</button></form></DialogContent></Dialog>
 </section>;
}
