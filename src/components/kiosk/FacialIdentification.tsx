import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { kioskDeviceHeaders } from '@/services/kioskDeviceService';
import { requireActiveOrganizationId } from '@/services/organizationScope';
import type { BiometricScope } from '@/services/terminalClient';

export interface IdentifiedEmployee {
  employeeId: string;
  employeeName: string;
  companyId: string;
}

interface Props {
  companyId: string;
  scope?: BiometricScope;
  stream: MediaStream;
  onIdentified: (employee: IdentifiedEmployee) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}

async function responseDetails(error: unknown): Promise<{message:string;code?:string}> {
  if (error && typeof error === 'object' && 'context' in error) {
    const response = (error as { context?: Response }).context;
    try {
      const body = await response?.clone().json() as { error?: unknown; code?: unknown } | undefined;
      if (typeof body?.error === 'string') return {message:body.error,code:typeof body.code==='string'?body.code:undefined};
    } catch { /* Keep the safe generic message. */ }
  }
  return {message:'Não foi possível identificar seu rosto. Tente novamente.'};
}

export function FacialIdentification({ companyId, scope, stream, onIdentified, onError, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [captureStatus,setCaptureStatus]=useState('Preparando câmera...');
  const callbacks = useRef({ onIdentified, onError });
  callbacks.current = { onIdentified, onError };

  useEffect(() => {
    let active = true;
    let handedOff = false;
    const identify = async () => {
      try {
        const video = videoRef.current;
        if (!video) throw new Error('Não foi possível abrir a prévia da câmera.');
        video.srcObject = stream;
        await video.play();
        await new Promise<void>((resolve, reject) => {
          const deadline = window.setTimeout(() => reject(new Error('A câmera não ficou pronta a tempo.')), 8_000);
          const check = () => {
            if (!active) return;
            if (video.videoWidth > 0 && video.videoHeight > 0) {
              window.clearTimeout(deadline);
              resolve();
            } else {
              window.requestAnimationFrame(check);
            }
          };
          check();
        });
        // Give the person time to center their face before the first frame.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 2_500));
        if (!active) return;
        for (let attempt=0;attempt<3;attempt+=1) {
          if (!active) return;
          setCaptureStatus(attempt===0?'Identificando...':'Ajustando a captura. Continue olhando para a câmera...');
          const canvas = document.createElement('canvas');
          const scale = Math.min(640 / video.videoWidth, 480 / video.videoHeight, 1);
          canvas.width = Math.max(64, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(64, Math.round(video.videoHeight * scale));
          const context = canvas.getContext('2d', { alpha: false });
          if (!context) throw new Error('Não foi possível capturar a imagem.');
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          let quality = 0.82;
          let frame = canvas.toDataURL('image/jpeg', quality);
          while (frame.length > 333_000 && quality > 0.45) { quality -= 0.08; frame = canvas.toDataURL('image/jpeg', quality); }
          if (frame.length > 333_000) throw new Error('Imagem capturada muito grande.');
          const { data, error } = await (scope?.client || supabase).functions.invoke<IdentifiedEmployee>('biometric-session', {
            headers: scope ? {} : kioskDeviceHeaders(),
            body: { action: 'identify', organizationId: scope?.organizationId || requireActiveOrganizationId(), companyId, frame },
          });
          if (error || !data?.employeeId || !data.employeeName || data.companyId !== companyId) {
            const failure=await responseDetails(error);
            if(attempt<2 && ['FACE_NOT_IDENTIFIED','FACE_IDENTIFICATION_FAILED','INVALID_BIOMETRIC_CAPTURE'].includes(failure.code||'')) {
              await new Promise<void>(resolve=>window.setTimeout(resolve,900));
              continue;
            }
            throw new Error(failure.message);
          }
          if (!active) return;
          handedOff = true;
          callbacks.current.onIdentified(data);
          return;
        }
      } catch (cause) {
        if (active) callbacks.current.onError(cause instanceof Error ? cause.message : 'Identificação não concluída.');
      }
    };
    void identify();
    return () => {
      active = false;
      if (!handedOff) stream.getTracks().forEach((track) => track.stop());
    };
  }, [companyId, scope, stream]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-white">Reconhecimento facial</h2>
        <Button size="icon" variant="ghost" onClick={onCancel} aria-label="Cancelar">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black">
        <video ref={videoRef} className="aspect-video w-full object-cover" playsInline muted autoPlay
          aria-label="Prévia da câmera para reconhecimento facial" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-4/5 w-3/5 rounded-[45%] border-2 border-primary/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]" />
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-black/65 px-4 py-3 text-center text-sm text-white">
          Posicione seu rosto na área indicada e olhe para a câmera.
        </div>
      </div>
      <p className="flex items-center justify-center gap-2 text-sm text-white/70" role="status">
        <Loader2 className="h-4 w-4 animate-spin" /> {captureStatus}
      </p>
    </div>
  );
}
