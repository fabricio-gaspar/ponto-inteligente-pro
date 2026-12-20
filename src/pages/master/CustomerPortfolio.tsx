import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { masterApi, canMaster, type MasterSession } from '@/services/master/masterApi';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Summary = {total:number;trial:number;active:number;past_due:number;blocked:number;archived:number;pending:number};
type Archived = {id:string;nome:string;slug:string;archived_at:string;reason:string};
async function portfolio<T>(action:string,id?:string,reason?:string):Promise<T> {
  const {data,error}=await supabase.rpc('master_customer_portfolio' as never,{p_action:action,p_organization_id:id??null,p_reason:reason??null} as never);
  if(error) throw new Error(error.message);
  return data as T;
}
export function PortfolioOverview() {
  const [archived,setArchived]=useState(false);
  const summary=useQuery({queryKey:['master','portfolio-summary'],queryFn:()=>portfolio<Summary>('summary')});
  const archive=useQuery({queryKey:['master','portfolio-archived'],queryFn:()=>portfolio<Archived[]>('archived'),enabled:archived});
  const items:[string,keyof Summary][]=[['Na carteira','total'],['Ativos','active'],['Em avaliação','trial'],['Em atraso','past_due'],['Implantação pendente','pending'],['Bloqueados pelo Master','blocked']];
  return <section className="master-panel" aria-label="Resumo da carteira" style={{marginBottom:16}}>
    <div className="master-list-top"><div><h2>Monitoramento da carteira</h2><p>Indicadores de todas as organizações não arquivadas.</p></div>
      <button className="master-button master-button--secondary master-button--small" onClick={()=>setArchived(!archived)}>{archived?'Ocultar arquivados':`Arquivados (${summary.data?.archived??'—'})`}</button></div>
    {summary.isLoading?<p>Carregando indicadores...</p>:summary.error?<p role="alert">Não foi possível carregar os indicadores. <button onClick={()=>void summary.refetch()}>Tentar novamente</button></p>:
    <div className="master-kpis master-kpis--three">{items.map(([label,key])=><div className="master-kpi" key={key}><div className="master-kpi__top">{label}</div><strong>{summary.data?.[key]??'—'}</strong></div>)}</div>}
    {archived&&(archive.isLoading?<p>Carregando arquivados...</p>:archive.error?<p role="alert">Falha ao consultar arquivados.</p>:!archive.data?.length?<p>Nenhum cliente arquivado.</p>:<div className="master-table-wrap"><table className="master-table"><thead><tr><th>CLIENTE</th><th>ARQUIVADO EM</th><th>MOTIVO</th></tr></thead><tbody>{archive.data.map(a=><tr key={a.id}><td>{a.nome}<small className="master-cell-small">{a.slug}</small></td><td>{new Date(a.archived_at).toLocaleDateString('pt-BR')}</td><td>{a.reason}</td></tr>)}</tbody></table><p className="master-form-note">Até 100 arquivamentos recentes.</p></div>)}
  </section>;
}
export function CustomerLifecycle({id,name,session,onArchived}:{id:string;name:string;session:MasterSession;onArchived:()=>void}) {
  const client=useQueryClient();
  const [action,setAction]=useState<'block'|'release'|'archive'|null>(null);
  const [reason,setReason]=useState('');
  const hold=useQuery({queryKey:['master','customer-hold',id],queryFn:()=>portfolio<{blocked:boolean;reason?:string;held_at?:string}>('hold',id)});
  const mutation=useMutation({mutationFn:()=>action==='archive'?masterApi('customers.archive',{organization_id:id,reason}):portfolio(action!,id,reason),
    onSuccess:()=>{toast.success(action==='archive'?'Cliente arquivado.':action==='block'?'Acesso bloqueado.':'Acesso liberado.');setAction(null);setReason('');void client.invalidateQueries({queryKey:['master']});if(action==='archive')onArchived();}});
  const allowed=canMaster(session,'customers.access')&&canMaster(session,'billing.write');
  if(!allowed)return null;
  const begin=(a:'block'|'release'|'archive')=>{setReason('');mutation.reset();setAction(a);};
  const labels={block:'Bloquear acesso',release:'Liberar acesso',archive:'Arquivar cliente'};
  return <section className="master-panel"><div className="master-panel__heading"><div><h2>Gestão de acesso</h2><span>Controle administrativo da organização.</span></div></div>
    {hold.isLoading?<p>Consultando acesso...</p>:hold.error?<p role="alert">Não foi possível consultar o bloqueio.</p>:<>
      {hold.data?.blocked&&<p>Acesso bloqueado. Motivo: {hold.data.reason}</p>}
      <div className="master-row-actions"><button className="master-button master-button--secondary" onClick={()=>begin(hold.data?.blocked?'release':'block')}>{hold.data?.blocked?'Liberar acesso':'Bloquear acesso'}</button>
      <button className="master-button master-button--secondary" onClick={()=>begin('archive')}>Arquivar cliente</button></div></>}
    <Dialog open={!!action} onOpenChange={v=>{if(!v&&!mutation.isPending)setAction(null);}}><DialogContent><DialogHeader><DialogTitle>{action&&labels[action]} · {name}</DialogTitle>
      <DialogDescription>{action==='archive'?'Remove o cliente da carteira ativa, desativa acessos e a programação de cobrança. Os dados e a auditoria são preservados. O arquivamento não oferece restauração nesta tela.':action==='block'?'Suspende os acessos da organização e encerra sessões de funcionários. A programação de cobrança permanece inalterada.':'Restaura o estado anterior e os vínculos que estavam ativos no bloqueio. Sessões encerradas precisam de novo login.'}</DialogDescription></DialogHeader>
      <form className="master-form" onSubmit={e=>{e.preventDefault();mutation.mutate();}}><label htmlFor="hold-reason">Motivo da ação</label><textarea id="hold-reason" required minLength={5} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/>
      {mutation.error&&<p role="alert">{mutation.error.message}</p>}<button className="master-button master-button--primary" disabled={mutation.isPending||reason.trim().length<5}>{mutation.isPending?'Salvando...':'Confirmar'}</button></form>
    </DialogContent></Dialog>
  </section>;
}
