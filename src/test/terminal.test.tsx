import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Terminal from '@/pages/Terminal';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mocks=vi.hoisted(()=>({invoke:vi.fn(),getSession:vi.fn(),signOut:vi.fn(),createClient:vi.fn(),adminSignIn:vi.fn(),adminSignOut:vi.fn(),stopAutoRefresh:vi.fn(),apiOrigin:'',mode:false}));
vi.mock('@supabase/supabase-js',()=>({createClient:mocks.createClient}));
vi.mock('@/hooks/useTenantBranding',()=>({useTenantBranding:()=>({branding:null})}));
vi.mock('@/services/tenantHostname',async importOriginal=>({...await importOriginal<typeof import('@/services/tenantHostname')>(),terminalApiUrl:()=>mocks.apiOrigin||window.location.origin}));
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
beforeEach(()=>{mocks.mode=false;mocks.apiOrigin='';mocks.invoke.mockReset();mocks.getSession.mockReset();mocks.signOut.mockReset();mocks.createClient.mockReset();mocks.adminSignIn.mockReset();mocks.adminSignOut.mockReset();mocks.stopAutoRefresh.mockReset();mocks.createClient.mockImplementation(()=>({auth:{signInWithPassword:mocks.adminSignIn,signOut:mocks.adminSignOut,stopAutoRefresh:mocks.stopAutoRefresh}}));mocks.adminSignIn.mockResolvedValue({data:{session:{access_token:'synthetic-admin-token'}},error:null});mocks.adminSignOut.mockResolvedValue({error:null});mocks.stopAutoRefresh.mockResolvedValue(undefined);sessionStorage.clear();Object.defineProperty(navigator,'onLine',{configurable:true,value:true});Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop:vi.fn()}]})}});});
afterEach(()=>{cleanup();sessionStorage.clear();});
it('recusa usar um aparelho vinculado ao abrir o endereço de outra empresa',async()=>{
  mocks.invoke.mockResolvedValue(ok({...config,organizationSlug:'empresa-a'}));
  render(<MemoryRouter initialEntries={['/quiosque/empresa-b']}><Routes><Route path="/quiosque/:slug" element={<Terminal/>}/></Routes></MemoryRouter>);
  expect(await screen.findByText('Endereço indisponível')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Bater o ponto'})).not.toBeInTheDocument();
});
it('orienta a procurar o administrador quando biometria está desativada',async()=>{
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,organizationSlug:'empresa-a',registrationRequired:true});
    if(name==='kiosk-directory')return ok({employees:[{id:'employee',nome:'Teste',empresa_id:'company',facial_enabled:false,biometric_requested:true}]});
    return ok({});
  });
  renderTerminal(); fireEvent.change(await screen.findByLabelText('Matrícula'),{target:{value:'9001'}});
  fireEvent.click(screen.getByRole('button',{name:'Bater o ponto'}));
  expect(await screen.findByText('A biometria ainda não está habilitada. Procure o administrador da empresa.')).toBeInTheDocument();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});
it('envia o identificador da empresa junto ao código de vinculação',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:null}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(mocks.invoke.mock.calls.some(call=>call[1].body.action==='pair')?ok({...config,organizationSlug:'empresa-a'}):fail(401,'DEVICE_AUTH_REQUIRED')):ok({paired:true}));
  render(<MemoryRouter initialEntries={['/quiosque/empresa-a']}><Routes><Route path="/quiosque/:slug" element={<Terminal/>}/></Routes></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Código de vinculação'),{target:{value:'1234'}});
  fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('button',{name:'Bater o ponto'})).toBeInTheDocument();
  expect(mocks.invoke.mock.calls.find(call=>call[1].body.action==='pair')?.[1].body).toMatchObject({slug:'empresa-a'});
});
it('vincula o aparelho e encerra a sessão administrativa local',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:{}}});mocks.signOut.mockResolvedValue({error:null});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(mocks.mode?ok(config):mocks.invoke.mock.calls.filter(call=>call[1].body.action==='pair').length?ok(config):fail(401,'DEVICE_AUTH_REQUIRED')):ok({paired:true}));
  renderTerminal();fireEvent.change(await screen.findByLabelText('Código de vinculação'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('button',{name:'Bater o ponto'})).toBeInTheDocument();expect(mocks.signOut).toHaveBeenCalledWith({scope:'local'});expect(mocks.mode).toBe(true);
});
it('limpa um código inválido antes de permitir uma nova tentativa',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:null}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?fail(401,'DEVICE_AUTH_REQUIRED'):{data:null,error:{context:new Response(JSON.stringify({error:'Código inválido ou expirado.'}),{status:400})}});
  renderTerminal();const input=await screen.findByLabelText('Código de vinculação');
  fireEvent.change(input,{target:{value:'12345678'}});fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Confira o código no painel ou gere outro se estiver vencido.');
  expect(input).toHaveValue('');
  fireEvent.change(input,{target:{value:'87654321'}});expect(input).toHaveValue('87654321');
});
it('preserva o código quando ocorre falha temporária de conexão',async()=>{
  mocks.getSession.mockResolvedValue({data:{session:null}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?fail(401,'DEVICE_AUTH_REQUIRED'):fail(503));
  renderTerminal();const input=await screen.findByLabelText('Código de vinculação');
  fireEvent.change(input,{target:{value:'12345678'}});fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Erro de teste');expect(input).toHaveValue('12345678');
});
it('só mostra o nome depois da validação e recupera tentativa de registro sem duplicar',async()=>{
  let attempts=0;
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,autoReturn:false});
    if(name==='record-punch'){attempts++;return attempts===1?fail(503):ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});}
    if(name==='kiosk-terminal'&&body.action==='today')return ok({items:[{id:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'}]});
    return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));fireEvent.click(await screen.findByText('Simular identificação'));
  expect(screen.queryByText(/Fabrício/)).not.toBeInTheDocument();fireEvent.click(screen.getByText('Simular validação'));
  fireEvent.click(await screen.findByRole('button',{name:'Verificar novamente'}));
  expect(await screen.findByRole('heading',{name:'Olá, Fabrício'})).toBeInTheDocument();expect(screen.getByText(/Número: 123/)).toBeInTheDocument();expect(screen.queryByText('A tela retorna ao início automaticamente.')).not.toBeInTheDocument();
  await waitFor(()=>expect(mocks.invoke.mock.calls.filter(call=>call[0]==='record-punch')).toHaveLength(2));
  const calls=mocks.invoke.mock.calls.filter(call=>call[0]==='record-punch');expect(calls[0][1].body).toMatchObject({type:'AUTO',source:'kiosk',biometricSessionId:'10000000-0000-4000-8000-000000000003'});expect(calls[1][1].body.idempotencyKey).toBe(calls[0][1].body.idempotencyKey);fireEvent.click(screen.getByRole('button',{name:'Concluir'}));expect(screen.queryByRole('heading',{name:'Olá, Fabrício'})).not.toBeInTheDocument();
});

it('explica a localização negada antes da biometria e fecha a câmera',async()=>{
  const stop=vi.fn();
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop}]})}});
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:vi.fn((_ok,fail)=>fail({code:1}))}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok({...config,locationRequired:true}):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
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
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  expect(await screen.findByRole('heading',{name:'Olá, Fabrício'})).toBeInTheDocument();
  const call=mocks.invoke.mock.calls.find(item=>item[0]==='record-punch');expect(call?.[1].body).toMatchObject({latitude:-23.5,longitude:-47.1});
});
it('não reenvia uma marcação pendente dentro do modo de teste',async()=>{
  sessionStorage.setItem('ponto:terminal-pending',JSON.stringify({organizationId:config.organizationId,employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'}));
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal('/terminal?teste=1');
  expect(await screen.findByRole('heading',{name:'Confirmação pendente'})).toBeInTheDocument();
  expect(screen.getByRole('link',{name:'Voltar ao quiosque para conferir a marcação pendente'})).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Verificar novamente'})).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});

it('reabre a identificação sem preservar a pessoa anterior após falha facial',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular nova tentativa'));
  expect(await screen.findByText('Simular identificação')).toBeInTheDocument();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});

it('mantém a tela inicial e o botão de ponto durante a captura',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
  expect(await screen.findByText('Simular identificação')).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Olá, colaborador'})).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Bater o ponto'})).toBeDisabled();
});
it.each(['identificação','validação'])('encerra a câmera após 30 segundos sem concluir a %s',async(stage)=>{
  const stop=vi.fn();
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue({getTracks:()=>[{stop}]})}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();const button=await screen.findByRole('button',{name:'Bater o ponto'});
  vi.useFakeTimers();
  try {
    await act(async()=>{fireEvent.click(button);await Promise.resolve();});
    expect(screen.getByText('Simular identificação')).toBeInTheDocument();
    if(stage==='validação')fireEvent.click(screen.getByText('Simular identificação'));
    await act(async()=>{await vi.advanceTimersByTimeAsync(30_000);});
    expect(screen.getByText(/captura facial demorou mais que o esperado/i)).toBeInTheDocument();
    expect(stop).toHaveBeenCalled();
    expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
  } finally {vi.useRealTimers();}
});
it('não interrompe a confirmação de uma marcação já enviada pelo prazo da câmera',async()=>{
  let finish:((value:unknown)=>void)|undefined;
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok(config);
    if(name==='record-punch')return new Promise(resolve=>{finish=resolve;});
    return ok({});
  });
  renderTerminal();const button=await screen.findByRole('button',{name:'Bater o ponto'});
  vi.useFakeTimers();
  try {
    await act(async()=>{fireEvent.click(button);await Promise.resolve();});
    fireEvent.click(screen.getByText('Simular identificação'));
    await act(async()=>{fireEvent.click(screen.getByText('Simular validação'));await Promise.resolve();});
    await act(async()=>{await vi.advanceTimersByTimeAsync(31_000);});
    expect(screen.queryByText(/captura facial demorou mais que o esperado/i)).not.toBeInTheDocument();
    await act(async()=>{finish?.(ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'}}));await Promise.resolve();});
    expect(screen.getByRole('heading',{name:'Olá, Fabrício'})).toBeInTheDocument();
  } finally {vi.useRealTimers();}
});
it('informa que o histórico não está disponível e não consulta dados de outros funcionários',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();
  fireEvent.click(await screen.findByRole('button',{name:'Registros'}));
  expect(screen.getByText(/consulta de registros está indisponível/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Histórico'})).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='history')).toBe(false);
});
it('usa o relógio fornecido pelo servidor para iniciar uma marcação',async()=>{
  const serverTime=new Date(Date.now()-3_600_000).toISOString();
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,serverTime,autoReturn:false});
    if(name==='record-punch')return ok({punch:{punchId:'punch',timestamp:serverTime,type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});
    if(name==='kiosk-terminal'&&body.action==='today')return ok({items:[]});return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  await screen.findByRole('heading',{name:'Olá, Fabrício'});
  const captured=mocks.invoke.mock.calls.find(call=>call[0]==='record-punch')?.[1].body.capturedAt;
  expect(Math.abs(Date.parse(captured)-Date.parse(serverTime))).toBeLessThan(5000);
});
it('exibe o comprovante após a batida sem abrir o histórico automaticamente',async()=>{
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return ok({...config,autoReturn:false});
    if(name==='record-punch')return ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}});
    return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  expect(await screen.findByText(/Número: 123/)).toBeInTheDocument();
  expect(screen.queryByRole('region',{name:'Histórico do dia'})).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Marcações da jornada')).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='history'||call[1].body.action==='today')).toBe(false);
});
it('informa indisponibilidade de um dispositivo vinculado sem solicitar novo código',async()=>{
  mocks.mode=true;mocks.invoke.mockResolvedValue(fail(503));
  renderTerminal();
  expect(await screen.findByRole('heading',{name:'Terminal indisponível'})).toBeInTheDocument();
  expect(screen.queryByLabelText('Código de vinculação')).not.toBeInTheDocument();
});
it('não inicia duas capturas ao pressionar o botão repetidamente',async()=>{
  let finishCamera: ((stream:MediaStream)=>void)|undefined;
  const media=vi.fn().mockImplementation(()=>new Promise<MediaStream>(resolve=>{finishCamera=resolve;}));
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:media}});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();const button=await screen.findByRole('button',{name:'Bater o ponto'});
  fireEvent.click(button);fireEvent.click(button);expect(media).toHaveBeenCalledTimes(1);
  finishCamera?.({getTracks:()=>[{stop:vi.fn()}]} as unknown as MediaStream);
  expect(await screen.findByText('Simular identificação')).toBeInTheDocument();
});
it('informa quando o serviço deixa de responder e volta a confirmar a conexão',async()=>{
  let available=true;
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(available?ok(config):fail(503)):ok({}));
  renderTerminal();expect(await screen.findByText('Online')).toBeInTheDocument();
  available=false;fireEvent(window,new Event('online'));
  expect(await screen.findByText('Serviço indisponível')).toBeInTheDocument();
  available=true;fireEvent(window,new Event('online'));
  expect(await screen.findByText('Online')).toBeInTheDocument();
});
it('aplica a preferência escura já salva para a organização deste aparelho',async()=>{
  const key=`pontowebpro_aparencia_config:${config.organizationId}`;
  localStorage.setItem(key,JSON.stringify({darkMode:true,primaryColor:'210 10% 26%',fontSize:'medium'}));
  try {
    mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
    const view=renderTerminal();await screen.findByRole('button',{name:'Bater o ponto'});
    await waitFor(()=>expect(view.container.querySelector('.kiosk-presentation--dark')).toBeInTheDocument());
  } finally {localStorage.removeItem(key);}
});
it('permite alternar o tema neste aparelho e mantém a preferência por organização',async()=>{
  const key=`wfponto:kiosk-theme:${config.organizationId}`;localStorage.removeItem(key);
  try {
    mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
    const view=renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Menu'}));fireEvent.click(screen.getByRole('button',{name:'Ativar modo escuro'}));
    expect(view.container.querySelector('.kiosk-presentation--dark')).toBeInTheDocument();
    expect(localStorage.getItem(key)).toBe('dark');
    fireEvent.click(screen.getByRole('button',{name:'Ativar modo claro'}));
    expect(view.container.querySelector('.kiosk-presentation--dark')).not.toBeInTheDocument();expect(localStorage.getItem(key)).toBe('light');
  } finally {localStorage.removeItem(key);}
});

it('deixa de informar online quando a verificação do serviço excede o prazo',async()=>{
  vi.useFakeTimers();let count=0;
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(++count===1?ok(config):new Promise(()=>{})):ok({}));
  try {
    await act(async()=>{renderTerminal();await Promise.resolve();});
    expect(screen.getByText('Online')).toBeInTheDocument();
    fireEvent(window,new Event('online'));
    await act(async()=>{await vi.advanceTimersByTimeAsync(8001);});
    expect(screen.getByText('Serviço indisponível')).toBeInTheDocument();
  } finally {vi.useRealTimers();}
});

it('mantém a verificação pendente ao reconectar um aparelho vinculado',async()=>{
  mocks.mode=true;let attempts=0;
  sessionStorage.setItem('ponto:terminal-pending',JSON.stringify({organizationId:config.organizationId,employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'}));
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?(++attempts===1?fail(503):ok(config)):ok({}));
  renderTerminal();await screen.findByRole('heading',{name:'Terminal indisponível'});
  fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
  expect(await screen.findByRole('heading',{name:'Confirmação pendente'})).toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});

it('abre a confirmação administrativa sem desconectar antes do envio',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Menu'}));
  fireEvent.click(screen.getByRole('button',{name:'Desconectar quiosque'}));
  expect(screen.getByLabelText('E-mail do administrador')).toBeInTheDocument();expect(screen.getByLabelText('Senha do administrador')).toBeInTheDocument();
  expect(mocks.invoke.mock.calls.every(call=>call[1].body.action==='status')).toBe(true);
  expect(mocks.adminSignIn).not.toHaveBeenCalled();expect(mocks.mode).toBe(true);
});

const openDisconnect=async()=>{fireEvent.click(await screen.findByRole('button',{name:'Menu'}));fireEvent.click(screen.getByRole('button',{name:'Desconectar quiosque'}));};
const submitDisconnect=()=>{fireEvent.change(screen.getByLabelText('E-mail do administrador'),{target:{value:'admin@example.test'}});fireEvent.change(screen.getByLabelText('Senha do administrador'),{target:{value:'synthetic-password'}});fireEvent.click(screen.getByRole('button',{name:'Confirmar desconexão'}));};

it('desconecta com sessão administrativa efêmera e oferece nova vinculação',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):body.action==='disconnect'?ok({disconnected:true}):ok({}));
  renderTerminal();await openDisconnect();submitDisconnect();
  expect(await screen.findByRole('heading',{name:'Quiosque desconectado'})).toBeInTheDocument();
  expect(mocks.createClient).toHaveBeenCalledWith(expect.any(String),expect.any(String),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  expect(mocks.adminSignIn).toHaveBeenCalledWith({email:'admin@example.test',password:'synthetic-password'});
  expect(mocks.invoke).toHaveBeenCalledWith('kiosk-terminal',{body:{action:'disconnect'},headers:{Authorization:'Bearer synthetic-admin-token'}});
  expect(mocks.adminSignOut).toHaveBeenCalledWith({scope:'local'});expect(mocks.stopAutoRefresh).toHaveBeenCalled();
  expect(mocks.signOut).not.toHaveBeenCalled();expect(mocks.mode).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Vincular novamente'}));expect(screen.getByLabelText('Código de vinculação')).toBeInTheDocument();
});

it('mantém o vínculo quando a autenticação administrativa falha e encerra o cliente temporário',async()=>{
  mocks.adminSignIn.mockResolvedValue({data:{session:null},error:new Error('denied')});
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();await openDisconnect();submitDisconnect();
  expect(await screen.findByText(/Não foi possível confirmar a desconexão/)).toBeInTheDocument();
  expect(screen.getByLabelText('Senha do administrador')).toHaveValue('');
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='disconnect')).toBe(false);
  expect(mocks.adminSignOut).toHaveBeenCalledWith({scope:'local'});expect(mocks.mode).toBe(true);
});

it('não encerra o modo terminal quando o backend nega a autorização',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):body.action==='disconnect'?fail(403,'FORBIDDEN'):ok({}));
  renderTerminal();await openDisconnect();submitDisconnect();
  expect(await screen.findByText(/Não foi possível confirmar a desconexão/)).toBeInTheDocument();
  expect(mocks.adminSignOut).toHaveBeenCalledWith({scope:'local'});expect(mocks.mode).toBe(true);
  expect(screen.queryByRole('heading',{name:'Quiosque desconectado'})).not.toBeInTheDocument();
});

it('não envia credenciais quando a função está em outra origem',async()=>{
  mocks.apiOrigin='https://other.example.test';mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();await openDisconnect();submitDisconnect();
  expect(await screen.findByText(/Abra o endereço seguro deste quiosque/)).toBeInTheDocument();
  expect(mocks.createClient).not.toHaveBeenCalled();expect(mocks.mode).toBe(true);
});

it('bloqueia a desconexão enquanto existe tentativa pendente',async()=>{
  const pending=JSON.stringify({organizationId:config.organizationId,employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'});
  sessionStorage.setItem('ponto:terminal-pending',pending);mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();await screen.findByRole('heading',{name:'Confirmação pendente'});fireEvent.click(screen.getByRole('button',{name:'Menu'}));
  expect(screen.getByRole('button',{name:'Desconectar quiosque'})).toBeDisabled();
  expect(sessionStorage.getItem('ponto:terminal-pending')).toBe(pending);expect(mocks.createClient).not.toHaveBeenCalled();
});

it('interrompe a desconexão se surgir uma pendência durante a autenticação',async()=>{
  let finish:((value:unknown)=>void)|undefined;
  mocks.adminSignIn.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();await openDisconnect();submitDisconnect();await waitFor(()=>expect(finish).toBeDefined());
  expect(screen.getByRole('button',{name:'Bater o ponto'})).toBeDisabled();
  sessionStorage.setItem('ponto:terminal-pending','pending-synthetic');
  await act(async()=>{finish?.({data:{session:{access_token:'synthetic-admin-token'}},error:null});});
  expect(await screen.findByText(/Há uma tentativa de ponto pendente/)).toBeInTheDocument();
  expect(sessionStorage.getItem('ponto:terminal-pending')).toBe('pending-synthetic');
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='disconnect')).toBe(false);expect(mocks.adminSignOut).toHaveBeenCalled();expect(mocks.mode).toBe(true);
});

it('bloqueia a desconexão durante a identificação facial',async()=>{
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));await screen.findByText('Simular identificação');
  fireEvent.click(screen.getByRole('button',{name:'Menu'}));expect(screen.getByRole('button',{name:'Desconectar quiosque'})).toBeDisabled();
  expect(mocks.createClient).not.toHaveBeenCalled();
});

it('permite novo vínculo após revogação confirmada e exige um código do administrador',async()=>{
  mocks.mode=true;mocks.getSession.mockResolvedValue({data:{session:null}});let paired=false;
  mocks.invoke.mockImplementation(async (_name,{body})=>{
    if(body.action==='status')return paired?ok(config):fail(401,'DEVICE_REVOKED');
    if(body.action==='pair'){paired=true;return ok({paired:true});}
    return ok({});
  });
  renderTerminal();expect(await screen.findByRole('heading',{name:'Terminal revogado'})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Vincular novamente'}));
  expect(mocks.mode).toBe(true);expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='pair')).toBe(false);
  fireEvent.change(screen.getByLabelText('Código de vinculação'),{target:{value:'12345678'}});
  fireEvent.click(screen.getByRole('button',{name:'Vincular aparelho'}));
  expect(await screen.findByRole('button',{name:'Bater o ponto'})).toBeInTheDocument();
  expect(mocks.invoke.mock.calls.filter(call=>call[1].body.action==='pair')).toHaveLength(1);
});

it('orienta revogar o vínculo anterior quando a credencial do navegador está ausente',async()=>{
  mocks.mode=true;mocks.invoke.mockResolvedValue(fail(401,'DEVICE_AUTH_REQUIRED'));
  renderTerminal();expect(await screen.findByRole('heading',{name:'Credencial do terminal indisponível'})).toBeInTheDocument();
  expect(screen.getByText(/revogue o vínculo anterior no painel/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Vincular novamente'}));
  expect(screen.getByLabelText('Código de vinculação')).toBeInTheDocument();expect(mocks.mode).toBe(true);
});

it('não apresenta falha de serviço ou credencial inválida como revogação confirmada',async()=>{
  mocks.mode=true;mocks.invoke.mockResolvedValue(fail(401,'INVALID_DEVICE'));
  renderTerminal();expect(await screen.findByRole('heading',{name:'Terminal indisponível'})).toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Terminal revogado'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Vincular novamente'})).not.toBeInTheDocument();
});

it('preserva uma tentativa pendente e impede novo vínculo após revogação',async()=>{
  const pending=JSON.stringify({organizationId:config.organizationId,employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'});
  sessionStorage.setItem('ponto:terminal-pending',pending);mocks.mode=true;mocks.invoke.mockResolvedValue(fail(401,'DEVICE_REVOKED'));
  renderTerminal();expect(await screen.findByRole('heading',{name:'Terminal revogado'})).toBeInTheDocument();
  expect(screen.getByText(/tentativa de ponto pendente neste aparelho/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Vincular novamente'})).not.toBeInTheDocument();
  expect(sessionStorage.getItem('ponto:terminal-pending')).toBe(pending);
  expect(mocks.invoke.mock.calls.some(call=>call[1].body.action==='pair')).toBe(false);
});

it('não reenvia uma tentativa pendente de outra organização',async()=>{
  const pending=JSON.stringify({organizationId:'10000000-0000-4000-8000-000000000099',employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'});
  sessionStorage.setItem('ponto:terminal-pending',pending);
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();expect(await screen.findByRole('heading',{name:'Confirmação pendente'})).toBeInTheDocument();
  expect(screen.getByText(/tentativa pendente de outra empresa/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Verificar novamente'})).not.toBeInTheDocument();
  expect(sessionStorage.getItem('ponto:terminal-pending')).toBe(pending);
  expect(mocks.invoke.mock.calls.some(call=>call[0]==='record-punch')).toBe(false);
});

it('preserva uma pendência que não pôde ser lida e não libera novas marcações',async()=>{
  const unreadable='{pendência incompleta';sessionStorage.setItem('ponto:terminal-pending',unreadable);
  mocks.invoke.mockImplementation(async (_name,{body})=>body.action==='status'?ok(config):ok({}));
  renderTerminal();expect(await screen.findByRole('heading',{name:'Confirmação pendente'})).toBeInTheDocument();
  expect(screen.getByText(/Não foi possível ler a tentativa pendente/)).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Verificar novamente'})).not.toBeInTheDocument();
  expect(sessionStorage.getItem('ponto:terminal-pending')).toBe(unreadable);
});

it('não apaga uma tentativa anterior quando uma nova verificação é recusada',async()=>{
  const pending=JSON.stringify({organizationId:config.organizationId,employeeId:'10000000-0000-4000-8000-000000000002',capturedAt:new Date().toISOString(),idempotencyKey:'10000000-0000-4000-8000-000000000004'});
  sessionStorage.setItem('ponto:terminal-pending',pending);
  mocks.invoke.mockImplementation(async (name,{body})=>name==='record-punch'?fail(422,'STALE_TERMINAL_CAPTURE'):body.action==='status'?ok(config):ok({}));
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Verificar novamente'}));
  expect(await screen.findByRole('heading',{name:'Confirmação pendente'})).toBeInTheDocument();
  expect(sessionStorage.getItem('ponto:terminal-pending')).toBe(pending);
});

it('aguarda a resposta e mostra o comprovante quando a revogação ocorre durante a marcação',async()=>{
  let revoked=false;let finish:((value:unknown)=>void)|undefined;
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return revoked?fail(401,'DEVICE_REVOKED'):ok({...config,autoReturn:false});
    if(name==='record-punch')return new Promise(resolve=>{finish=resolve;});
    return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  await waitFor(()=>expect(finish).toBeDefined());revoked=true;fireEvent(window,new Event('online'));
  await waitFor(()=>expect(mocks.invoke.mock.calls.filter(call=>call[1].body.action==='status').length).toBeGreaterThan(1));
  expect(screen.queryByRole('heading',{name:'Terminal revogado'})).not.toBeInTheDocument();
  await act(async()=>{finish?.(ok({punch:{punchId:'punch',timestamp:'2026-12-16T12:00:00Z',type:'ENTRADA'},receipt:{number:'123',payloadHash:'abc'}}));});
  expect(await screen.findByText(/Número: 123/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Concluir'}));
  expect(await screen.findByRole('heading',{name:'Terminal revogado'})).toBeInTheDocument();
});

it('preserva a tentativa se a confirmação falhar durante uma revogação',async()=>{
  let revoked=false;let finish:((value:unknown)=>void)|undefined;
  mocks.invoke.mockImplementation(async (name,{body})=>{
    if(name==='kiosk-terminal'&&body.action==='status')return revoked?fail(401,'DEVICE_REVOKED'):ok(config);
    if(name==='record-punch')return new Promise(resolve=>{finish=resolve;});
    return ok({});
  });
  renderTerminal();fireEvent.click(await screen.findByRole('button',{name:'Bater o ponto'}));
  fireEvent.click(await screen.findByText('Simular identificação'));fireEvent.click(screen.getByText('Simular validação'));
  await waitFor(()=>expect(finish).toBeDefined());revoked=true;
  await act(async()=>{fireEvent(window,new Event('online'));await Promise.resolve();});
  await act(async()=>{finish?.(fail(503));});
  expect(await screen.findByRole('heading',{name:'Terminal revogado'})).toBeInTheDocument();
  expect(screen.getByText(/tentativa de ponto pendente neste aparelho/)).toBeInTheDocument();
  expect(sessionStorage.getItem('ponto:terminal-pending')).not.toBeNull();
  expect(screen.queryByRole('button',{name:'Vincular novamente'})).not.toBeInTheDocument();
});
