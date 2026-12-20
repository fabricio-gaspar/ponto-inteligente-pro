import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Terminal from '@/pages/Terminal';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mocks=vi.hoisted(()=>({invoke:vi.fn(),getSession:vi.fn(),signOut:vi.fn(),mode:false}));
vi.mock('@/services/terminalClient',()=>({terminalClient:{functions:{invoke:mocks.invoke}}}));
vi.mock('@/services/terminalMode',()=>({isTerminalMode:()=>mocks.mode,setTerminalMode:(value:boolean)=>{mocks.mode=value;}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:mocks.getSession,signOut:mocks.signOut}}}));
vi.mock('@/components/kiosk/FacialIdentification',()=>({FacialIdentification:({onIdentified}:{onIdentified:(person:unknown)=>void})=><button onClick={()=>onIdentified({employeeId:'10000000-0000-4000-8000-000000000002',employeeName:'Fabrício Gaspar',companyId:'company'})}>Simular identificação</button>}));
vi.mock('@/components/kiosk/BiometricLiveness',()=>({BiometricLiveness:({onVerified,onRetryIdentification}:{onVerified:(session:string,scores:object,frame:string)=>void;onRetryIdentification?:()=>void})=><><button onClick={()=>onVerified('10000000-0000-4000-8000-000000000003',{},'image')}>Simular validação</button>{onRetryIdentification&&<button onClick={onRetryIdentification}>Simular nova tentativa</button>}</>}));
vi.mock('@/components/kiosk/KioskBiometricConsent',()=>({KioskBiometricConsent:({organizationSlug,companyId,onCancel,onComplete}:{organizationSlug:string;companyId:string;onCancel:()=>void;onComplete:()=>void})=><div><p>Autorização de {organizationSlug} / {companyId}</p><button onClick={onCancel}>Cancelar autorização</button><button onClick={onComplete}>Concluir autorização simulada</button></div>}));
const config={organizationId:'10000000-0000-4000-8000-000000000001',companyId:'company',organizationName:'ANJOLAV',companyName:'São Roque',timezone:'America/Sao_Paulo',registrationRequired:false,biometricsRequired:true,locationRequired:false,fullscreenAuto:false,soundEnabled:false,autoReturn:true,returnSeconds:5};
const renderTerminal=(path='/terminal')=>render(<MemoryRouter initialEntries={[path]}><Terminal/></MemoryRouter>);
const ok=(data:unknown)=>({data,error:null});
const fail=(status:number,code?:string)=>({data:null,error:{context:new Response(JSON.stringify({error:'Erro de teste',code}),{status})}});
beforeEach(()=>{mocks.mode=false;mocks.invoke.mockReset();mocks.getSession.mockReset();mocks.signOut.mockReset();sessionStorage.clear();Object.defineProperty(navigator,'onLine',{configurable:true,value:true});Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop:vi.fn()}]})}});});
afterEach(()=>{cleanup();sessionStorage.clear();});
it('recusa usar um aparelho vinculado ao abrir o endereço de outra empresa',async()=>{
  mocks.invoke.mockResolvedValue(ok({...config,organizationSlug:'empresa-a'}));
  render(<MemoryRouter initialEntries={['/quiosque/empresa-b']}><Routes><Route path="/quiosque/:slug" element={<Terminal/>}/></Routes></MemoryRouter>);
  expect(await screen.findByText('Endereço indisponível')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Bater ponto'})).not.toBeInTheDocument();
});
it('orienta a procurar o administrador quando biometria está desativada',async()=>{
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,organizationSlug:'empresa-a',registrationRequired:true});
    if(name==='kiosk-directory')return ok({employees:[{id:'employee',nome:'Teste',empresa_id:'company',facial_enabled:false,biometric_requested:true}]});
    return ok({});
  });
  renderTerminal(); fireEvent.change(await screen.findByLabelText('Matrícula'),{target:{value:'9001'}});
  fireEvent.click(screen.getByRole('button',{name:'Continuar'}));
  expect(await screen.findByText('A biometria ainda não está habilitada. Procure o administrador da empresa.')).toBeInTheDocument();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});
it('envia o identificador da empresa junto ao código de vinculação',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:null}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(mocks.invoke.mock.calls.some(call=>call[1].body.action==='pair')?ok({...config,organizationSlug:'empresa-a'}):fail(401)):ok({paired:true}));
  render(<MemoryRouter initialEntries={['/quiosque/empresa-a']}><Routes><Route path="/quiosque/:slug" element={<Terminal/>}/></Routes></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Código de vinculação'),{target:{value:'1234'}});
  fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('button',{name:'Bater ponto'})).toBeInTheDocument();
  expect(mocks.invoke.mock.calls.find(call=>call[1].body.action==='pair')?.[1].body).toMatchObject({slug:'empresa-a'});
});
it('vincula o aparelho e encerra a sessão administrativa local',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:{}}});mocks.signOut.mockResolvedValue({error:null});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(mocks.mode?ok(config):mocks.invoke.mock.calls.filter(call=>call[1].body.action==='pair').length?ok(config):fail(401)):ok({paired:true}));
  renderTerminal();fireEvent.change(await screen.findByLabelText('Código de vinculação'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('button',{name:'Bater ponto'})).toBeInTheDocument();expect(mocks.signOut).toHaveBeenCalledWith({scope:'local'});expect(mocks.mode).toBe(true);
});
it('só mostra o nome depois da validação e recupera tentativa de registro sem duplicar',async()=>{
  let attempts=0;
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,autoReturn:false});
    if(name==='record-punch'){attempts++;return attempts===1?fail(503):ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});}
    if(name==='kiosk-terminal'&&body.action==='today')return ok({items:[{id:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'}]});
    return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));fireEvent.click(await screen.findByText('Simular identificação'));
  expect(screen.queryByText(/Fabrício/)).not.toBeInTheDocument();fireEvent.click(screen.getByText('Simular validação'));
  fireEvent.click(await screen.findByRole('button',{name:'Verificar novamente'}));
  expect(await screen.findByText('Olá, Fabrício!')).toBeInTheDocument();expect(screen.getByText(/Número: 123/)).toBeInTheDocument();expect(screen.queryByText('A tela retorna ao início automaticamente.')).not.toBeInTheDocument();
  await waitFor(()=>expect(mocks.invoke.mock.calls.filter(call=>call[0]==='record-punch')).toHaveLength(2));
  const calls=mocks.invoke.mock.calls.filter(call=>call[0]==='record-punch');expect(calls[0][1].body).toMatchObject({type:'AUTO',source:'kiosk',biometricSessionId:'10000000-0000-4000-8000-000000000003'});expect(calls[1][1].body.idempotencyKey).toBe(calls[0][1].body.idempotencyKey);fireEvent.click(screen.getByRole('button',{name:'Concluir'}));expect(screen.queryByText('Olá, Fabrício!')).not.toBeInTheDocument();
});

it('explica a localização negada antes da biometria e fecha a câmera',async()=>{
  const stop=vi.fn();
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop}]})}});
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn((_ok,fail)=>fail({code:1}))}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok({...config,locationRequired:true}):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));
  expect(await screen.findByText(/Permita a localização para este site no Safari/)).toBeInTheDocument();
  expect(stop).toHaveBeenCalled();expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch'||call[0]==='biometric-session')).toBe(false);
});
it('testa a identificação facial sem localização e sem registrar ponto',async()=>{
  const location=vi.fn();Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:location}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok({...config,locationRequired:true}):ok({}));
  renderTerminal('/terminal?teste=1');
  fireEvent.click(await screen.findByRole('button',{name:'Iniciar teste facial'}));fireEvent.click(await screen.findByText('Simular identificação'));
  expect(screen.queryByText(/Fabrício/)).not.toBeInTheDocument();fireEvent.click(screen.getByText('Simular validação'));
  expect(await screen.findByText('Identificação confirmada')).toBeInTheDocument();expect(screen.getByText('Nenhum ponto foi registrado neste teste.')).toBeInTheDocument();
  expect(location).not.toHaveBeenCalled();expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});
it('envia a localização obtida antes da captura para uma marcação real',async()=>{
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn(okay=>okay({coords:{latitude:-23.5,longitude:-47.1}}))}});
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,locationRequired:true});
    if(name==='record-punch')return ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});
    if(name==='kiosk-terminal'&&body.action==='today')return ok({items:[]});return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  expect(await screen.findByText('Olá, Fabrício!')).toBeInTheDocument();
  const call=mocks.invoke.mock.calls.find(item=>item[0]==='record-punch');expect(call?.[1].body).toMatchObject({latitude:-23.5,longitude:-47.1});
});
it('não reenvia uma marcação pendente dentro do modo de teste',async()=>{
  sessionStorage.setItem('ponto:terminal-pending',JSON.stringify({organizationId:config.organizationId,employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'}));
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal('/terminal?teste=1');
  expect(await screen.findByText('Confirmação pendente')).toBeInTheDocument();
  expect(screen.getByRole('link',{name:'Voltar ao quiosque para conferir a marcação pendente'})).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Verificar novamente'})).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});

it('reabre a identificação sem preservar a pessoa anterior após falha facial',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular nova tentativa'));
  expect(await screen.findByText('Simular identificação')).toBeInTheDocument();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});

it('mantém a tela inicial e o botão de ponto durante a captura',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));
  expect(await screen.findByText('Simular identificação')).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Olá!'})).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Bater ponto'})).toBeDisabled();
});
it('exibe o histórico mínimo recebido do servidor',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):body.action==='history'?ok({items:[{name:'Pessoa Teste',timestamp:'2026-12-16T12:00:00Z',type:'INICIO_INTERVALO'}]}):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Histórico'}));
  expect(await screen.findByText('Pessoa Teste')).toBeInTheDocument();expect(screen.getByText(/Início do intervalo/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Fechar histórico'}));expect(screen.queryByText('Pessoa Teste')).not.toBeInTheDocument();
});

it('informa quando o histórico não puder ser consultado',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):fail(503));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Histórico'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o histórico.');
  expect(screen.queryByText('Nenhuma marcação hoje.')).not.toBeInTheDocument();
});
it('usa o relógio fornecido pelo servidor para iniciar uma marcação',async()=>{
  const serverTime=new Date(Date.now()-3_600_000).toISOString();
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,serverTime,autoReturn:false});
    if(name==='record-punch')return ok({punch:{punchId:'punch',timestamp:serverTime,type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});
    if(name==='kiosk-terminal'&&body.action==='today')return ok({items:[]});return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  await screen.findByText('Olá, Fabrício!');
  const captured=mocks.invoke.mock.calls.find(call=>call[0]==='record-punch')?.[1].body.capturedAt;
  expect(Math.abs(Date.parse(captured)-Date.parse(serverTime))).toBeLessThan(5000);
});
it('mantém o histórico oculto até o clique e permite fechá-lo pelo mesmo botão',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):body.action==='history'?ok({items:[{name:'Pessoa Teste',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'}]}):ok({}));
  renderTerminal();
  const button=await screen.findByRole('button',{name:'Histórico'});
  expect(button).toHaveAttribute('aria-expanded','false');
  expect(screen.queryByRole('region',{name:'Histórico do dia'})).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='history')).toBe(false);
  fireEvent.click(button);expect(await screen.findByText('Pessoa Teste')).toBeInTheDocument();
  expect(button).toHaveAttribute('aria-expanded','true');fireEvent.click(button);
  expect(screen.queryByText('Pessoa Teste')).not.toBeInTheDocument();expect(button).toHaveAttribute('aria-expanded','false');
});
it('exibe o comprovante após a batida sem abrir o histórico automaticamente',async()=>{
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,autoReturn:false});
    if(name==='record-punch')return ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});
    return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  expect(await screen.findByText(/Número: 123/)).toBeInTheDocument();
  expect(screen.queryByRole('region',{name:'Histórico do dia'})).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Marcações da jornada')).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='history'||call[1].body.action==='today')).toBe(false);
});
