import { useEffect, useRef, useState } from 'react';
import { FaceCapturePreview } from './FaceCapturePreview';
import { captureFrame } from './captureFrame';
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
          setCaptureStatus(attempt===0?'Identificando colaborador...':'Ajustando a captura. Continue olhando para a câmera...');
          const canvas = document.createElement('canvas');
          const frame = captureFrame(video, canvas);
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
            if (failure.code==='FACE_NOT_IDENTIFIED') {
              throw new Error('Rosto não identificado com segurança. Olhe de frente, aproxime-se e procure uma luz uniforme. Se o erro continuar, peça ao responsável para conferir sua foto cadastrada.');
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

  return <FaceCapturePreview videoRef={videoRef} label="Prévia da câmera para reconhecimento facial"
    status={captureStatus} busy onCancel={onCancel} />;
}
