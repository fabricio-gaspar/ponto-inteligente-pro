import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { canMaster, money, type MasterSession } from '@/services/master/masterApi';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

type Tariff={rates:{effective_on:string;unit_cents:number}[];enrolled:number;eligible:number};
async function tariff<T>(action:string,date?:string,cents?:number):Promise<T>{
 const {data,error}=await supabase.rpc('master_global_tariff' as never,{p_action:action,p_date:date??null,p_cents:cents??null} as never);
 if(error)throw new Error(error.message);return data as T;
}
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).reduce<Record<string,string>>((a,p)=>({...a,[p.type]:p.value}),{});
function todayIso(){const d=today();return `${d.year}-${d.month}-${d.day}`;}
export function GlobalTariff({session}:{session:MasterSession}){
 const client=useQueryClient();const [action,setAction]=useState<'rate'|'enroll'|null>(null);
 const [date,setDate]=useState(todayIso);const [price,setPrice]=useState('6,99');const [confirmed,setConfirmed]=useState(false);
 const query=useQuery({queryKey:['master','global-tariff'],queryFn:()=>tariff<Tariff>('get')});
 const save=useMutation({mutationFn:()=>{
  const cents=Math.round(Number(price.replace(',','.'))*100);
  if(action==='rate'&&(!/^\d+(,\d{1,2})?$/.test(price)||!Number.isSafeInteger(cents)||cents<1||cents>1000000))throw new Error('Informe um preço válido.');
  return tariff<{enrolled?:number}>(action!,date,action==='rate'?cents:undefined);
 },onSuccess:r=>{toast.success(action==='rate'?'Tarifa agendada.':`Clientes vinculados: ${r.enrolled??0}.`);setAction(null);void client.invalidateQueries({queryKey:['master']});}});
 const allowed=canMaster(session,'plans.publish')&&canMaster(session,'terms.write')&&canMaster(session,'billing.write');
 const begin=(a:'rate'|'enroll')=>{setDate(todayIso());setPrice(query.data?.rates[0]?(query.data.rates[0].unit_cents/100).toFixed(2).replace('.',','):'6,99');setConfirmed(false);save.reset();setAction(a);};
 return <section className="master-panel" style={{marginBottom:16}}><div className="master-list-top"><div><h2>Plano WF Ponto</h2><p>Tarifa central mensal por funcionário ativo.</p></div></div>
 {query.isLoading?<p>Carregando tarifa...</p>:query.error?<p role="alert">{query.error.message}</p>:<>
 <p>Clientes vinculados à tarifa central: <strong>{query.data?.enrolled??0}</strong> · Elegíveis para migração: <strong>{query.data?.eligible??0}</strong></p>
 {!query.data?.rates.length?<p>Nenhuma tarifa central definida.</p>:<div className="master-table-wrap"><table className="master-table"><thead><tr><th>VIGÊNCIA A PARTIR DE</th><th>VALOR POR USUÁRIO</th></tr></thead><tbody>{query.data.rates.map(r=><tr key={r.effective_on}><td>{r.effective_on.split('-').reverse().join('/')}</td><td>{money(r.unit_cents)}</td></tr>)}</tbody></table></div>}
 {allowed&&<div className="master-row-actions"><button className="master-button master-button--primary" onClick={()=>begin('rate')}>Agendar tarifa</button>
 <button className="master-button master-button--secondary" disabled={!query.data?.rates.length||!query.data?.eligible} onClick={()=>begin('enroll')}>Vincular clientes elegíveis</button></div>}</>}
 <p className="master-form-note">A tarifa central vale para novos cadastros após sua configuração e para clientes vinculados. Faturas emitidas permanecem intactas. O financeiro calcula o valor na emissão.</p>
 <Dialog open={!!action} onOpenChange={v=>{if(!v&&!save.isPending)setAction(null);}}><DialogContent><DialogHeader><DialogTitle>{action==='rate'?'Agendar tarifa central':'Vincular clientes à tarifa central'}</DialogTitle><DialogDescription>{action==='rate'?'A nova tarifa será aplicada às futuras faturas dos clientes vinculados, conforme a vigência.':'Vincula todas as organizações ativas elegíveis na data escolhida. Confira as condições contratuais antes de confirmar.'}</DialogDescription></DialogHeader>
 <form className="master-form" onSubmit={e=>{e.preventDefault();if(confirmed)save.mutate();}}>
 <label htmlFor="tariff-date">Início da vigência</label><input id="tariff-date" type="date" min={todayIso()} required value={date} onChange={e=>setDate(e.target.value)}/>
 {action==='rate'&&<><label htmlFor="tariff-price">Valor mensal por usuário (R$)</label><input id="tariff-price" required value={price} onChange={e=>setPrice(e.target.value)}/></>}
 <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo a aplicação às futuras faturas abrangidas.</label>
 {save.error&&<p role="alert">{save.error.message}</p>}<button className="master-button master-button--primary" disabled={!confirmed||save.isPending}>Confirmar</button></form></DialogContent></Dialog>
 </section>;
}
