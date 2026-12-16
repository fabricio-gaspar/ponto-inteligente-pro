import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from '@/services/organizationScope';
import { kioskDeviceHeaders } from '@/services/kioskDeviceService';
import type { BiometricScope } from '@/services/terminalClient';

type CapturePhase = 'ready' | 'capture' | 'upload';

interface CreatedSession {
  sessionId: string;
  expiresAt: string;
}

interface BiometricLivenessProps {
  employeeId: string;
  employeeName: string;
  scope?: BiometricScope;
  initialStream?: MediaStream | null;
  autoStart?: boolean;
  onVerified: (
    sessionId: string,
    scores: { livenessConfidence: number; faceConfidence: number },
    learningFrame: string,
  ) => Promise<void> | void;
  onCancel: () => void;
}

const MAX_FRAME_DATA_URL_LENGTH = 333_000;

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
}

async function functionErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'context' in error) {
    const context = (error as { context?: unknown }).context;
    if (
      context &&
      typeof context === 'object' &&
      'clone' in context &&
      typeof (context as { clone?: unknown }).clone === 'function'
    ) {
      try {
        const response = await (context as Response).clone();
        const payload = await response.json() as { error?: unknown };
        if (typeof payload.error === 'string' && payload.error.trim()) {
          return payload.error;
        }
      } catch {
        // Keep the safe generic message if the response body is unavailable.
      }
    }
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

export function BiometricLiveness({
  employeeId,
  employeeName,
  scope,
  initialStream = null,
  autoStart = false,
  onVerified,
  onCancel,
}: BiometricLivenessProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(initialStream);
  const [session, setSession] = useState<CreatedSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<CapturePhase>('ready');
  const [cameraReady, setCameraReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const autoStartedRef = useRef(false);
  const runRef = useRef(0);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
  }, []);

  useEffect(() => {
    let active = true;
    const createSession = async () => {
      try {
        const organizationId = scope?.organizationId || requireActiveOrganizationId();
        const { data, error: invocationError } =
          await (scope?.client || supabase).functions.invoke<CreatedSession>('biometric-session', {
            headers: scope ? {} : kioskDeviceHeaders(),
            body: {
              action: 'create',
              organizationId,
              employeeId,
            },
          });
        if (invocationError || !data?.sessionId || !data.expiresAt) {
          throw new Error(await functionErrorMessage(
            invocationError,
            'O provedor biométrico não iniciou a sessão.',
          ));
        }
        if (active) setSession(data);
      } catch (cause) {
        if (active) {
          stopCamera();
          setError(cause instanceof Error
            ? cause.message
            : 'Não foi possível iniciar a prova de vida.');
        }
      }
    };
    void createSession();
    return () => {
      active = false;
      runRef.current += 1;
      stopCamera();
    };
  }, [employeeId, scope, sessionAttempt, stopCamera]);

  const startCamera = useCallback(async () => {
    if (!streamRef.current && !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador não oferece acesso seguro à câmera.');
    }
    const stream = streamRef.current || await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640, max: 1280 },
        height: { ideal: 480, max: 960 },
      },
    });
    streamRef.current = stream;
    const video = videoRef.current;
    if (!video) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      throw new Error('Não foi possível preparar a prévia da câmera.');
    }
    video.srcObject = stream;
    await video.play();
    await new Promise<void>((resolve, reject) => {
      const deadline = window.setTimeout(() => reject(new Error('A câmera não ficou pronta a tempo.')), 8_000);
      const check = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          window.clearTimeout(deadline);
          resolve();
        } else {
          window.requestAnimationFrame(check);
        }
      };
      check();
    });
    setCameraReady(true);
  }, []);

  const captureFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth < 1 || video.videoHeight < 1) {
      throw new Error('A câmera ainda não está pronta.');
    }
    const scale = Math.min(640 / video.videoWidth, 480 / video.videoHeight, 1);
    canvas.width = Math.max(64, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(64, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Não foi possível capturar a imagem.');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    let quality = 0.82;
    let frame = canvas.toDataURL('image/jpeg', quality);
    while (frame.length > MAX_FRAME_DATA_URL_LENGTH && quality > 0.45) {
      quality -= 0.08;
      frame = canvas.toDataURL('image/jpeg', quality);
    }
    if (frame.length > MAX_FRAME_DATA_URL_LENGTH) {
      throw new Error('A imagem capturada excedeu o limite seguro.');
    }
    return frame;
  }, []);

  const handleStart = useCallback(async () => {
    if (!session || checking) return;
    const run = ++runRef.current;
    const ensureActive = () => {
      if (runRef.current !== run) throw new Error('Captura cancelada.');
    };
    setError(null);
    setChecking(true);
    try {
      await startCamera();
      ensureActive();
      setPhase('capture');
      await wait(1_000);
      ensureActive();
      const first = captureFrame();
      await wait(650);
      ensureActive();
      const second = captureFrame();
      await wait(650);
      ensureActive();
      const third = captureFrame();

      setPhase('upload');
      const organizationId = scope?.organizationId || requireActiveOrganizationId();
      const { data, error: invocationError } = await (scope?.client || supabase).functions.invoke<{
        passed: boolean;
        sessionId: string;
        livenessConfidence: number;
        faceConfidence: number;
      }>('biometric-session', {
        headers: scope ? {} : kioskDeviceHeaders(),
        body: {
          action: 'result',
          organizationId,
          sessionId: session.sessionId,
          frames: [first, second, third],
        },
      });
      if (invocationError || !data?.passed) {
        throw new Error(await functionErrorMessage(
          invocationError,
          'A prova de vida ou a comparação facial não foi aprovada.',
        ));
      }
      ensureActive();
      stopCamera();
      await onVerified(session.sessionId, {
        livenessConfidence: data.livenessConfidence,
        faceConfidence: data.faceConfidence,
      }, first);
    } catch (cause) {
      if (runRef.current === run) {
        stopCamera();
        setPhase('ready');
        setError(cause instanceof Error
          ? cause.message
          : 'Não foi possível validar a biometria.');
      }
    } finally {
      if (runRef.current === run) setChecking(false);
    }
  }, [captureFrame, checking, onVerified, scope, session, startCamera, stopCamera]);

  useEffect(() => {
    if (!autoStart || !session || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void handleStart();
  }, [autoStart, handleStart, session]);

  const cancel = useCallback(() => {
    runRef.current += 1;
    stopCamera();
    onCancel();
  }, [onCancel, stopCamera]);

  const retry = useCallback(() => {
    runRef.current += 1;
    autoStartedRef.current = false;
    setError(null);
    setSession(null);
    setChecking(false);
    setPhase('ready');
    setSessionAttempt((previous) => previous + 1);
  }, []);

  if (error) {
    return (
      <div className="space-y-5 text-center">
        <AlertTriangle className="mx-auto h-14 w-14 text-destructive" />
        <div>
          <h2 className="text-xl font-semibold text-white">Validação não concluída</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-white/70">{error}</p>
        </div>
        <div className="space-y-2">
          <Button className="w-full" onClick={retry}>Tentar novamente</Button>
          <Button className="w-full" variant="outline" onClick={cancel}>
            <X className="mr-2 h-4 w-4" /> Voltar
          </Button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-4 text-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <div>
          <h2 className="text-xl font-semibold text-white">Preparando validação facial</h2>
          <p className="mt-1 text-sm text-white/60">{employeeName}</p>
        </div>
      </div>
    );
  }

  const instruction = phase === 'capture'
    ? 'Olhe para a câmera e aguarde a identificação.'
    : phase === 'upload'
    ? 'Validando no servidor…'
    : 'Posicione o rosto dentro da área e inicie.';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-white">Validação facial</h2>
          <p className="text-xs text-white/60">{employeeName}</p>
        </div>
        <Button size="icon" variant="ghost" onClick={cancel} aria-label="Cancelar">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black">
        <video
          ref={videoRef}
          className="aspect-video w-full object-cover"
          playsInline
          muted
          autoPlay
          aria-label="Prévia da câmera para prova de vida"
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-4/5 w-3/5 rounded-[45%] border-2 border-primary/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]" />
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-black/65 px-4 py-3 text-center text-sm text-white">
          {instruction}
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      <div className="flex items-center justify-between gap-3 text-xs text-white/60">
        <span>{cameraReady ? 'Câmera pronta' : 'A câmera será solicitada ao iniciar'}</span>
        <span>Validação automática</span>
      </div>

      <Button
        size="lg"
        className="w-full"
        disabled={checking}
        onClick={handleStart}
      >
        {checking ? (
          <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {phase === 'upload' ? 'Validando' : 'Capturando'}</>
        ) : (
          <><Camera className="mr-2 h-4 w-4" /> Iniciar validação facial</>
        )}
      </Button>
      <p className="text-center text-[11px] text-white/45">
        As imagens são enviadas apenas ao servidor biométrico interno para esta sessão.
      </p>
    </div>
  );
}
