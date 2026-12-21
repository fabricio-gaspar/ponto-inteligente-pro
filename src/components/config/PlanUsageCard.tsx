import { useQuery } from '@tanstack/react-query';
import { UsersRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { money } from '@/services/master/masterApi';

interface Usage { active_count: number; unit_cents: number | null; estimated_cents: number | null }
interface Props {
  organizationId: string;
  fallbackPlan: string;
  fallbackMonthly: number | null;
  status: string;
  employees: number;
  companies: number;
  limit: number | null;
  enforced: boolean;
}

export function PlanUsageCard({ organizationId, fallbackPlan, fallbackMonthly, status, employees, companies, limit, enforced }: Props) {
  const usage = useQuery({
    queryKey: ['client-plan-usage', organizationId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('client_plan_usage' as never, { p_org_id: organizationId } as never);
      if (error) throw new Error(error.message);
      return data as Usage;
    },
    refetchInterval: 60000,
  });
  const hasUnitPrice = typeof usage.data?.unit_cents === 'number';
  const estimated = hasUnitPrice ? usage.data?.estimated_cents : fallbackMonthly;
  return <div className="grid gap-4 md:grid-cols-3">
    <Card><CardHeader className="pb-2"><CardDescription>Plano</CardDescription><CardTitle className="text-xl">{usage.isLoading ? 'Carregando...' : usage.error ? 'Indisponível' : hasUnitPrice ? 'WF Ponto' : fallbackPlan}</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{status}</CardContent></Card>
    <Card><CardHeader className="pb-2"><CardDescription>{hasUnitPrice ? 'Estimativa mensal' : 'Valor mensal'}</CardDescription><CardTitle className="text-xl">{usage.isLoading ? 'Carregando...' : usage.error ? 'Indisponível' : money(estimated)}</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{usage.error ? 'Não foi possível consultar o valor.' : hasUnitPrice ? `${money(usage.data?.unit_cents)} por funcionário ativo` : 'Condição comercial registrada'}</CardContent></Card>
    <Card><CardHeader className="pb-2"><CardDescription>Funcionários ativos</CardDescription><CardTitle className="flex items-center gap-2 text-xl"><UsersRound className="h-5 w-5"/>{usage.data?.active_count ?? employees}{enforced && limit != null ? ` / ${limit}` : ''}</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{companies} empresa(s) vinculada(s)</CardContent></Card>
  </div>;
}
