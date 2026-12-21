import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card,CardContent,CardHeader,CardTitle,CardDescription } from '@/components/ui/card';
import { money } from '@/services/master/masterApi';
type Usage={active_count:number;unit_cents:number|null;estimated_cents:number|null;last_invoiced_quantity:number|null};
export function PlanUsageCard({organizationId}:{organizationId:string}){
 const usage=useQuery({queryKey:['client-plan-usage',organizationId],queryFn:async()=>{
  const {data,error}=await supabase.rpc('client_plan_usage' as never,{p_org_id:organizationId} as never);
  if(error)throw new Error(error.message);return data as Usage;
 },refetchInterval:60000});
 return <Card><CardHeader><CardTitle className="text-base">Uso e valor por usuário</CardTitle><CardDescription>Contagem de funcionários ativos da organização.</CardDescription></CardHeader><CardContent className="space-y-2 text-sm">
 {usage.isLoading?<p>Carregando...</p>:usage.error?<p role="alert">Não foi possível consultar o uso.</p>:usage.data&&<>
 <p>Funcionários ativos <strong>{usage.data.active_count}</strong></p>
 <p>Valor por usuário <strong>{usage.data.unit_cents==null?'Não configurado':money(usage.data.unit_cents)}</strong></p>
 <p>Estimativa mensal <strong>{usage.data.estimated_cents==null?'—':money(usage.data.estimated_cents)}</strong></p>
 <p className="text-muted-foreground">A alteração de funcionários atualiza a estimativa. Faturas emitidas permanecem registradas com o valor original.</p>
 </>}</CardContent></Card>;
}
