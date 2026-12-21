import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { canMaster, money, parseMoneyToCents, type MasterSession } from '@/services/master/masterApi';

interface SinglePlan {
  unit_cents: number | null;
  effective_on: string | null;
  organizations: number;
  active_employees: number;
}

async function singlePlan(action: 'get' | 'save', cents?: number, expected?: number | null): Promise<SinglePlan> {
  const { data, error } = await supabase.rpc('master_single_plan' as never, {
    p_action: action,
    p_unit_cents: cents ?? null,
    p_expected_cents: expected ?? null,
  } as never);
  if (error) throw new Error(error.message);
  return data as SinglePlan;
}

export function GlobalTariff({ session }: { session: MasterSession }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [expectedPrice, setExpectedPrice] = useState<number | null>(null);
  const plan = useQuery({ queryKey: ['master', 'single-plan'], queryFn: () => singlePlan('get') });
  const save = useMutation({
    mutationFn: () => {
      const cents = parseMoneyToCents(price);
      if (cents === null || cents <= 0 || cents > 1000000) throw new Error('Informe um valor válido.');
      return singlePlan('save', cents, expectedPrice);
    },
    onSuccess: () => {
      toast.success('Valor atualizado para os clientes.');
      setOpen(false);
      void client.invalidateQueries({ queryKey: ['master'] });
    },
    onError: () => { void plan.refetch(); },
  });
  const canEdit = canMaster(session, 'plans.publish') && canMaster(session, 'terms.write') && canMaster(session, 'billing.write');

  return <section className="master-panel master-single-plan" aria-label="Plano WF Ponto">
    <div className="master-single-plan__top">
      <div><h2>Plano WF Ponto</h2><p>Um valor mensal para cada funcionário ativo.</p></div>
      {canEdit && <button type="button" className="master-button master-button--secondary" disabled={!plan.data} onClick={() => {
        setExpectedPrice(plan.data?.unit_cents ?? null);
        setPrice(plan.data?.unit_cents == null ? '6,99' : (plan.data.unit_cents / 100).toFixed(2).replace('.', ','));
        save.reset();
        setOpen(true);
      }}>Alterar valor</button>}
    </div>
    {plan.isLoading ? <p role="status">Carregando plano...</p> : plan.error ?
      <p role="alert">Não foi possível carregar o plano. <button type="button" onClick={() => void plan.refetch()}>Tentar novamente</button></p> : plan.data && <>
      <div className="master-single-plan__price">
        <span>Valor por funcionário</span>
        <strong>{plan.data.unit_cents == null ? 'Não configurado' : money(plan.data.unit_cents)}</strong>
        <small>por mês</small>
      </div>
      <div className="master-single-plan__stats">
        <div><strong>{plan.data.organizations}</strong><span>clientes cadastrados</span></div>
        <div><strong>{plan.data.active_employees}</strong><span>funcionários em assinaturas ativas</span></div>
      </div>
      <p className="master-panel__foot">O valor atualizado será usado nas próximas faturas. As faturas já emitidas mantêm seu valor.</p>
      {canMaster(session, 'billing.read') && <button type="button" className="master-text-link" onClick={() => navigate('/master/financeiro')}>Acompanhar empresas no Financeiro</button>}
    </>}
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) setOpen(value); }}>
      <DialogContent><DialogHeader><DialogTitle>Alterar valor do plano</DialogTitle>
        <DialogDescription>O novo valor será aplicado aos clientes nas próximas faturas.</DialogDescription></DialogHeader>
        <form className="master-form" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
          <label htmlFor="single-plan-price">Valor mensal por funcionário</label>
          <input id="single-plan-price" inputMode="decimal" required value={price} onChange={event => setPrice(event.target.value)} />
          <small>O Financeiro considera os funcionários ativos de cada empresa no momento da emissão.</small>
          {save.error && <p role="alert" className="master-form-error">{save.error.message}</p>}
          <button className="master-button master-button--primary" disabled={save.isPending}>{save.isPending ? 'Salvando...' : 'Salvar valor'}</button>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
