import { TerminalEnrollment } from '@/components/kiosk/TerminalEnrollment';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Link, useLocation, useParams } from 'react-router-dom';
import { validTenantSlug } from '@/services/tenantLinks';
import { resolvePontoHost, terminalApiUrl } from '@/services/tenantHostname';
import '@/components/kiosk/face-capture.css';
import '@/components/kiosk/terminal-shell.css';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KioskPresentation } from '@/components/kiosk/KioskPresentation';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { readAppearance, defaultAppearance } from '@/hooks/useAppearanceConfig';
import { kioskAccent } from '@/components/kiosk/kioskTheme';
import { FacialIdentification, type IdentifiedEmployee } from '@/components/kiosk/FacialIdentification';
import { BiometricLiveness } from '@/components/kiosk/BiometricLiveness';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { terminalClient, type BiometricScope } from '@/services/terminalClient';
import { isTerminalMode, setTerminalMode } from '@/services/terminalMode';
import { zonedTime } from '@/services/workdayService';

type View='home'|'processing'|'identify'|'verify'|'success'|'test-success'|'error'|'uncertain';
type AccessIssue='revoked'|'missing';
interface TerminalConfig { serverTime?:string; organizationId:string; organizationSlug?:string; organizationDomainSlug?:string|null; companyId:string;companyName:string;organizationName:string;timezone:string;registrationRequired:boolean;biometricsRequired:boolean;locationRequired:boolean;fullscreenAuto:boolean;soundEnabled:boolean;autoReturn:boolean;returnSeconds:number }
interface TerminalEmployee { employeeId:string;employeeName:string;companyId:string }
interface Receipt { number:string;payloadHash:string }
interface Position { latitude:number;longitude:number }
interface Pending { organizationId:string;employeeId:string;sessionId?:string;capturedAt:string;idempotencyKey:string;latitude?:number;longitude?:number }
interface RecordResult { punch:{punchId:string;timestamp:string;type:string};receipt:Receipt }
const PENDING_KEY='ponto:terminal-pending';

class TerminalError extends Error { constructor(message:string,readonly status?:number,readonly code?:string){super(message);} }
function accessIssue(cause:unknown):AccessIssue|null {
  if(!(cause instanceof TerminalError)||cause.status!==401)return null;
  if(cause.code==='DEVICE_REVOKED')return 'revoked';
  if(cause.code==='DEVICE_AUTH_REQUIRED')return 'missing';
  return null;
}
function hasPending():boolean {
  try{return sessionStorage.getItem(PENDING_KEY)!==null;}catch{return true;}
}
async function terminalCall<T>(name:string,body:Record<string,unknown>,headers?:Record<string,string>):Promise<T> {
  const {data,error}=await terminalClient.functions.invoke<T>(name,{body,...(headers?{headers}:{})});
  if(error||!data){
    let message='Não foi possível concluir. Verifique a conexão e tente novamente.';let status:number|undefined;let code:string|undefined;
    try { const response=(error as {context?:Response}|null)?.context;status=response?.status;const payload=await response?.clone().json() as {error?:unknown;code?:unknown}|undefined;if(typeof payload?.error==='string')message=payload.error;if(typeof payload?.code==='string')code=payload.code; } catch { /* use a safe fallback */ }
    throw new TerminalError(message,status,code);
  }
  return data;
}
function readPending():Pending|null {
  try {
    const raw=sessionStorage.getItem(PENDING_KEY); if(!raw)return null;
    const value=JSON.parse(raw) as Partial<Pending>;
    const uuid=(input:unknown)=>typeof input==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input);
    if(!uuid(value.organizationId)||!uuid(value.employeeId)||!uuid(value.idempotencyKey)||
       (value.sessionId!==undefined&&!uuid(value.sessionId))||typeof value.capturedAt!=='string'||
       !Number.isFinite(Date.parse(value.capturedAt))||
       (value.latitude!==undefined&&(typeof value.latitude!=='number'||!Number.isFinite(value.latitude)||Math.abs(value.latitude)>90))||
       (value.longitude!==undefined&&(typeof value.longitude!=='number'||!Number.isFinite(value.longitude)||Math.abs(value.longitude)>180))) {
      return null;
    }
    return value as Pending;
  } catch { return null; }
}
class LocationRequiredError extends Error {}
async function coordinates():Promise<Position> {
  if(!navigator.geolocation)throw new LocationRequiredError('Este aparelho não disponibiliza a localização. Ative os Serviços de Localização para registrar o ponto.');
  try {
    const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:10000,maximumAge:30000}));
    return {latitude:position.coords.latitude,longitude:position.coords.longitude};
  } catch(cause) {
    const code=(cause as GeolocationPositionError|null)?.code;
    if(code===1)throw new LocationRequiredError('Permita a localização para este site no Safari e nos Ajustes do aparelho. Depois, tente novamente.');
    throw new LocationRequiredError('Não foi possível obter a localização. Confira os Serviços de Localização e a conexão do aparelho e tente novamente.');
  }
}
function punchLabel(type:string){return ({ENTRADA:'Entrada',SAIDA:'Saída',INICIO_INTERVALO:'Início do intervalo',FIM_INTERVALO:'Retorno do intervalo'} as Record<string,string>)[type] || type;}

export default function Terminal() {
  const {search}=useLocation();
  const {slug:routeSlug}=useParams();
  const host=resolvePontoHost(window.location.hostname);
  const tenantHost=host.kind==='organization'||host.kind==='kiosk'?host.slug:undefined;
  const slug=routeSlug ?? tenantHost;
  const mismatchedHost=!!tenantHost && !!routeSlug && routeSlug!==tenantHost;
  const testMode=new URLSearchParams(search).get('teste')==='1';
  const testCaptureRef=useRef(false);const positionRef=useRef<Position|null>(null);
  const [config,setConfig]=useState<TerminalConfig|null>(null);
  useEffect(() => { document.title = config?.organizationName ? `${config.organizationName} | WF Ponto` : 'WF Ponto | Quiosque'; }, [config?.organizationName]);
  const [loading,setLoading]=useState(true);const [code,setCode]=useState('');const [busy,setBusy]=useState(false);const [wrongTenant,setWrongTenant]=useState(false);
  const [deviceIssue,setDeviceIssue]=useState<AccessIssue|null>(null);const [statusUnavailable,setStatusUnavailable]=useState(false);const [reenrolling,setReenrolling]=useState(false);const [submitting,setSubmitting]=useState(false);
  const [pendingNeedsAdmin,setPendingNeedsAdmin]=useState(false);
  const [disconnectBusy,setDisconnectBusy]=useState(false);const [disconnectError,setDisconnectError]=useState('');const [disconnected,setDisconnected]=useState(false);const [disconnectNotice,setDisconnectNotice]=useState('');const disconnectingRef=useRef(false);
  const [view,setView]=useState<View>('home');const [message,setMessage]=useState('');const [employee,setEmployee]=useState<TerminalEmployee|null>(null);const [registration,setRegistration]=useState('');
  const [stream,setStream]=useState<MediaStream|null>(null);const streamRef=useRef<MediaStream|null>(null);const audioRef=useRef<AudioContext|null>(null);const attemptRef=useRef(0);const resetTimer=useRef<number|null>(null);
  const [punch,setPunch]=useState<RecordResult['punch']|null>(null);const [receipt,setReceipt]=useState<Receipt|null>(null);const [serverClockReady,setServerClockReady]=useState(false);
  const [connection,setConnection]=useState<'online'|'offline'|'unavailable'|'checking'>('checking');
  const [appearance,setAppearance]=useState(defaultAppearance);
  const [deviceTheme,setDeviceTheme]=useState<'light'|'dark'|null>(null);const [themeNotice,setThemeNotice]=useState('');
  const {branding,notFound}=useTenantBranding(config?.organizationSlug??slug??null);
  const serverClockRef=useRef<{epoch:number;monotonic:number}|null>(null);
  const clockTime=useCallback(()=>serverClockRef.current?serverClockRef.current.epoch+(performance.now()-serverClockRef.current.monotonic):Date.now(),[]);
  useEffect(()=>{
    if(!config)return;
    const refresh=()=>{setAppearance(readAppearance(config.organizationId));try{const value=localStorage.getItem(`wfponto:kiosk-theme:${config.organizationId}`);setDeviceTheme(value==='light'||value==='dark'?value:null);}catch{setDeviceTheme(null);}};
    refresh();window.addEventListener('storage',refresh);window.addEventListener('pontowebpro-appearance-changed',refresh);
    return()=>{window.removeEventListener('storage',refresh);window.removeEventListener('pontowebpro-appearance-changed',refresh);};
  },[config]);
  useEffect(()=>{
    if(!config)return;
    let active=true;let sequence=0;
    const check=async()=>{
      const current=++sequence;
      if(!navigator.onLine){setConnection('offline');return;}
      let timeout: number | undefined;
      try{
        const result=await Promise.race([
          terminalCall<TerminalConfig>('kiosk-terminal',{action:'status'}),
          new Promise<never>((_,reject)=>{timeout=window.setTimeout(()=>reject(new Error('Tempo esgotado')),8000);}),
        ]);
        if(active&&sequence===current){const matches=result.organizationId===config.organizationId&&result.companyId===config.companyId;if(matches)setDeviceIssue(null);setConnection(matches?'online':'unavailable');}
      }catch(cause){if(active&&sequence===current){const issue=accessIssue(cause);if(issue)setDeviceIssue(issue);setConnection(navigator.onLine?'unavailable':'offline');}}
      finally{if(timeout!==undefined)window.clearTimeout(timeout);}
    };
    const offline=()=>{sequence+=1;setConnection('offline');};
    window.addEventListener('online',check);window.addEventListener('offline',offline);
    const timer=window.setInterval(()=>void check(),30000);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener('online',check);window.removeEventListener('offline',offline);};
  },[config]);
  const prepareDevice=useCallback(()=>{
    if(config?.fullscreenAuto && !document.fullscreenElement && document.documentElement.requestFullscreen)void document.documentElement.requestFullscreen().catch(()=>undefined);
    if(config?.soundEnabled && typeof window.AudioContext==='function'){try{audioRef.current ||= new window.AudioContext();void audioRef.current.resume().catch(()=>undefined);}catch{/* Sound is optional. */}}
  },[config]);
  const confirmationSound=useCallback(()=>{try{const audio=audioRef.current;if(!audio||audio.state!=='running')return;const tone=audio.createOscillator();const gain=audio.createGain();tone.frequency.value=740;gain.gain.setValueAtTime(0.08,audio.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,audio.currentTime+0.18);tone.connect(gain);gain.connect(audio.destination);tone.start();tone.stop(audio.currentTime+0.18);}catch{/* A sound failure never changes a punch. */}},[]);
  const scope=useMemo<BiometricScope|undefined>(()=>config?{organizationId:config.organizationId,client:terminalClient}:undefined,[config]);
  const stopCamera=useCallback(()=>{attemptRef.current+=1;streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;setStream(null);},[]);
  useEffect(()=>{if(deviceIssue)stopCamera();},[deviceIssue,stopCamera]);
  const reset=useCallback(()=>{if(resetTimer.current!==null)window.clearTimeout(resetTimer.current);resetTimer.current=null;stopCamera();positionRef.current=null;setView('home');setMessage('');setEmployee(null);setRegistration('');setPunch(null);setReceipt(null);},[stopCamera]);
  useEffect(()=>{
    if(view!=='identify'&&view!=='verify')return;
    const timeout=window.setTimeout(()=>{
      stopCamera();setEmployee(null);
      setMessage('A captura facial demorou mais que o esperado. Confira a câmera e a conexão e tente novamente.');setView('error');
    },30_000);
    return()=>window.clearTimeout(timeout);
  },[view,stopCamera]);
  const loadStatus=useCallback(async()=>{if(mismatchedHost)throw new Error('Endereço da empresa incompatível.');const result=await terminalCall<TerminalConfig>('kiosk-terminal',{action:'status'});if(slug&&result.organizationSlug!==slug&&result.organizationDomainSlug!==slug){setWrongTenant(true);setConfig(null);throw new Error('Este aparelho está vinculado a outra empresa.');}setWrongTenant(false);setConfig(result);setDeviceIssue(null);setStatusUnavailable(false);setConnection('online');const serverMs=result.serverTime?Date.parse(result.serverTime):NaN;serverClockRef.current=Number.isFinite(serverMs)?{epoch:serverMs,monotonic:performance.now()}:null;setServerClockReady(!!serverClockRef.current);setTerminalMode(true);const pending=readPending();if(pending){const otherOrganization=pending.organizationId!==result.organizationId;setPendingNeedsAdmin(otherOrganization);setMessage(otherOrganization?'Há uma tentativa pendente de outra empresa. Peça ao administrador que confira o registro antes de usar este aparelho.':'A confirmação da última tentativa ficou pendente. Confira antes de iniciar outra.');setView('uncertain');}else if(hasPending()){setPendingNeedsAdmin(true);setMessage('Não foi possível ler a tentativa pendente. Peça ao administrador que confira o registro antes de usar este aparelho.');setView('uncertain');}else setPendingNeedsAdmin(false);return result;},[slug,mismatchedHost]);
  const handleStatusFailure=useCallback((cause:unknown)=>{const issue=accessIssue(cause);if(issue==='revoked'||(issue==='missing'&&isTerminalMode())){setDeviceIssue(issue);setStatusUnavailable(false);setConnection('unavailable');return;}if(issue==='missing'&&!isTerminalMode()){setStatusUnavailable(false);setMessage('');return;}setStatusUnavailable(true);setConnection(navigator.onLine?'unavailable':'offline');setMessage('Não foi possível verificar o terminal. Confira a conexão ou procure o responsável.');setView('error');},[]);
  useEffect(()=>{let active=true;const initialize=async()=>{try{await loadStatus();}catch(cause){if(active)handleStatusFailure(cause);}finally{if(active)setLoading(false);}};void initialize();return()=>{active=false;if(resetTimer.current!==null)window.clearTimeout(resetTimer.current);stopCamera();if(audioRef.current)void audioRef.current.close().catch(()=>undefined);};},[loadStatus,handleStatusFailure,stopCamera]);
  const pair=async(event:React.FormEvent)=>{event.preventDefault();if(mismatchedHost)return;if(hasPending()){setMessage('Há uma tentativa de ponto pendente. Peça ao administrador para conferir o registro antes de vincular este aparelho.');return;}setBusy(true);setMessage('');let accepted=false;try{
    const session=await supabase.auth.getSession();if(session.data.session){const result=await supabase.auth.signOut({scope:'local'});if(result.error)throw result.error;}
    await terminalCall('kiosk-terminal',{action:'pair',code,...(slug?{slug}:{})});accepted=true;setCode('');await loadStatus();setReenrolling(false);
  }catch(cause){if(accepted){setReenrolling(false);setDeviceIssue(null);setStatusUnavailable(true);setMessage('O código foi aceito, mas não foi possível confirmar o vínculo. Tente verificar novamente.');}else if(cause instanceof TerminalError&&cause.status===400&&cause.message==='Código inválido ou expirado.'){setCode('');setMessage('Código inválido ou expirado. Confira o código no painel ou gere outro se estiver vencido.');}else setMessage(cause instanceof Error?cause.message:'Não foi possível vincular o aparelho.');}finally{setBusy(false);}};
  const startFace=useCallback(async()=>{
    if(!config)return;
    testCaptureRef.current=testMode;positionRef.current=null;
    if(testMode&&!config.biometricsRequired){setMessage('A biometria está desativada para este estabelecimento.');setView('error');return;}
    prepareDevice();
    if(!navigator.onLine){setMessage('A identificação facial precisa de conexão com o servidor.');setView('error');return;}
    if(!navigator.mediaDevices?.getUserMedia){setMessage('Este aparelho não oferece acesso seguro à câmera.');setView('error');return;}
    const attempt=++attemptRef.current;setView('processing');setMessage('Abrindo a câmera...');let video:MediaStream|null=null;
    try{
      video=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:720,max:1280},height:{ideal:960,max:1280}}});
      if(attemptRef.current!==attempt){video.getTracks().forEach(track=>track.stop());return;}
      streamRef.current=video;
      if(config.locationRequired&&!testMode){setMessage('Confirme a localização para registrar o ponto...');positionRef.current=await coordinates();}
      if(attemptRef.current!==attempt){video.getTracks().forEach(track=>track.stop());return;}
      setStream(video);setView('identify');
    }catch(cause){
      video?.getTracks().forEach(track=>track.stop());if(streamRef.current===video)streamRef.current=null;
      if(attemptRef.current===attempt){
        setMessage(cause instanceof LocationRequiredError?cause.message:cause instanceof DOMException&&cause.name==='NotAllowedError'?'Permita o acesso à câmera para usar o reconhecimento facial.':'Não foi possível abrir a câmera. Verifique as permissões do aparelho.');setView('error');
      }
    }
  },[config,prepareDevice,testMode]);
  const complete=useCallback(async(pending:Pending,learningFrame?:string)=>{const retrying=hasPending();setSubmitting(true);setView('processing');setMessage('Confirmando registro...');try{sessionStorage.setItem(PENDING_KEY,JSON.stringify(pending));}catch{setMessage('Não foi possível preservar a tentativa neste aparelho. Procure o responsável.');setPendingNeedsAdmin(true);setView('uncertain');setSubmitting(false);return;}try{
    const result=await terminalCall<RecordResult>('record-punch',{organizationId:pending.organizationId,employeeId:pending.employeeId,type:'AUTO',source:'kiosk',capturedAt:pending.capturedAt,idempotencyKey:pending.idempotencyKey,biometricSessionId:pending.sessionId,latitude:pending.latitude,longitude:pending.longitude});
    sessionStorage.removeItem(PENDING_KEY);setPunch(result.punch);setReceipt(result.receipt);setView('success');if(config?.soundEnabled)confirmationSound();
    if(learningFrame&&pending.sessionId)void terminalCall('biometric-session',{action:'learn',organizationId:pending.organizationId,sessionId:pending.sessionId,frame:learningFrame}).catch(()=>undefined);
    if(config?.autoReturn)resetTimer.current=window.setTimeout(reset,Math.max(1,Math.min(30,config.returnSeconds))*1000);
  }catch(cause){const failure=cause instanceof TerminalError?cause:new TerminalError('Não foi possível confirmar o registro.');if(!retrying&&failure.code&&['VALIDATION_ERROR','LOCATION_REQUIRED','OUTSIDE_GEOFENCE','GEOFENCE_CONFIG','BIOMETRICS_REQUIRED','INVALID_BIOMETRIC_PROOF','STALE_TERMINAL_CAPTURE'].includes(failure.code)){sessionStorage.removeItem(PENDING_KEY);setMessage(failure.message);setView('error');}else{setMessage('A confirmação ficou pendente. Tente novamente antes de iniciar outro registro.');setView('uncertain');}}finally{setSubmitting(false);}},[reset,config,confirmationSound]);
  const register=useCallback(async(person:TerminalEmployee,sessionId?:string,frame?:string)=>{
    if(!config)return;
    if(testCaptureRef.current||testMode){
      if(!sessionId){setMessage('O teste exige uma validação facial aprovada.');setView('error');return;}
      setEmployee(person);setView('test-success');resetTimer.current=window.setTimeout(reset,20000);return;
    }
    if(config.locationRequired&&!positionRef.current){setMessage('A localização é necessária. Confira as permissões do aparelho e tente novamente.');setView('error');return;}
    await complete({organizationId:config.organizationId,employeeId:person.employeeId,sessionId,capturedAt:new Date(clockTime()).toISOString(),idempotencyKey:crypto.randomUUID(),...(positionRef.current||{})},frame);
  },[clockTime,complete,config,reset,testMode]);
  const findRegistration=async(event:React.FormEvent)=>{
    event.preventDefault();if(!config||!registration.trim())return;
    testCaptureRef.current=testMode;positionRef.current=null;
    if(testMode&&!config.biometricsRequired){setMessage('A biometria está desativada para este estabelecimento.');setView('error');return;}
    prepareDevice();setView('processing');setMessage('Localizando cadastro...');
    try{
      if(config.locationRequired&&!testMode){setMessage('Confirme a localização para registrar o ponto...');positionRef.current=await coordinates();}
      const result=await terminalCall<{employees:Array<{id:string;nome:string;empresa_id:string;facial_enabled:boolean;biometric_requested:boolean}>}>('kiosk-directory',{organizationId:config.organizationId,registration:registration.trim()});
      const match=result.employees.find(item=>item.empresa_id===config.companyId);if(!match)throw new Error('Funcionário não encontrado neste estabelecimento.');
      const person={employeeId:match.id,employeeName:match.nome,companyId:match.empresa_id};setEmployee(person);
      if(config.biometricsRequired){if(!match.facial_enabled){setEmployee(null);throw new Error('A biometria ainda não está habilitada. Procure o administrador da empresa.');}else setView('verify');}else await register(person);
    }catch(cause){setMessage(cause instanceof Error?cause.message:'Cadastro não localizado.');setView('error');}
  };
  const disconnect=async(email:string,password:string)=>{
    if(disconnectingRef.current||view!=='home'||submitting||hasPending()){setDisconnectError('Conclua a identificação ou confira a tentativa pendente antes de desconectar.');return;}
    const apiOrigin=terminalApiUrl(window.location.hostname,window.location.origin,import.meta.env.VITE_SUPABASE_URL);
    try{const url=new URL(apiOrigin);const authUrl=new URL(import.meta.env.VITE_SUPABASE_URL);const local=window.location.hostname==='localhost'||window.location.hostname==='127.0.0.1';const localAuth=authUrl.hostname==='localhost'||authUrl.hostname==='127.0.0.1';if(url.origin!==window.location.origin||(window.location.protocol!=='https:'&&!local)||(authUrl.protocol!=='https:'&&!(authUrl.protocol==='http:'&&localAuth)))throw new Error();}catch{setDisconnectError('Abra o endereço seguro deste quiosque para desconectar o aparelho.');return;}
    disconnectingRef.current=true;setDisconnectBusy(true);setDisconnectError('');let revoked=false;let cleanupFailed=false;
    let authClient:SupabaseClient<Database>|undefined;
    try{
      authClient=createClient<Database>(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
      const {data,error}=await authClient.auth.signInWithPassword({email,password});
      if(error||!data.session?.access_token)throw new Error('auth');
      if(hasPending())throw new Error('pending');
      const result=await terminalCall<{disconnected:boolean}>('kiosk-terminal',{action:'disconnect'},{Authorization:`Bearer ${data.session.access_token}`});
      if(result.disconnected!==true)throw new Error('unconfirmed');
      revoked=true;
    }catch(cause){
      setDisconnectError(cause instanceof Error&&cause.message==='pending'?'Há uma tentativa de ponto pendente. Confira o registro antes de desconectar.':'Não foi possível confirmar a desconexão. Confira o acesso administrativo e a conexão ou consulte o painel da empresa.');
    }finally{
      if(authClient){try{const result=await authClient.auth.signOut({scope:'local'});cleanupFailed=!!result.error;}catch{cleanupFailed=true;}try{await authClient.auth.stopAutoRefresh();}catch{cleanupFailed=true;}}
      if(revoked){try{setTerminalMode(false);setConfig(null);setDeviceIssue(null);setDisconnected(true);setDisconnectNotice(cleanupFailed?'Não foi possível confirmar o encerramento da sessão administrativa temporária. Ela não foi salva neste aparelho.':'');}catch{setDisconnectError('O vínculo foi revogado, mas não foi possível sair do modo terminal neste aparelho. Procure o administrador.');}}
      else if(cleanupFailed)setDisconnectError('Não foi possível confirmar a desconexão nem o encerramento da sessão administrativa temporária. Consulte o administrador.');
      disconnectingRef.current=false;setDisconnectBusy(false);
    }
  };
  if(loading)return <main className="grid min-h-screen place-items-center" role="status">Preparando terminal...</main>;
  if(mismatchedHost||(slug&&!validTenantSlug(slug))||wrongTenant||(slug&&config&&config.organizationSlug!==slug&&config.organizationDomainSlug!==slug))return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6"><h1 className="text-2xl font-semibold">Endereço indisponível</h1><p role="alert" className="text-sm text-muted-foreground">Este endereço não corresponde ao vínculo deste aparelho. Solicite o endereço correto ao responsável.</p><Link className="underline" to="/terminal">Abrir quiosque vinculado</Link></main>;
  if(!config&&slug&&notFound)return <main className="grid min-h-screen place-items-center p-6"><section className="max-w-md space-y-4 text-center" role="alert"><h1 className="text-2xl font-semibold">Empresa não encontrada ou indisponível</h1><p>Confira o endereço completo do quiosque, incluindo todas as letras, ou solicite o link ao administrador da empresa.</p></section></main>;
  if(disconnected)return <main className="grid min-h-screen place-items-center p-6"><section className="max-w-md space-y-4 text-center" role="status"><h1 className="text-2xl font-semibold">Quiosque desconectado</h1><p>O vínculo deste aparelho foi revogado. Para usá-lo novamente, peça ao administrador um novo código.</p>{disconnectNotice&&<p>{disconnectNotice}</p>}<Button onClick={()=>{setDisconnected(false);setReenrolling(true);setMessage('');}}>Vincular novamente</Button></section></main>;
  if(reenrolling)return <TerminalEnrollment code={code} busy={busy} message={message} organization={branding?.name} onCodeChange={setCode} onSubmit={pair}/>;
  if(deviceIssue&&!submitting&&view!=='success')return <main className="grid min-h-screen place-items-center p-6"><section className="max-w-md space-y-4 text-center" role="alert"><h1 className="text-2xl font-semibold">{deviceIssue==='revoked'?'Terminal revogado':'Credencial do terminal indisponível'}</h1><p>{deviceIssue==='revoked'?'O vínculo deste aparelho foi revogado no painel. Ele não pode registrar novos pontos.':'A credencial deste aparelho está ausente ou inválida. Peça ao administrador que revogue o vínculo anterior no painel.'}</p>{hasPending()?<p>Há uma tentativa de ponto pendente neste aparelho. Ela foi preservada; procure o administrador para conferir o registro antes de uma nova vinculação.</p>:<><p>Para usar novamente, peça ao administrador um novo código em Configurações → Jornada e dispositivos.</p><Button onClick={()=>{if(hasPending()){setMessage('Há uma tentativa de ponto pendente. Procure o administrador.');return;}stopCamera();setConfig(null);setView('home');setMessage('');setReenrolling(true);}}>Vincular novamente</Button></>}{message&&<p>{message}</p>}</section></main>;
  if(!config&&(statusUnavailable||isTerminalMode()))return <main className="grid min-h-screen place-items-center p-6"><section className="max-w-md space-y-4 text-center" role="alert"><h1 className="text-2xl font-semibold">Terminal indisponível</h1><p>{message||'Não foi possível verificar a conexão do aparelho. Tente novamente ou procure o responsável.'}</p><Button onClick={()=>{setLoading(true);void loadStatus().then(()=>{if(!hasPending()){setMessage('');setView('home');}}).catch(handleStatusFailure).finally(()=>setLoading(false));}}>Tentar novamente</Button></section></main>;
  if(!config)return <TerminalEnrollment code={code} busy={busy} message={message} organization={branding?.name} onCodeChange={setCode} onSubmit={pair}/>;
  const idle=view==='home';
  const finished=view==='success';
  const testingDone=view==='test-success';
  const capturing=view==='identify'||view==='verify';
  const busyView=capturing||view==='processing';
  const inlineContent = <>
    {view==='processing'&&<div className="terminal-inline-status" role="status"><Loader2 className="mx-auto h-8 w-8 animate-spin"/><p>{message}</p></div>}
    {view==='identify'&&stream&&scope&&<FacialIdentification companyId={config.companyId} scope={scope} stream={stream} onIdentified={person=>{setEmployee(person);setView('verify');}} onError={error=>{setMessage(error);setView('error');}} onCancel={reset}/>}
    {view==='verify'&&employee&&scope&&<div className="terminal-inline-face"><BiometricLiveness employeeId={employee.employeeId} employeeName="Aguarde a validação." scope={scope} initialStream={stream} autoStart onCancel={reset} onRetryIdentification={config.registrationRequired?undefined:()=>{setEmployee(null);stopCamera();void startFace();}} onVerified={(session,scores,frame)=>register(employee,session,frame)}/></div>}
    {(view==='error'||view==='uncertain')&&<div className="terminal-inline-status" role="alert"><AlertTriangle className="mx-auto h-8 w-8 text-amber-600"/><h2 className="font-semibold">{view==='uncertain'?'Confirmação pendente':'Registro não concluído'}</h2><p>{message}</p>{view==='uncertain'?(pendingNeedsAdmin?null:testMode?<Link className="block py-2 underline" to="/terminal">Voltar ao quiosque para conferir a marcação pendente</Link>:<Button onClick={()=>{const pending=readPending();if(pending)void complete(pending);}}>Verificar novamente</Button>):<Button onClick={reset}>Tentar novamente</Button>}</div>}
    {testingDone&&<div className="terminal-inline-status" role="status"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600"/><h2 className="font-semibold">Identificação confirmada</h2><p>{employee?.employeeName}</p><p>Nenhum ponto foi registrado neste teste.</p></div>}
  </>;
  const status=finished?'Ponto registrado':testingDone?'Teste concluído':view==='processing'?message:view==='identify'?'Preparando identificação':view==='verify'?'Validando identidade':view==='uncertain'?'Confirmação pendente':view==='error'?'Identificação não concluída':connection==='offline'?'Sem conexão':connection==='unavailable'?'Serviço indisponível':connection==='checking'?'Verificando conexão':'Aguardando identificação';
  const customized=kioskAccent(appearance.primaryColor);
  const dark=deviceTheme?deviceTheme==='dark':appearance.darkMode;
  const toggleTheme=()=>{const next=dark?'light':'dark';setDeviceTheme(next);try{localStorage.setItem(`wfponto:kiosk-theme:${config.organizationId}`,next);setThemeNotice('');}catch{setThemeNotice('A aparência mudou, mas não pôde ser salva neste aparelho.');}};
  const registerAction=idle&&config.registrationRequired?<form className="kiosk-presentation__registration" onSubmit={findRegistration}><label htmlFor="terminal-registration">Matrícula</label><Input id="terminal-registration" value={registration} onChange={event=>setRegistration(event.target.value)} placeholder="Matrícula" disabled={disconnectBusy}/><button className="kiosk-presentation__register" disabled={disconnectBusy||!registration.trim()}>Bater o ponto</button></form>:undefined;
  const receiptContent=finished&&punch?<><p>{employee?.employeeName||'Registro confirmado'} · {punchLabel(punch.type)} às {zonedTime(punch.timestamp,config.timezone)}</p><p>Data: {new Intl.DateTimeFormat('pt-BR',{timeZone:config.timezone,day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(punch.timestamp))}</p>{receipt&&<><p><strong>Comprovante</strong></p><p>Número: {receipt.number}</p><p>Hash: {receipt.payloadHash}</p></>}{config.autoReturn&&<p>A tela retorna ao início automaticamente.</p>}</>:undefined;
  return <KioskPresentation organization={config.organizationName} location={config.companyName} logo={branding?.logo} timezone={config.timezone} clockTime={clockTime} clockVerified={serverClockReady} connection={connection}
    name={finished||testingDone?employee?.employeeName:undefined} status={status} state={finished||testingDone?'success':view==='error'||view==='uncertain'?'error':busyView?'busy':'idle'}
    onRegister={finished||testingDone?reset:()=>{if(config.registrationRequired)document.getElementById('terminal-registration')?.focus();else void startFace();}}
    registerDisabled={disconnectBusy||busyView||view==='error'||view==='uncertain'} registerLabel={finished?'Concluir':testingDone?'Testar novamente':testMode?'Iniciar teste facial':'Registrar ponto'}
    registerAction={registerAction} capture={!idle&&!finished?inlineContent:undefined} captureActive={capturing} receipt={receiptContent} lastRecord={finished&&punch?`${punchLabel(punch.type)} · ${zonedTime(punch.timestamp,config.timezone)}`:undefined}
    dark={dark} onToggleTheme={toggleTheme} themeNotice={themeNotice} accent={customized} onDisconnect={disconnect} disconnectBlocked={view!=='home'||submitting||hasPending()} disconnectBusy={disconnectBusy} disconnectError={disconnectError}/>;
}
