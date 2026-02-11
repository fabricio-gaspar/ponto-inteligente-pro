/**
 * Gemini AI Service - Biometria Facial Real via Edge Function
 */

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

const FACIAL_COMPARE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/facial-compare`;

/**
 * Analisa imagem facial via IA real (detecção + liveness)
 */
export const analyzeFacialImage = async (
  imageBase64: string
): Promise<FacialAnalysis> => {
  try {
    const response = await fetch(FACIAL_COMPARE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({
        captured_image: imageBase64,
        mode: 'analyze',
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      console.error('Facial analysis error:', response.status, err);
      throw new Error(err.error || 'Erro na análise facial');
    }

    return await response.json();
  } catch (error) {
    console.error('analyzeFacialImage error:', error);
    // Fallback seguro - rejeita
    return {
      has_face: false,
      face_count: 0,
      face_quality: 'LOW',
      lighting_quality: 'POOR',
      occlusion_detected: true,
      liveness_score: 0,
    };
  }
};

/**
 * Comparação facial real via IA (captura vs cadastro)
 */
export const compareFaces = async (
  capturedImageBase64: string,
  registeredImageBase64: string | undefined
): Promise<FacialValidationResult> => {
  try {
    if (!registeredImageBase64) {
      // Sem foto cadastrada - apenas analisa detecção
      const analysis = await analyzeFacialImage(capturedImageBase64);
      return {
        success: analysis.has_face && analysis.liveness_score > 0.7,
        confidence: analysis.liveness_score,
        message: analysis.has_face
          ? 'Rosto detectado. Registro sem foto de referência.'
          : 'Nenhum rosto detectado na imagem.',
        liveness_check: analysis.liveness_score > 0.7,
        face_detected: analysis.has_face,
        match_score: undefined,
      };
    }

    const response = await fetch(FACIAL_COMPARE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({
        captured_image: capturedImageBase64,
        registered_image: registeredImageBase64,
        mode: 'compare',
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const status = response.status;
      if (status === 429) {
        throw new Error('Rate limit atingido. Aguarde alguns segundos.');
      }
      if (status === 402) {
        throw new Error('Créditos insuficientes para validação biométrica.');
      }
      throw new Error(err.error || 'Erro na comparação facial');
    }

    return await response.json();
  } catch (error) {
    console.error('compareFaces error:', error);
    return {
      success: false,
      confidence: 0,
      message: error instanceof Error ? error.message : 'Erro na validação biométrica.',
      liveness_check: false,
      face_detected: false,
      match_score: 0,
    };
  }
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
export const captureFrame = (video: HTMLVideoElement): string => {
  if (!video.videoWidth || !video.videoHeight) return '';
  
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  
  ctx.drawImage(video, 0, 0);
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
  // Mantém mock simples - não necessita IA multimodal
  if (anomalies.length === 0) {
    return `O funcionário ${employeeName} realizou ${punches.length} marcações no período sem irregularidades identificadas.`;
  }
  
  return `O funcionário ${employeeName} apresenta ${anomalies.length} ponto(s) de atenção no período analisado: ${anomalies.join('; ')}. Recomenda-se verificação manual.`;
};
