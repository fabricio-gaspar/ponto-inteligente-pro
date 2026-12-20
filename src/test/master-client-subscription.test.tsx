import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MinhaAssinatura from '@/pages/config/MinhaAssinatura';

const mock=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/components/layout',()=>({AppLayout:({children}:{children:React.ReactNode})=><main>{children}</main>}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'user-a'}})}));
vi.mock('@/contexts/OrganizationContext',()=>({useOrganization:()=>({activeOrganizationId:'empresa-teste'})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));

function renderPage(){
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  return render(<QueryClientProvider client={client}><MinhaAssinatura/></QueryClientProvider>);
}
const summary={organization_name:'Empresa Teste',plan:'trial',status:'active',employee_limit:20,trial_ends_at:null,current_period_ends_at:null,employees:2,companies:1,commercial_plan:null,monthly_cents:null,invoices:[],requests:[],
  contracts:[{id:'versao-1',title:'Contrato de teste',version:1,status:'offered',accepted_at:null}],
  tickets:[{id:'chamado-1',subject:'Preciso de ajuda',status:'open',updated_at:'2026-12-01'}]};
beforeEach(()=>{mock.rpc.mockReset();mock.rpc.mockImplementation(async(_name,args)=>{
  if(_name==='license_proposals'&&args.p_action==='list')return {data:[],error:null};
  if(args.p_action==='summary')return {data:summary,error:null};
  if(args.p_action==='contract')return {data:{...summary.contracts[0],content:'Conteúdo contratual que deve ser lido.',content_hash:'abc123'},error:null};
  if(args.p_action==='tickets.thread')return {data:{...summary.tickets[0],description:'Dúvida sobre a conta.',messages:[{id:'mensagem',content:'Resposta da equipe',author:'Equipe WF Digital',created_at:'2026-12-01'}]},error:null};
  return {data:{id:'registrado'},error:null};
});});
afterEach(cleanup);

it('exige leitura e confirmação explícita antes do aceite do contrato',async()=>{
  renderPage();
  fireEvent.click(await screen.findByRole('button',{name:'Ler contrato'}));
  const dialog=await screen.findByRole('dialog');
  expect(await within(dialog).findByText('Conteúdo contratual que deve ser lido.')).toBeInTheDocument();
  const button=within(dialog).getByRole('button',{name:'Confirmar aceite'});
  expect(button).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('client_subscription',expect.objectContaining({p_action:'accept_contract',p_organization_id:'empresa-teste',p_payload:expect.objectContaining({version_id:'versao-1',confirmed:true,request_id:expect.any(String)})})));
});

it('permite acompanhar e responder um chamado da organização',async()=>{
  renderPage();
  fireEvent.click(await screen.findByRole('button',{name:'Acompanhar'}));
  const dialog=await screen.findByRole('dialog');
  expect(await within(dialog).findByText('Resposta da equipe')).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText('Sua resposta'),{target:{value:'Obrigado pelo retorno.'}});
  fireEvent.click(within(dialog).getByRole('button',{name:'Enviar resposta'}));
  await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('client_subscription',expect.objectContaining({p_action:'tickets.reply',p_organization_id:'empresa-teste',p_payload:expect.objectContaining({ticket_id:'chamado-1',content:'Obrigado pelo retorno.',request_id:expect.any(String)})})));
});

it('apresenta o cadastro de propostas no painel da organização',async()=>{
  renderPage();
  expect(await screen.findByText('Propostas de licenças pré-pagas')).toBeInTheDocument();
  expect(await screen.findByText('Nenhuma proposta registrada.')).toBeInTheDocument();
  expect(mock.rpc).toHaveBeenCalledWith('license_proposals',{p_action:'list',p_organization_id:'empresa-teste'});
});
