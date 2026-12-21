import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Master from '@/pages/master/Master';

const mock=vi.hoisted(()=>({user:{id:'test-user'},rpc:vi.fn()}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:mock.user,loading:false,signOut:vi.fn()})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc,functions:{invoke:vi.fn()}}}));

function openMaster() {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/master']}><Routes>
    <Route path="/master/*" element={<Master/>}/><Route path="/master/login" element={<p>Entrar no Master</p>}/>
  </Routes></MemoryRouter></QueryClientProvider>);
}
beforeEach(()=>{mock.user={id:'test-user'};mock.rpc.mockReset();});
afterEach(cleanup);

it('não abre o painel quando a conta não possui autorização Master',async()=>{
  mock.rpc.mockResolvedValue({data:null,error:{message:'Acesso ao Painel Master não autorizado.'}});
  openMaster();
  expect(await screen.findByRole('heading',{name:'Acesso Master indisponível'})).toBeInTheDocument();
  expect(screen.queryByRole('navigation',{name:'Navegação do Painel Master'})).not.toBeInTheDocument();
});

it('mostra apenas módulos permitidos para um perfil de leitura',async()=>{
  mock.rpc.mockImplementation(async(_name,args)=>{
    if(args.p_action==='session')return {data:{user_id:'test-user',name:'Usuário Teste',role:'viewer',permissions:['dashboard.read','customers.read','plans.read']},error:null};
    if(args.p_action==='dashboard')return {data:{organizations:0,active_organizations:0,active_subscriptions:0,trial_organizations:0,past_due_organizations:0,cancelled_subscriptions:0,companies:0,active_employees:0,kiosks:0,mrr_cents:null,receivable_cents:null,unpriced_organizations:0,costs_available:false},error:null};
    return {data:{items:[],total:0,limit:5,offset:0},error:null};
  });
  openMaster();
  expect(await screen.findByRole('heading',{name:'Olá, Usuário.'})).toBeInTheDocument();
  expect(screen.getByRole('link',{name:'Clientes'})).toBeInTheDocument();
  expect(screen.queryByRole('link',{name:'Financeiro'})).not.toBeInTheDocument();
  expect(screen.queryByRole('link',{name:'Equipe'})).not.toBeInTheDocument();
  const revenue=screen.getByText('Receita mensal estimada').closest('section');
  const receivable=screen.getByText('A receber').closest('section');
  expect(revenue).not.toBeNull();
  expect(receivable).not.toBeNull();
  expect(within(revenue!).getByText('Restrito')).toBeInTheDocument();
  expect(within(receivable!).getByText('Restrito')).toBeInTheDocument();
});
