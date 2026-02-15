import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, CheckCircle2, XCircle, Loader2, Clock, User, MapPin, Fingerprint, Wifi, WifiOff, CloudOff, Lock, FileText, History, Keyboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Employee, KioskState, Punch } from '@/types';
import { supabase } from '@/integrations/supabase/client';
import { captureFrame, requestCameraPermission } from '@/services/geminiService';
import { compareImagesLocally } from '@/services/localFacialCompare';
import { getSyncStatus, savePunch as saveOfflinePunch, cacheEmployee } from '@/services/offlineStorage';
import { generatePunchHash } from '@/services/calculationEngine';
import { startSyncLoop, stopSyncLoop, cacheAllEmployees } from '@/services/syncService';
import { KioskHistory } from './KioskHistory';

// Reuse a single AudioContext to avoid autoplay policy issues on mobile
let sharedAudioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

const BEEP_SUCCESS = () => {
  const ctx = getAudioContext();
  const osc = ctx.createOscillator();
  osc.frequency.value = 880;
  osc.connect(ctx.destination);
  osc.start();
  setTimeout(() => osc.stop(), 150);
};

const BEEP_ERROR = () => {
  const ctx = getAudioContext();
  const osc = ctx.createOscillator();
  osc.frequency.value = 220;
  osc.connect(ctx.destination);
  osc.start();
  setTimeout(() => osc.stop(), 300);
};

// Cache of employees with facial enabled
let facialEmployeesCache: Employee[] | null = null;
let facialCacheTimestamp = 0;
const CACHE_TTL = 60000; // 1 minute

async function fetchFacialEmployees(): Promise<Employee[]> {
  const now = Date.now();
  if (facialEmployeesCache && (now - facialCacheTimestamp) < CACHE_TTL) {
    return facialEmployeesCache;
  }
  try {
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('facial_enabled', true)
      .eq('ativo', true)
      .not('foto_base64', 'is', null);
    if (error) throw error;
    facialEmployeesCache = (data || []) as unknown as Employee[];
    facialCacheTimestamp = now;
    return facialEmployeesCache;
  } catch (err) {
    console.error('Failed to fetch facial employees:', err);
    return facialEmployeesCache || [];
  }
}

async function identifyByFace(imageBase64: string): Promise<{ employee: Employee; score: number } | null> {
  const employees = await fetchFacialEmployees();
  if (employees.length === 0) return null;

  let bestMatch: { employee: Employee; score: number } | null = null;

  for (const emp of employees) {
    if (!emp.foto_base64) continue;
    try {
      const result = await compareImagesLocally(imageBase64, emp.foto_base64);
      if (result.success && result.match_score !== undefined) {
        if (!bestMatch || result.match_score > bestMatch.score) {
          bestMatch = { employee: emp, score: result.match_score };
        }
      }
    } catch (err) {
      console.error(`[IdentifyByFace] Error comparing with ${emp.nome}:`, err);
    }
  }

  return bestMatch;
}

async function fetchEmployeeByMatricula(matricula: string): Promise<Employee | null> {
  try {
    const { data, error } = await supabase
      .from('employees').select('*').eq('matricula', matricula).eq('ativo', true).maybeSingle();
    if (error) throw error;
    if (data) {
      const employee = data as unknown as Employee;
      try { await cacheEmployee(employee); } catch {}
      return employee;
    }
    return null;
  } catch (err) {
    console.error('Supabase fetch failed, trying offline cache:', err);
    const { getEmployeeByMatricula } = await import('@/services/offlineStorage');
    return getEmployeeByMatricula(matricula);
  }
}

async function fetchTodayPunches(employeeId: string): Promise<Punch[]> {
  const today = new Date().toISOString().split('T')[0];
  try {
    const { data, error } = await supabase
      .from('punches').select('*').eq('employee_id', employeeId)
      .gte('timestamp', `${today}T00:00:00`).lte('timestamp', `${today}T23:59:59`)
      .order('timestamp', { ascending: true });
    if (error) throw error;
    return (data || []) as unknown as Punch[];
  } catch { return []; }
}

async function createPunchRecord(data: {
  employee_id: string; type: Punch['type']; lat?: number; lng?: number; foto_base64?: string;
}): Promise<Punch & { nsr?: number }> {
  const timestamp = new Date().toISOString();
  const hashData = `${data.employee_id}|${timestamp}|${data.type}|${data.lat || ''}|${data.lng || ''}`;
  const hash = await generatePunchHash(hashData);

  const punch: any = {
    employee_id: data.employee_id, timestamp, type: data.type,
    lat: data.lat ?? null, lng: data.lng ?? null, hash,
    foto_base64: data.foto_base64 ?? null, synced: true,
  };

  try {
    const { data: inserted, error } = await supabase.from('punches').insert(punch).select().single();
    if (error) throw error;
    return inserted as any;
  } catch (err) {
    console.error('Failed to save punch online, saving offline:', err);
    const offlinePunch: Punch = {
      ...punch, id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      synced: false, created_at: timestamp,
    };
    await saveOfflinePunch(offlinePunch);
    return offlinePunch;
  }
}

export function KioskMode() {
  const [state, setState] = useState<KioskState>({ step: 'IDENTIFY' });
  const [fallbackMatricula, setFallbackMatricula] = useState('');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [todayPunches, setTodayPunches] = useState<Punch[]>([]);
  const [pendingSyncs, setPendingSyncs] = useState(0);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [lastNsr, setLastNsr] = useState<number | null>(null);
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [pin, setPin] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [autoCapCountdown, setAutoCapCountdown] = useState<number | null>(null);
  const [identifyingStatus, setIdentifyingStatus] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const autoCapTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sync loop + cache employees on mount
  useEffect(() => {
    cacheAllEmployees();
    fetchFacialEmployees(); // pre-cache facial employees
    startSyncLoop((count) => { console.log(`Synced ${count} punches`); });
    return () => stopSyncLoop();
  }, []);

  // Fullscreen on mount
  useEffect(() => {
    const enterFullscreen = async () => {
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch {}
    };
    enterFullscreen();
  }, []);

  // Prevent navigation keys
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['F5', 'F11', 'F12'].includes(e.key) || (e.ctrlKey && ['r', 'w', 'l'].includes(e.key.toLowerCase()))) {
        e.preventDefault();
      }
      if (e.key === 'Escape') { e.preventDefault(); setShowPinDialog(true); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Sync status polling
  useEffect(() => {
    const check = async () => {
      try {
        const status = await getSyncStatus();
        setPendingSyncs(status.pending);
        setIsOnline(status.isOnline);
      } catch {}
    };
    check();
    const interval = setInterval(check, 5000);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { clearInterval(interval); window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, []);

  useEffect(() => {
    return () => { if (stream) stream.getTracks().forEach(t => t.stop()); };
  }, [stream]);

  // Auto-capture countdown
  useEffect(() => {
    if (state.step === 'CAMERA') {
      setAutoCapCountdown(3);
      let count = 3;
      autoCapTimerRef.current = setInterval(() => {
        count--;
        if (count <= 0) {
          clearInterval(autoCapTimerRef.current!);
          autoCapTimerRef.current = null;
          setAutoCapCountdown(null);
          handleCapture();
        } else {
          setAutoCapCountdown(count);
        }
      }, 1000);
    } else {
      if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
      setAutoCapCountdown(null);
    }
    return () => {
      if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step]);

  const startCamera = useCallback(async () => {
    const mediaStream = await requestCameraPermission();
    if (mediaStream && videoRef.current) { videoRef.current.srcObject = mediaStream; setStream(mediaStream); }
  }, []);

  const stopCamera = useCallback(() => {
    if (stream) { stream.getTracks().forEach(t => t.stop()); setStream(null); }
  }, [stream]);

  // New: "Identificar" opens camera directly (no matricula)
  const handleIdentify = async () => {
    setState({ step: 'CAMERA' });
    await startCamera();
  };

  // After capture, compare with ALL facial employees
  const handleCapture = async () => {
    if (!videoRef.current) return;
    if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
    setAutoCapCountdown(null);

    const imageBase64 = captureFrame(videoRef.current);
    if (!imageBase64) {
      setState({ step: 'ERROR', errorMessage: 'Câmera não está pronta.' });
      BEEP_ERROR();
      setTimeout(() => { setState({ step: 'CAMERA' }); }, 2000);
      return;
    }

    setState({ step: 'PROCESSING' });
    setIdentifyingStatus('Comparando biometria facial...');

    const match = await identifyByFace(imageBase64);

    if (match) {
      const punches = await fetchTodayPunches(match.employee.id);
      setTodayPunches(punches);
      await registerPunch(match.employee, imageBase64, punches.length);
    } else {
      BEEP_ERROR();
      stopCamera();
      setState({ step: 'ERROR', errorMessage: 'Não foi possível identificar o funcionário pela biometria facial.' });
      setFallbackMatricula('');
    }
  };

  const registerPunch = async (employee: Employee, foto_base64?: string, punchesCount?: number) => {
    const punchTypes: Punch['type'][] = ['ENTRADA', 'INICIO_INTERVALO', 'FIM_INTERVALO', 'SAIDA'];
    const count = punchesCount !== undefined ? punchesCount : todayPunches.length;
    const nextType = punchTypes[count % 4];
    let lat: number | undefined, lng: number | undefined;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 }));
      lat = pos.coords.latitude; lng = pos.coords.longitude;
    } catch {}
    const punch = await createPunchRecord({ employee_id: employee.id, type: nextType, lat, lng, foto_base64 });
    setLastNsr((punch as any).nsr || null);
    BEEP_SUCCESS();
    setState({ step: 'SUCCESS', employee, lastPunch: punch });
    stopCamera();
    setTimeout(() => { setState({ step: 'IDENTIFY' }); setTodayPunches([]); setLastNsr(null); }, 5000);
  };

  // Fallback: register by matricula (no photo)
  const handleFallbackByMatricula = async () => {
    if (!fallbackMatricula.trim()) return;
    setState({ step: 'PROCESSING' });
    setIdentifyingStatus('Buscando funcionário...');
    const employee = await fetchEmployeeByMatricula(fallbackMatricula.trim());
    if (!employee) {
      setState({ step: 'ERROR', errorMessage: 'Funcionário não encontrado.' });
      BEEP_ERROR();
      return;
    }
    if (!employee.ativo) {
      setState({ step: 'ERROR', errorMessage: 'Funcionário inativo.' });
      BEEP_ERROR();
      return;
    }
    const punches = await fetchTodayPunches(employee.id);
    setTodayPunches(punches);
    await registerPunch(employee, undefined, punches.length);
  };

  const handleCancel = () => {
    if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
    stopCamera(); setState({ step: 'IDENTIFY' }); setTodayPunches([]);
  };

  const handlePinExit = () => {
    const savedPin = localStorage.getItem('pontowebpro_kiosk_pin') || '1234';
    if (pin === savedPin) {
      if (document.fullscreenElement) document.exitFullscreen();
      window.location.hash = '#/dashboard';
    }
    setPin(''); setShowPinDialog(false);
  };

  const formatTime = (date: Date) => date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const formatDate = (date: Date) => date.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });

  const isCamera = state.step === 'CAMERA';

  return (
    <div className="kiosk-mode flex flex-col items-center justify-center p-8">
      {/* Header */}
      <div className="absolute top-8 left-8 flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center">
          <Clock className="w-7 h-7 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">PontoWeb Pro</h1>
          <p className="text-sm text-white/60">REP-P Digital</p>
        </div>
      </div>

      {/* Status badges */}
      <div className="absolute top-8 right-8 flex items-center gap-3">
        {pendingSyncs > 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-warning/20 text-warning border border-warning/30">
            <CloudOff className="w-4 h-4" />
            <span className="text-sm font-medium">{pendingSyncs} pendente(s)</span>
          </div>
        )}
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-full border",
          isOnline ? "bg-success/20 text-success border-success/30" : "bg-destructive/20 text-destructive border-destructive/30"
        )}>
          {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
          <span className="text-sm font-medium">{isOnline ? 'Online' : 'Offline'}</span>
        </div>
        <button onClick={() => setShowPinDialog(true)} className="p-2 rounded-full hover:bg-white/10 transition-colors" title="Sair do Quiosque">
          <Lock className="w-4 h-4 text-white/40" />
        </button>
      </div>

      {/* Clock */}
      <div className="text-center mb-12">
        <div className="font-mono text-[128px] font-bold text-white tracking-tighter leading-none mb-2">{formatTime(currentTime)}</div>
        <div className="text-2xl text-white/70 capitalize">{formatDate(currentTime)}</div>
      </div>

      {/* Main Card */}
      <div className={cn("kiosk-card p-8 w-full", isCamera ? "max-w-2xl" : "max-w-md")}>
        {state.step === 'IDENTIFY' && (
          <div className="space-y-6">
            <div className="text-center">
              <Fingerprint className="w-16 h-16 mx-auto text-primary mb-4" />
              <h2 className="text-2xl font-semibold text-white">Registrar Ponto</h2>
              <p className="text-white/60 mt-1">Clique para identificação facial</p>
            </div>
            <Button onClick={handleIdentify} className="w-full h-14 text-lg" size="lg">
              <Camera className="mr-2 h-5 w-5" /> Identificar
            </Button>
          </div>
        )}

        {state.step === 'CAMERA' && (
          <div className="space-y-6">
            <div className="text-center">
              <h2 className="text-xl font-semibold text-white">Identificação Facial</h2>
              <p className="text-white/60">
                {autoCapCountdown !== null 
                  ? <span className="text-primary font-bold">Capturando em {autoCapCountdown}...</span>
                  : 'Posicione seu rosto no centro'}
              </p>
            </div>
            <div className="relative aspect-[16/10] bg-black rounded-xl overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <ellipse cx="50" cy="45" rx="25" ry="35" fill="none" stroke="currentColor" strokeWidth="0.5" className="text-primary face-overlay" strokeDasharray="5,3" />
              </svg>
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="scan-line absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent opacity-80" />
              </div>
              {autoCapCountdown !== null && (
                <div className="absolute top-4 right-4 w-12 h-12 rounded-full bg-primary/80 flex items-center justify-center">
                  <span className="text-2xl font-bold text-primary-foreground">{autoCapCountdown}</span>
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={handleCancel} className="flex-1 h-12 border-white/20 text-white hover:bg-white/10">Cancelar</Button>
              <Button onClick={handleCapture} className="flex-1 h-12"><Camera className="mr-2 h-5 w-5" /> Capturar</Button>
            </div>
          </div>
        )}

        {state.step === 'PROCESSING' && (
          <div className="text-center space-y-4 py-8">
            <Loader2 className="w-16 h-16 mx-auto text-primary animate-spin" />
            <h2 className="text-xl font-semibold text-white">Processando...</h2>
            <p className="text-white/60">{identifyingStatus || 'Validando biometria facial'}</p>
          </div>
        )}

        {state.step === 'SUCCESS' && (
          <div className="text-center space-y-4 py-4">
            <CheckCircle2 className="w-20 h-20 mx-auto text-success" />
            <h2 className="text-2xl font-bold text-white">Ponto Registrado!</h2>
            <p className="text-white/80">{state.employee?.nome}</p>
            <div className="text-4xl font-mono text-primary">{state.lastPunch?.timestamp.split('T')[1].substring(0, 8)}</div>
            <div className="mt-4 p-3 rounded-lg bg-white/5 border border-white/10 text-left space-y-1">
              <div className="flex items-center gap-2 mb-2">
                <FileText className="w-4 h-4 text-primary" />
                <span className="text-xs font-semibold text-white/80 uppercase tracking-wider">Comprovante de Registro</span>
              </div>
              <div className="text-xs text-white/60 space-y-0.5">
                {lastNsr && <p>NSR: <span className="text-white font-mono">{lastNsr}</span></p>}
                <p>CPF: <span className="text-white">{state.employee?.cpf}</span></p>
                <p>Horário: <span className="text-white font-mono">{state.lastPunch?.timestamp.split('T')[1].substring(0, 8)}</span></p>
                <p>Hash: <span className="text-white font-mono text-[10px]">{state.lastPunch?.hash.substring(0, 16)}...</span></p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-success/20 text-success">
              <MapPin className="w-4 h-4" /> Localização registrada
            </div>
          </div>
        )}

        {state.step === 'ERROR' && (
          <div className="text-center space-y-4 py-4">
            <XCircle className="w-20 h-20 mx-auto text-destructive" />
            <h2 className="text-2xl font-bold text-white">Erro na Identificação</h2>
            <p className="text-white/80">{state.errorMessage}</p>

            {/* Fallback: matricula input */}
            <div className="mt-6 space-y-3 pt-4 border-t border-white/10">
              <p className="text-sm text-white/50">Registrar por matrícula:</p>
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Matrícula"
                  value={fallbackMatricula}
                  onChange={e => setFallbackMatricula(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleFallbackByMatricula()}
                  className="text-center text-lg h-12 bg-white/10 border-white/20 text-white placeholder:text-white/40"
                  autoFocus
                />
                <Button onClick={handleFallbackByMatricula} className="h-12 px-6">
                  <User className="mr-2 h-4 w-4" /> Registrar
                </Button>
              </div>
            </div>

            <Button variant="outline" onClick={() => setState({ step: 'IDENTIFY' })} className="w-full mt-2 border-white/20 text-white hover:bg-white/10">
              Tentar Novamente
            </Button>
          </div>
        )}
      </div>

      {/* Bottom bar: History button */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2">
        <button
          onClick={() => setShowHistory(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white/60 hover:text-white transition-colors text-sm"
        >
          <History className="w-4 h-4" /> Histórico do Dia
        </button>
      </div>

      {/* PIN Exit Dialog */}
      {showPinDialog && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50" onClick={() => setShowPinDialog(false)}>
          <div className="bg-card p-6 rounded-xl w-80 space-y-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-center">Sair do Quiosque</h3>
            <p className="text-sm text-muted-foreground text-center">Digite o PIN de acesso</p>
            <Input type="password" maxLength={6} placeholder="PIN" value={pin} onChange={e => setPin(e.target.value)} onKeyDown={e => e.key === 'Enter' && handlePinExit()} className="text-center text-2xl tracking-[0.5em]" autoFocus />
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setShowPinDialog(false); setPin(''); }} className="flex-1">Cancelar</Button>
              <Button onClick={handlePinExit} className="flex-1">Confirmar</Button>
            </div>
          </div>
        </div>
      )}

      {/* History Dialog */}
      <KioskHistory open={showHistory} onClose={() => setShowHistory(false)} />
    </div>
  );
}

export default KioskMode;
