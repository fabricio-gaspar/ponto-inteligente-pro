/**
 * Gemini AI Service - Mock para Biometria Facial
 * 
 * Este serviço simula a validação biométrica facial que será
 * implementada com Gemini 3 Flash Preview posteriormente.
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

/**
 * Simula a análise de prova de vida e detecção facial
 * Preparado para integração real com Gemini AI
 */
export const analyzeFacialImage = async (
  imageBase64: string
): Promise<FacialAnalysis> => {
  // Simula delay de processamento da IA
  await new Promise(resolve => setTimeout(resolve, 1500));
  
  // Mock: retorna análise positiva 90% das vezes
  const isValid = Math.random() > 0.1;
  
  if (!isValid) {
    return {
      has_face: false,
      face_count: 0,
      face_quality: 'LOW',
      lighting_quality: 'POOR',
      occlusion_detected: true,
      liveness_score: 0.2
    };
  }
  
  return {
    has_face: true,
    face_count: 1,
    face_quality: 'HIGH',
    lighting_quality: 'GOOD',
    occlusion_detected: false,
    liveness_score: 0.95
  };
};

/**
 * Simula comparação facial entre imagem capturada e foto cadastrada
 * Preparado para integração real com Gemini AI
 */
export const compareFaces = async (
  capturedImageBase64: string,
  registeredImageBase64: string | undefined
): Promise<FacialValidationResult> => {
  // Simula delay de processamento da IA
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  // Se não tem foto cadastrada, só verifica se detectou rosto
  if (!registeredImageBase64) {
    const analysis = await analyzeFacialImage(capturedImageBase64);
    return {
      success: analysis.has_face && analysis.liveness_score > 0.7,
      confidence: analysis.liveness_score,
      message: analysis.has_face 
        ? 'Rosto detectado. Registro sem foto de referência.' 
        : 'Nenhum rosto detectado na imagem.',
      liveness_check: analysis.liveness_score > 0.7,
      face_detected: analysis.has_face,
      match_score: undefined
    };
  }
  
  // Mock: 85% de chance de match positivo
  const matchScore = Math.random() > 0.15 ? 0.85 + Math.random() * 0.14 : 0.3 + Math.random() * 0.3;
  const isMatch = matchScore > 0.75;
  
  return {
    success: isMatch,
    confidence: matchScore,
    message: isMatch 
      ? `Identidade confirmada com ${(matchScore * 100).toFixed(1)}% de confiança.`
      : 'Não foi possível confirmar a identidade. Tente novamente.',
    liveness_check: true,
    face_detected: true,
    match_score: matchScore
  };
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
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  
  ctx.drawImage(video, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.8);
};

/**
 * Gera narrativa de auditoria via IA (mock)
 * Preparado para integração real com Gemini AI
 */
export const generateAuditNarrative = async (
  employeeName: string,
  punches: Array<{ timestamp: string; type: string }>,
  anomalies: string[]
): Promise<string> => {
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  if (anomalies.length === 0) {
    return `O funcionário ${employeeName} realizou ${punches.length} marcações no período sem irregularidades identificadas.`;
  }
  
  return `O funcionário ${employeeName} apresenta ${anomalies.length} ponto(s) de atenção no período analisado: ${anomalies.join('; ')}. Recomenda-se verificação manual.`;
};
