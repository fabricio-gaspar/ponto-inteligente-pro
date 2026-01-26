import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, CheckCircle2, XCircle, Loader2, Clock, User, MapPin, Fingerprint, Wifi, WifiOff, CloudOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Employee, KioskState, Punch } from '@/types';
import { getEmployeeByMatricula, createPunch, getTodayPunchesByEmployee } from '@/services/databaseService';
import { compareFaces, captureFrame, requestCameraPermission } from '@/services/geminiService';
import { getSyncStatus } from '@/services/offlineStorage';

const BEEP_SUCCESS = () => {
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const osc = ctx.createOscillator();
  osc.frequency.value = 880;
  osc.connect(ctx.destination);
  osc.start();
  setTimeout(() => osc.stop(), 150);
};

const BEEP_ERROR = () => {
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const osc = ctx.createOscillator();
  osc.frequency.value = 220;
  osc.connect(ctx.destination);
  osc.start();
  setTimeout(() => osc.stop(), 300);
};

export function KioskMode() {
  const [state, setState] = useState<KioskState>({ step: 'IDENTIFY' });
  const [matricula, setMatricula] = useState('');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [todayPunches, setTodayPunches] = useState<Punch[]>([]);
  const [pendingSyncs, setPendingSyncs] = useState(0);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Clock update
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sync status polling
  useEffect(() => {
    const checkSyncStatus = async () => {
      try {
        const status = await getSyncStatus();
        setPendingSyncs(status.pending);
        setIsOnline(status.isOnline);
      } catch (e) {
        console.error('Error checking sync status:', e);
      }
    };
    
    checkSyncStatus();
    const interval = setInterval(checkSyncStatus, 5000);
    
    // Online/offline events
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
  }, [stream]);

  const startCamera = useCallback(async () => {
    const mediaStream = await requestCameraPermission();
    if (mediaStream && videoRef.current) {
      videoRef.current.srcObject = mediaStream;
      setStream(mediaStream);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      setStream(null);
    }
  }, [stream]);

  const handleIdentify = async () => {
    if (!matricula.trim()) return;
    
    const employee = getEmployeeByMatricula(matricula.trim());
    if (!employee) {
      setState({ step: 'ERROR', errorMessage: 'Funcionário não encontrado' });
      BEEP_ERROR();
      setTimeout(() => setState({ step: 'IDENTIFY' }), 3000);
      return;
    }

    if (!employee.ativo) {
      setState({ step: 'ERROR', errorMessage: 'Funcionário inativo' });
      BEEP_ERROR();
      setTimeout(() => setState({ step: 'IDENTIFY' }), 3000);
      return;
    }

    const punches = getTodayPunchesByEmployee(employee.id);
    setTodayPunches(punches);
    setState({ step: 'CAMERA', employee });
    setMatricula('');
    await startCamera();
  };

  const handleCapture = async () => {
    if (!videoRef.current || !state.employee) return;
    
    setState(prev => ({ ...prev, step: 'PROCESSING' }));
    
    const imageBase64 = captureFrame(videoRef.current);
    const result = await compareFaces(imageBase64, state.employee.foto_base64);
    
    if (result.success) {
      // Determina tipo de batida
      const punchTypes: Punch['type'][] = ['ENTRADA', 'INICIO_INTERVALO', 'FIM_INTERVALO', 'SAIDA'];
      const nextType = punchTypes[todayPunches.length % 4];
      
      // Obtém geolocalização
      let lat: number | undefined, lng: number | undefined;
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => 
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 })
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch {}
      
      const punch = await createPunch({
        employee_id: state.employee.id,
        type: nextType,
        lat, lng,
        foto_base64: imageBase64
      });
      
      BEEP_SUCCESS();
      setState({ step: 'SUCCESS', employee: state.employee, lastPunch: punch });
      stopCamera();
      
      setTimeout(() => {
        setState({ step: 'IDENTIFY' });
        setTodayPunches([]);
      }, 4000);
    } else {
      BEEP_ERROR();
      setState({ step: 'ERROR', employee: state.employee, errorMessage: result.message });
      setTimeout(() => setState({ step: 'CAMERA', employee: state.employee }), 3000);
    }
  };

  const handleCancel = () => {
    stopCamera();
    setState({ step: 'IDENTIFY' });
    setMatricula('');
    setTodayPunches([]);
  };

  const formatTime = (date: Date) => date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const formatDate = (date: Date) => date.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });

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

      {/* Status badges - Top right */}
      <div className="absolute top-8 right-8 flex items-center gap-3">
        {pendingSyncs > 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-warning/20 text-warning border border-warning/30">
            <CloudOff className="w-4 h-4" />
            <span className="text-sm font-medium">{pendingSyncs} pendente(s)</span>
          </div>
        )}
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-full border",
          isOnline 
            ? "bg-success/20 text-success border-success/30" 
            : "bg-destructive/20 text-destructive border-destructive/30"
        )}>
          {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
          <span className="text-sm font-medium">{isOnline ? 'Online' : 'Offline'}</span>
        </div>
      </div>

      {/* Clock */}
      <div className="text-center mb-12">
        <div className="font-mono text-[128px] font-bold text-white tracking-tighter leading-none mb-2">
          {formatTime(currentTime)}
        </div>
        <div className="text-2xl text-white/70 capitalize">{formatDate(currentTime)}</div>
      </div>

      {/* Main Card */}
      <div className="kiosk-card p-8 w-full max-w-md">
        {state.step === 'IDENTIFY' && (
          <div className="space-y-6">
            <div className="text-center">
              <Fingerprint className="w-16 h-16 mx-auto text-primary mb-4" />
              <h2 className="text-2xl font-semibold text-white">Registrar Ponto</h2>
              <p className="text-white/60 mt-1">Digite sua matrícula para continuar</p>
            </div>
            <Input
              type="text"
              placeholder="Matrícula"
              value={matricula}
              onChange={(e) => setMatricula(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleIdentify()}
              className="text-center text-2xl h-14 bg-white/10 border-white/20 text-white placeholder:text-white/40"
              autoFocus
            />
            <Button onClick={handleIdentify} className="w-full h-14 text-lg" size="lg">
              <User className="mr-2 h-5 w-5" /> Identificar
            </Button>
          </div>
        )}

        {(state.step === 'CAMERA' || state.step === 'PROCESSING') && (
          <div className="space-y-6">
            <div className="text-center">
              <h2 className="text-xl font-semibold text-white">{state.employee?.nome}</h2>
              <p className="text-white/60">Posicione seu rosto no centro</p>
            </div>
            <div className="relative aspect-[4/3] bg-black rounded-xl overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <ellipse cx="50" cy="45" rx="25" ry="35" fill="none" stroke="currentColor" strokeWidth="0.5" className="text-primary face-overlay" strokeDasharray="5,3" />
              </svg>
              {/* Scan line animation */}
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="scan-line absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent opacity-80" />
              </div>
              {state.step === 'PROCESSING' && (
                <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                  <Loader2 className="w-16 h-16 text-primary animate-spin" />
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={handleCancel} className="flex-1 h-12 border-white/20 text-white hover:bg-white/10">Cancelar</Button>
              <Button onClick={handleCapture} disabled={state.step === 'PROCESSING'} className="flex-1 h-12">
                <Camera className="mr-2 h-5 w-5" /> Bater Ponto
              </Button>
            </div>
          </div>
        )}

        {state.step === 'SUCCESS' && (
          <div className="text-center space-y-4 py-4">
            <CheckCircle2 className="w-20 h-20 mx-auto text-success" />
            <h2 className="text-2xl font-bold text-white">Ponto Registrado!</h2>
            <p className="text-white/80">{state.employee?.nome}</p>
            <div className="text-4xl font-mono text-primary">{state.lastPunch?.timestamp.split('T')[1].substring(0, 8)}</div>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-success/20 text-success">
              <MapPin className="w-4 h-4" /> Localização registrada
            </div>
          </div>
        )}

        {state.step === 'ERROR' && (
          <div className="text-center space-y-4 py-4">
            <XCircle className="w-20 h-20 mx-auto text-destructive" />
            <h2 className="text-2xl font-bold text-white">Erro</h2>
            <p className="text-white/80">{state.errorMessage}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default KioskMode;
