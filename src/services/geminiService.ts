/**
 * Serviço de Biometria Facial - Comparação Local (sem IA)
 */

import { compareImagesLocally, analyzeImageLocally } from './localFacialCompare';

export interface FacialValidationResult {
  success: boolean;
  confidence: number;
  message: string;
  liveness_check: boolean;
  face_detected: boolean;
  match_score?: number;
}

export interface FacialAnalysis {
  has_face: boolean;
  face_count: number;
  face_quality: 'LOW' | 'MEDIUM' | 'HIGH';
  lighting_quality: 'POOR' | 'ADEQUATE' | 'GOOD';
  occlusion_detected: boolean;
  liveness_score: number;
}

/**
 * Analisa imagem facial localmente (detecção + qualidade)
 */
export const analyzeFacialImage = async (
  imageBase64: string
): Promise<FacialAnalysis> => {
  return analyzeImageLocally(imageBase64);
};

/**
 * Comparação facial local (captura vs cadastro)
 */
export const compareFaces = async (
  capturedImageBase64: string,
  registeredImageBase64: string | undefined
): Promise<FacialValidationResult> => {
  if (!registeredImageBase64) {
    const analysis = await analyzeImageLocally(capturedImageBase64);
    return {
      success: analysis.has_face && analysis.liveness_score > 0.5,
      confidence: analysis.liveness_score,
      message: analysis.has_face
        ? 'Rosto detectado. Registro sem foto de referência.'
        : 'Nenhum rosto detectado na imagem.',
      liveness_check: analysis.liveness_score > 0.5,
      face_detected: analysis.has_face,
      match_score: undefined,
    };
  }

  return compareImagesLocally(capturedImageBase64, registeredImageBase64);
};

/**
 * Verifica se a câmera está disponível
 */
export const checkCameraAvailability = async (): Promise<boolean> => {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some(device => device.kind === 'videoinput');
  } catch {
    return false;
  }
};

/**
 * Solicita permissão de câmera
 */
export const requestCameraPermission = async (): Promise<MediaStream | null> => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user'
      }
    });
    return stream;
  } catch (error) {
    console.error('Erro ao acessar câmera:', error);
    return null;
  }
};

/**
 * Captura frame do vídeo como base64
 */
export const captureFrame = (video: HTMLVideoElement, maxResolution?: number): string => {
  if (!video.videoWidth || !video.videoHeight) return '';
  
  const canvas = document.createElement('canvas');
  
  if (maxResolution && (video.videoWidth > maxResolution || video.videoHeight > maxResolution)) {
    const scale = maxResolution / Math.max(video.videoWidth, video.videoHeight);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
  } else {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
};

/**
 * Gera narrativa de auditoria via IA
 */
export const generateAuditNarrative = async (
  employeeName: string,
  punches: Array<{ timestamp: string; type: string }>,
  anomalies: string[]
): Promise<string> => {
  if (anomalies.length === 0) {
    return `O funcionário ${employeeName} realizou ${punches.length} marcações no período sem irregularidades identificadas.`;
  }
  
  return `O funcionário ${employeeName} apresenta ${anomalies.length} ponto(s) de atenção no período analisado: ${anomalies.join('; ')}. Recomenda-se verificação manual.`;
};

/**
 * Compara rosto capturado com imagem registrada usando Edge Function (IA)
 * Usado como fallback quando a comparação local é ambígua.
 */
export const compareFacesWithAI = async (
  capturedImageBase64: string,
  registeredImageBase64: string
): Promise<FacialValidationResult> => {
  try {
    const { supabase } = await import('@/integrations/supabase/client');
    const { data, error } = await supabase.functions.invoke('facial-compare', {
      body: {
        captured_image: capturedImageBase64,
        registered_image: registeredImageBase64,
        mode: 'compare',
      },
    });

    if (error) throw error;

    return {
      success: data.success ?? false,
      confidence: data.confidence ?? 0,
      message: data.message ?? 'Erro na comparação via IA',
      liveness_check: data.liveness_check ?? false,
      face_detected: data.face_detected ?? false,
      match_score: data.match_score ?? data.confidence ?? 0,
    };
  } catch (err) {
    console.error('[compareFacesWithAI] Error:', err);
    return {
      success: false,
      confidence: 0,
      message: 'Falha na verificação por IA. Tente novamente.',
      liveness_check: false,
      face_detected: false,
      match_score: 0,
    };
  }
};
