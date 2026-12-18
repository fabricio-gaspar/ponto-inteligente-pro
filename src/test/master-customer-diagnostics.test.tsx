import React from 'react';
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CustomerDiagnostics } from '@/pages/master/CustomerDiagnostics';
import type { MasterCustomerDetail, MasterSession } from '@/services/master/masterApi';
const mocks=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc}}));
const customer={id:'cliente-a',subscription_status:'trialing',trial_ends_at:'2026-12-30T02:59:59Z'} as MasterCustomerDetail;
const session={permissions:['*']} as MasterSession;
function show(s=session){return render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><CustomerDiagnostics customer={customer} session={s}/></QueryClientProvider></MemoryRouter>);}
beforeEach(()=>{mocks.rpc.mockReset();mocks.rpc.mockResolvedValue({data:{billing:{total:1,open:1,overdue:1,paid:0,last:{status:'issued',due_on:'2026-12-01',amount_cents:15900}},kiosks:{active:1,without_recent_contact:1,last_seen_at:null},tickets:{open:2}},error:null});});
afterEach(cleanup);
it('apresenta situação financeira e comunicação com dados reais do diagnóstico',async()=>{
 show(); expect(await screen.findByText('1 / 1')).toBeInTheDocument();expect(screen.getByText(/Em aberto ·/)).toHaveTextContent('159,00');expect(screen.getByText(/ausência de fatura não confirma pagamento/)).toBeInTheDocument();
});
it('envia prazo, motivo e versão anterior para verificação no servidor',async()=>{
 show();fireEvent.click(await screen.findByRole('button',{name:'Ajustar prazo da avaliação'}));fireEvent.change(screen.getByLabelText('Avaliação válida até'),{target:{value:'2027-01-15'}});fireEvent.change(screen.getByLabelText('Motivo da alteração'),{target:{value:'Prorrogação acordada'}});fireEvent.click(screen.getByRole('button',{name:'Salvar prazo'}));
 await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('master_adjust_trial',expect.objectContaining({p_organization_id:'cliente-a',p_expected_ends_at:customer.trial_ends_at,p_ends_on:'2027-01-15',p_reason:'Prorrogação acordada'})));
});
it('não apresenta a alteração de avaliação sem as permissões necessárias',async()=>{
 show({permissions:['customers.read']} as MasterSession);await screen.findByText('1 / 1');expect(screen.queryByRole('button',{name:'Ajustar prazo da avaliação'})).not.toBeInTheDocument();
});
