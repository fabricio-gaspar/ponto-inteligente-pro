import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LicenseProposals } from '@/components/config/LicenseProposals';

const mock=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'user-a'}})}));
const item={id:'proposal-1',quantity:3,unit_price_cents:699,monthly_total_cents:2097,status:'proposed'};
let proposals:typeof item[];
function view(org='org-a') {
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
  return render(<QueryClientProvider client={client}><LicenseProposals key={org} organizationId={org}/></QueryClientProvider>);
}
beforeEach(()=>{proposals=[];mock.rpc.mockReset();mock.rpc.mockImplementation(async (_name,args)=>{
  if(args.p_action==='list')return {data:[...proposals],error:null};
  if(args.p_action==='create'){proposals=[{...item,quantity:args.p_quantity,monthly_total_cents:args.p_quantity*699}];return {data:proposals[0],error:null};}
  if(args.p_action==='accept'){proposals=[{...item,status:'accepted'}];return {data:proposals[0],error:null};}
});});
afterEach(cleanup);

it('cadastra e aceita somente a proposta com confirmação e valores do servidor',async()=>{
  view();
  expect(await screen.findByText('Nenhuma proposta registrada.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Quantidade de licenças'),{target:{value:'3'}});
  expect(screen.getByText(/Total mensal estimado: R\$\s*20,97/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Cadastrar proposta'}));
  await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('license_proposals',expect.objectContaining({p_action:'create',p_organization_id:'org-a',p_quantity:3,p_request_id:expect.any(String)})));
  fireEvent.click(await screen.findByRole('button',{name:'Revisar proposta'}));
  const dialog=screen.getByRole('dialog');
  expect(within(dialog).getByText(/Contrato, pagamento e ativação/)).toBeInTheDocument();
  expect(within(dialog).getByRole('button',{name:'Confirmar aceite da proposta'})).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar aceite da proposta'}));
  await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('license_proposals',{p_action:'accept',p_organization_id:'org-a',p_proposal_id:'proposal-1'}));
  expect(await screen.findByText(/Proposta aceita/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Revisar proposta'})).not.toBeInTheDocument();
});

it('mantém a mesma chave e quantidade ao tentar novamente após falha incerta',async()=>{
  let attempts=0;mock.rpc.mockImplementation(async (_name,args)=>{
    if(args.p_action==='list')return {data:[],error:null};
    attempts++;return attempts===1?{data:null,error:{message:'falha'}}:{data:item,error:null};
  });
  view();await screen.findByText('Nenhuma proposta registrada.');
  fireEvent.change(screen.getByLabelText('Quantidade de licenças'),{target:{value:'3'}});
  fireEvent.click(screen.getByRole('button',{name:'Cadastrar proposta'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('mesma quantidade');
  expect(screen.getByLabelText('Quantidade de licenças')).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Tentar cadastrar novamente'}));
  await waitFor(()=>expect(mock.rpc.mock.calls.filter(c=>c[1].p_action==='create')).toHaveLength(2));
  const calls=mock.rpc.mock.calls.filter(c=>c[1].p_action==='create');expect(calls[0][1]).toEqual(calls[1][1]);
});

it('bloqueia criação quando o servidor nega a listagem',async()=>{
  mock.rpc.mockResolvedValue({data:null,error:{message:'acesso negado'}});
  view();expect(await screen.findByRole('alert')).toHaveTextContent('proprietário ou administrador');
  expect(screen.queryByRole('button',{name:'Cadastrar proposta'})).not.toBeInTheDocument();
});

it('não mantém dados ou formulário de outra organização ao trocar',async()=>{
  mock.rpc.mockImplementation(async (_name,args)=>({data:args.p_organization_id==='org-a'?[item]:[],error:null}));
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const renderOrg=(org:string)=><QueryClientProvider client={client}><LicenseProposals key={org} organizationId={org}/></QueryClientProvider>;
  const {rerender}=render(renderOrg('org-a'));
  expect(await screen.findByText(/3 licença\(s\)/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Quantidade de licenças'),{target:{value:'4'}});
  rerender(renderOrg('org-b'));
  expect(await screen.findByText('Nenhuma proposta registrada.')).toBeInTheDocument();
  expect(screen.queryByText(/3 licença\(s\)/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Quantidade de licenças')).toHaveValue(null);
  expect(mock.rpc).toHaveBeenCalledWith('license_proposals',{p_action:'list',p_organization_id:'org-b'});
});

it('restringe quantidade e identifica propostas canceladas sem ação de aceite',async()=>{
  proposals=[{...item,status:'cancelled'}];view();
  expect(await screen.findByText(/Proposta cancelada/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Revisar proposta'})).not.toBeInTheDocument();
  const input=screen.getByLabelText('Quantidade de licenças');
  const button=screen.getByRole('button',{name:'Cadastrar proposta'});
  for(const value of ['0','1000001','1.5']) {fireEvent.change(input,{target:{value}});expect(button).toBeDisabled();}
});
