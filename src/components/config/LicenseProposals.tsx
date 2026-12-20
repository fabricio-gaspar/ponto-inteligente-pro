import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { money } from '@/services/master/masterApi';

type Proposal = { id:string; quantity:number; unit_price_cents:number; monthly_total_cents:number; status:'proposed'|'accepted'|'cancelled' };
const labels:Record<Proposal['status'],string> = { proposed:'Aguardando aceite', accepted:'Proposta aceita', cancelled:'Proposta cancelada' };
const notice = 'O aceite registra somente a concordância com a proposta. Contrato, pagamento e ativação de licenças ainda não estão conectados.';

export function LicenseProposals({organizationId}:{organizationId:string}) {
  const client=useQueryClient();
  const {user}=useAuth();
  const key=['license-proposals',user?.id,organizationId];
  const [quantity,setQuantity]=useState('');
  const [attempt,setAttempt]=useState<{id:string;quantity:number}|null>(null);
  const [selected,setSelected]=useState<Proposal|null>(null);
  const [confirmed,setConfirmed]=useState(false);
  const list=useQuery({queryKey:key,enabled:Boolean(user?.id),queryFn:async()=>{
    const {data,error}=await supabase.rpc('license_proposals',{p_action:'list',p_organization_id:organizationId});
    if(error) throw error;
    if(!Array.isArray(data)) throw new Error('Resposta inválida');
    return data as Proposal[];
  }});
  const create=useMutation({mutationFn:async (request:{id:string;quantity:number})=>{
    const {error}=await supabase.rpc('license_proposals',{p_action:'create',p_organization_id:organizationId,p_request_id:request.id,p_quantity:request.quantity});
    if(error)throw error;
  },onSuccess:()=>{setAttempt(null);setQuantity('');void client.invalidateQueries({queryKey:key});}});
  const accept=useMutation({mutationFn:async (id:string)=>{
    const {error}=await supabase.rpc('license_proposals',{p_action:'accept',p_organization_id:organizationId,p_proposal_id:id});
    if(error)throw error;
  },onSuccess:()=>{setSelected(null);setConfirmed(false);void client.invalidateQueries({queryKey:key});},onError:()=>{void client.invalidateQueries({queryKey:key});}});
  const amount=Number(quantity);
  const valid=/^\d+$/.test(quantity)&&Number.isSafeInteger(amount)&&amount>=1&&amount<=1000000;
  return <Card><CardHeader><CardTitle className="text-base">Propostas de licenças pré-pagas</CardTitle><CardDescription>Cadastre uma proposta de licenças para esta organização. {notice}</CardDescription></CardHeader><CardContent className="space-y-5">
    {list.isLoading?<p role="status" className="text-sm">Carregando propostas...</p>:list.error?<div className="space-y-2"><p role="alert" className="text-sm text-destructive">Não foi possível carregar as propostas. Verifique seu acesso de proprietário ou administrador e tente novamente.</p><Button variant="outline" onClick={()=>void list.refetch()}>Tentar novamente</Button></div>:<>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!valid||create.isPending)return;const request=attempt||{id:crypto.randomUUID(),quantity:amount};setAttempt(request);create.mutate(request);}}>
        <div className="space-y-2"><Label htmlFor="license-quantity">Quantidade de licenças</Label><input id="license-quantity" type="number" min="1" max="1000000" step="1" required value={quantity} disabled={Boolean(attempt)||create.isPending} onChange={e=>setQuantity(e.target.value)} className="h-10 w-full max-w-xs rounded-md border bg-background px-3 text-sm"/></div>
        <p className="text-sm">Valor por licença: {money(699)} · Total mensal estimado: {valid?money(amount*699):'Informe a quantidade'}</p>
        {create.error&&<p role="alert" className="text-sm text-destructive">Não foi possível confirmar o cadastro. Tente novamente com a mesma quantidade para evitar duplicidade.</p>}
        <Button disabled={!valid||create.isPending}>{create.isPending?'Registrando...':attempt?'Tentar cadastrar novamente':'Cadastrar proposta'}</Button>
      </form>
      <div className="space-y-3" aria-label="Propostas registradas">{list.data?.length?list.data.map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm"><div><strong>{p.quantity} licença(s) · {labels[p.status] || 'Situação desconhecida'}</strong><p className="text-muted-foreground">{money(p.unit_price_cents)} por licença · {money(p.monthly_total_cents)} por mês</p></div>{p.status==='proposed'&&<Button variant="outline" size="sm" onClick={()=>{accept.reset();setConfirmed(false);setSelected(p);}}>Revisar proposta</Button>}</div>):<p className="text-sm text-muted-foreground">Nenhuma proposta registrada.</p>}<p className="text-xs text-muted-foreground">São exibidas as 100 propostas mais recentes.</p></div>
    </>}
    <Dialog open={Boolean(selected)} onOpenChange={open=>{if(!open&&!accept.isPending){setSelected(null);setConfirmed(false);}}}><DialogContent><DialogHeader><DialogTitle>Aceitar proposta</DialogTitle><DialogDescription>{notice}</DialogDescription></DialogHeader>{selected&&<form className="space-y-4" onSubmit={e=>{e.preventDefault();if(confirmed&&!accept.isPending)accept.mutate(selected.id);}}><p className="text-sm">{selected.quantity} licença(s) · {money(selected.unit_price_cents)} por licença · {money(selected.monthly_total_cents)} por mês</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1"/>Confirmo o aceite desta proposta em nome da organização.</label>{accept.error&&<p role="alert" className="text-sm text-destructive">Não foi possível confirmar o aceite. Atualize a lista ou tente novamente.</p>}<Button disabled={!confirmed||accept.isPending}>{accept.isPending?'Registrando...':'Confirmar aceite da proposta'}</Button></form>}</DialogContent></Dialog>
  </CardContent></Card>;
}
