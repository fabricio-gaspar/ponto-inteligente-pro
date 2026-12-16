import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Loader2, X } from 'lucide-react';
import { FaceCapturePreview } from './FaceCapturePreview';
import { captureFrame as encodeFrame } from './captureFrame';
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
  onRetryIdentification?: () => void;
}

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
  onRetryIdentification,
}: BiometricLivenessProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(initialStream);
  const [session, setSession] = useState<CreatedSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<CapturePhase>('ready');
  const [checking, setChecking] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const autoStartedRef = useRef(false);
  const runRef = useRef(0);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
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
        width: { ideal: 720, max: 1280 },
        height: { ideal: 960, max: 1280 },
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
  }, []);

  const captureFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth < 1 || video.videoHeight < 1) {
      throw new Error('A câmera ainda não está pronta.');
    }
    return encodeFrame(video, canvas);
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
    if (onRetryIdentification) {
      stopCamera();
      onRetryIdentification();
      return;
    }
    autoStartedRef.current = false;
    setError(null);
    setSession(null);
    setChecking(false);
    setPhase('ready');
    setSessionAttempt((previous) => previous + 1);
  }, [onRetryIdentification, stopCamera]);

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
    <FaceCapturePreview videoRef={videoRef} label="Prévia da câmera para prova de vida"
      status={instruction} busy={checking} onCancel={cancel}>
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      {!autoStart && <div className="face-capture__actions"><Button size="lg" className="w-full" disabled={checking} onClick={handleStart}>
        {checking ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {phase === 'upload' ? 'Validando' : 'Capturando'}</> : <><Camera className="mr-2 h-4 w-4" /> Iniciar validação facial</>}
      </Button></div>}
    </FaceCapturePreview>
  );
}
