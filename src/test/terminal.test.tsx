import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Terminal from '@/pages/Terminal';

const mocks=vi.hoisted(()=>({invoke:vi.fn(),getSession:vi.fn(),signOut:vi.fn(),mode:false}));
vi.mock('@/services/terminalClient',()=>({terminalClient:{functions:{invoke:mocks.invoke}}}));
vi.mock('@/services/terminalMode',()=>({isTerminalMode:()=>mocks.mode,setTerminalMode:(value:boolean)=>{mocks.mode=value;}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:mocks.getSession,signOut:mocks.signOut}}}));
vi.mock('@/components/kiosk/FacialIdentification',()=>({FacialIdentification:({onIdentified}:{onIdentified:(person:unknown)=>void})=><button onClick={()=>onIdentified({employeeId:'10000000-0000-4000-8000-000000000002',employeeName:'Fabrício Gaspar',companyId:'company'})}>Simular identificação</button>}));
vi.mock('@/components/kiosk/BiometricLiveness',()=>({BiometricLiveness:({onVerified}:{onVerified:(session:string,scores:object,frame:string)=>void})=><button onClick={()=>onVerified('10000000-0000-4000-8000-000000000003',{},'image')}>Simular validação</button>}));
const config={organizationId:'10000000-0000-4000-8000-000000000001',companyId:'company',organizationName:'ANJOLAV',companyName:'São Roque',timezone:'America/Sao_Paulo',registrationRequired:false,biometricsRequired:true,locationRequired:false,fullscreenAuto:false,soundEnabled:false,autoReturn:true,returnSeconds:5};
const ok=(data:unknown)=>({data,error:null});
const fail=(status:number,code?:string)=>({data:null,error:{context:new Response(JSON.stringify({error:'Erro de teste',code}),{status})}});
beforeEach(()=>{mocks.mode=false;mocks.invoke.mockReset();mocks.getSession.mockReset();mocks.signOut.mockReset();sessionStorage.clear();Object.defineProperty(navigator,'onLine',{configurable:true,value:true});Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop:vi.fn()}]})}});});
afterEach(()=>{cleanup();sessionStorage.clear();});
it('vincula o aparelho e encerra a sessão administrativa local',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:{}}});mocks.signOut.mockResolvedValue({error:null});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(mocks.mode?ok(config):mocks.invoke.mock.calls.filter(call=>call[1].body.action==='pair').length?ok(config):fail(401)):ok({paired:true}));
  render(<Terminal/>);fireEvent.change(await screen.findByLabelText('Código de vinculação'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('button',{name:'Registrar ponto'})).toBeInTheDocument();expect(mocks.signOut).toHaveBeenCalledWith({scope:'local'});expect(mocks.mode).toBe(true);
});
it('só mostra o nome depois da validação e recupera tentativa de registro sem duplicar',async()=>{
  let attempts=0;
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,autoReturn:false});
    if(name==='record-punch'){attempts++;return attempts===1?fail(503):ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});}
    if(name==='kiosk-terminal'&&body.action==='today')return ok({items:[{id:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'}]});
    return ok({});
  });
  render(<Terminal/>);fireEvent.click(await screen.findByRole('button',{name:'Registrar ponto'}));fireEvent.click(await screen.findByText('Simular identificação'));
  expect(screen.queryByText(/Fabrício/)).not.toBeInTheDocument();fireEvent.click(screen.getByText('Simular validação'));
  fireEvent.click(await screen.findByRole('button',{name:'Verificar novamente'}));
  expect(await screen.findByText('Olá, Fabrício!')).toBeInTheDocument();expect(screen.getByText(/Número: 123/)).toBeInTheDocument();expect(screen.queryByText('A tela retorna ao início automaticamente.')).not.toBeInTheDocument();
  await waitFor(()=>expect(mocks.invoke.mock.calls.filter(call=>call[0]==='record-punch')).toHaveLength(2));
  const calls=mocks.invoke.mock.calls.filter(call=>call[0]==='record-punch');expect(calls[0][1].body).toMatchObject({type:'AUTO',source:'kiosk',biometricSessionId:'10000000-0000-4000-8000-000000000003'});expect(calls[1][1].body.idempotencyKey).toBe(calls[0][1].body.idempotencyKey);fireEvent.click(screen.getByRole('button',{name:'Concluir'}));expect(screen.queryByText('Olá, Fabrício!')).not.toBeInTheDocument();
});
