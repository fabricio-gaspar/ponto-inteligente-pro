/**
 * Comparação Facial Local (Client-Side)
 * 
 * Algoritmo original simples de comparação por múltiplas técnicas visuais usando Canvas API.
 * Sem dependências externas, sem IA, 100% no navegador.
 */

import type { FacialValidationResult } from './geminiService';

// ─── Helpers ───────────────────────────────────────────────────────────

function loadImage(base64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Falha ao carregar imagem'));
    img.src = base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
  });
}

function imageToGrayscale(img: HTMLImageElement, size: number): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const gray = new Uint8ClampedArray(size * size);
  for (let i = 0; i < gray.length; i++) {
    const off = i * 4;
    gray[i] = Math.round(data[off] * 0.299 + data[off + 1] * 0.587 + data[off + 2] * 0.114);
  }
  return gray;
}

// ─── 1. Histograma de Luminosidade ─────────────────────────────────────

function computeHistogram(gray: Uint8ClampedArray, bins = 64): Float64Array {
  const hist = new Float64Array(bins);
  const binSize = 256 / bins;
  for (let i = 0; i < gray.length; i++) {
    hist[Math.min(Math.floor(gray[i] / binSize), bins - 1)]++;
  }
  const total = gray.length;
  for (let i = 0; i < bins; i++) hist[i] /= total;
  return hist;
}

function compareHistograms(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.sqrt(a[i] * b[i]);
  }
  return Math.min(sum, 1);
}

// ─── 2. Simple Perceptual Hash (média-based, O(n²)) ───────────────────

function computeSimplePHash(gray: Uint8ClampedArray, size: number): Uint8Array {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  const avg = sum / gray.length;

  const totalBits = size * size;
  const hash = new Uint8Array(Math.ceil(totalBits / 8));
  for (let i = 0; i < totalBits; i++) {
    if (gray[i] > avg) {
      hash[Math.floor(i / 8)] |= (1 << (7 - (i % 8)));
    }
  }
  return hash;
}

function hammingDistance(a: Uint8Array, b: Uint8Array): number {
  let dist = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    let xor = a[i] ^ b[i];
    while (xor) { dist += xor & 1; xor >>= 1; }
  }
  return dist;
}

function compareSimplePHash(a: Uint8Array, b: Uint8Array): number {
  const totalBits = Math.min(a.length, b.length) * 8;
  if (totalBits === 0) return 0;
  const dist = hammingDistance(a, b);
  return 1 - dist / totalBits;
}

// ─── 3. Zone Map (Grid 4×4) ───────────────────────────────────────────

function computeZoneMap(gray: Uint8ClampedArray, imgSize: number, gridSize = 4): Float64Array {
  const zones = new Float64Array(gridSize * gridSize);
  const zoneW = Math.floor(imgSize / gridSize);
  const zoneCounts = new Float64Array(gridSize * gridSize);

  for (let y = 0; y < imgSize; y++) {
    for (let x = 0; x < imgSize; x++) {
      const zx = Math.min(Math.floor(x / zoneW), gridSize - 1);
      const zy = Math.min(Math.floor(y / zoneW), gridSize - 1);
      const zi = zy * gridSize + zx;
      zones[zi] += gray[y * imgSize + x];
      zoneCounts[zi]++;
    }
  }
  for (let i = 0; i < zones.length; i++) {
    zones[i] = zoneCounts[i] > 0 ? zones[i] / zoneCounts[i] / 255 : 0;
  }
  return zones;
}

function compareZoneMaps(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += 1 - Math.abs(a[i] - b[i]);
  }
  return sum / a.length;
}

// ─── 4. Edge Detection (Sobel simplificado) ────────────────────────────

function computeEdgeMap(gray: Uint8ClampedArray, size: number): Uint8ClampedArray {
  const edges = new Uint8ClampedArray(size * size);
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      const gx =
        -gray[(y - 1) * size + (x - 1)] + gray[(y - 1) * size + (x + 1)]
        - 2 * gray[y * size + (x - 1)] + 2 * gray[y * size + (x + 1)]
        - gray[(y + 1) * size + (x - 1)] + gray[(y + 1) * size + (x + 1)];
      const gy =
        -gray[(y - 1) * size + (x - 1)] - 2 * gray[(y - 1) * size + x] - gray[(y - 1) * size + (x + 1)]
        + gray[(y + 1) * size + (x - 1)] + 2 * gray[(y + 1) * size + x] + gray[(y + 1) * size + (x + 1)];
      edges[idx] = Math.min(255, Math.sqrt(gx * gx + gy * gy));
    }
  }
  return edges;
}

function compareEdgeMaps(a: Uint8ClampedArray, b: Uint8ClampedArray, size: number, gridSize = 4): number {
  const zonesA = computeZoneMap(a, size, gridSize);
  const zonesB = computeZoneMap(b, size, gridSize);
  return compareZoneMaps(zonesA, zonesB);
}

// ─── 5. Proporções / Anti-fraude básica ────────────────────────────────

function computeProportionScore(gray: Uint8ClampedArray, size: number): number {
  let mean = 0;
  for (let i = 0; i < gray.length; i++) mean += gray[i];
  mean /= gray.length;

  let variance = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - mean;
    variance += d * d;
  }
  variance /= gray.length;

  if (variance < 100) return 0.1;

  const quarter = Math.floor(size / 4);
  let centerSum = 0, centerCount = 0;
  let outerSum = 0, outerCount = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = gray[y * size + x];
      if (x >= quarter && x < size - quarter && y >= quarter && y < size - quarter) {
        centerSum += v; centerCount++;
      } else {
        outerSum += v; outerCount++;
      }
    }
  }
  const centerMean = centerSum / centerCount;
  const outerMean = outerSum / outerCount;

  const hasFacialPattern = Math.abs(centerMean - outerMean) > 5;
  const hasGoodVariance = variance > 500;

  let score = 0.5;
  if (hasFacialPattern) score += 0.25;
  if (hasGoodVariance) score += 0.25;
  return Math.min(score, 1);
}

// ─── Comparação Principal ──────────────────────────────────────────────

const PHASH_SIZE = 32;
const ANALYSIS_SIZE = 64;
const THRESHOLD = 0.68;

// ─── Pre-processing for cached comparison ──────────────────────────────

export interface PreProcessedData {
  gray32: Uint8ClampedArray;
  gray64: Uint8ClampedArray;
  pHash: Uint8Array;
  histogram: Float64Array;
  zoneMap: Float64Array;
  edgeMap: Uint8ClampedArray;
  proportionScore: number;
}

export async function preProcessImage(
  base64: string,
  pHashSize: number = PHASH_SIZE,
  analysisSize: number = ANALYSIS_SIZE
): Promise<PreProcessedData> {
  const img = await loadImage(base64);
  const gray32 = imageToGrayscale(img, pHashSize);
  const gray64 = imageToGrayscale(img, analysisSize);

  return {
    gray32,
    gray64,
    pHash: computeSimplePHash(gray32, pHashSize),
    histogram: computeHistogram(gray64),
    zoneMap: computeZoneMap(gray64, analysisSize),
    edgeMap: computeEdgeMap(gray64, analysisSize),
    proportionScore: computeProportionScore(gray64, analysisSize),
  };
}

export function compareWithPreProcessed(
  capturedData: PreProcessedData,
  registeredData: PreProcessedData,
  _pHashSize: number = PHASH_SIZE,
  analysisSize: number = ANALYSIS_SIZE,
  threshold: number = THRESHOLD
): FacialValidationResult {
  const histScore = compareHistograms(capturedData.histogram, registeredData.histogram);
  const pHashScore = compareSimplePHash(capturedData.pHash, registeredData.pHash);
  const zoneScore = compareZoneMaps(capturedData.zoneMap, registeredData.zoneMap);
  const edgeScore = compareEdgeMaps(capturedData.edgeMap, registeredData.edgeMap, analysisSize);
  const propScore = (capturedData.proportionScore + registeredData.proportionScore) / 2;

  // Pesos rebalanceados: hist↑ (mais confiável), pHash↓ (impreciso em baixa res), zone↑
  const finalScore =
    histScore * 0.30 +
    pHashScore * 0.25 +
    zoneScore * 0.25 +
    edgeScore * 0.15 +
    propScore * 0.05;

  const approved = finalScore >= threshold;

  return {
    success: approved,
    confidence: finalScore,
    message: approved
      ? `Identidade confirmada (score: ${(finalScore * 100).toFixed(0)}%)`
      : `Identidade não confirmada (score: ${(finalScore * 100).toFixed(0)}%). Tente novamente com melhor iluminação.`,
    liveness_check: capturedData.proportionScore > 0.5,
    face_detected: capturedData.proportionScore > 0.3,
    match_score: finalScore,
  };
}

export async function compareImagesLocally(
  capturedBase64: string,
  registeredBase64: string,
  threshold: number = THRESHOLD
): Promise<FacialValidationResult> {
  try {
    const [capturedData, registeredData] = await Promise.all([
      preProcessImage(capturedBase64),
      preProcessImage(registeredBase64),
    ]);

    const result = compareWithPreProcessed(capturedData, registeredData, PHASH_SIZE, ANALYSIS_SIZE, threshold);

    console.log('[FacialLocal] Scores:', {
      hist: compareHistograms(capturedData.histogram, registeredData.histogram).toFixed(3),
      pHash: compareSimplePHash(capturedData.pHash, registeredData.pHash).toFixed(3),
      zone: compareZoneMaps(capturedData.zoneMap, registeredData.zoneMap).toFixed(3),
      edge: compareEdgeMaps(capturedData.edgeMap, registeredData.edgeMap, ANALYSIS_SIZE).toFixed(3),
      prop: ((capturedData.proportionScore + registeredData.proportionScore) / 2).toFixed(3),
      final: result.match_score?.toFixed(3),
      approved: result.success,
    });

    return result;
  } catch (error) {
    console.error('[FacialLocal] Erro na comparação:', error);
    return {
      success: false,
      confidence: 0,
      message: 'Erro ao processar imagens. Tente novamente.',
      liveness_check: false,
      face_detected: false,
      match_score: 0,
    };
  }
}

// ─── Análise de qualidade ──────────────────────────────────────────────

export async function analyzeImageQuality(imageBase64: string): Promise<{
  variance: number;
  meanLighting: number;
  facialPattern: number;
  overallQuality: number;
}> {
  try {
    const img = await loadImage(imageBase64);
    const gray = imageToGrayscale(img, ANALYSIS_SIZE);

    let mean = 0;
    for (let i = 0; i < gray.length; i++) mean += gray[i];
    mean /= gray.length;

    let variance = 0;
    for (let i = 0; i < gray.length; i++) {
      const d = gray[i] - mean;
      variance += d * d;
    }
    variance /= gray.length;

    const facialPattern = computeProportionScore(gray, ANALYSIS_SIZE);
    // blurScore: lowered divisor from 1500→800 so common tablet cameras pass more easily
    const blurScore = Math.min(variance / 800, 1);
    // lightScore: widened acceptable range for indoor / artificial lighting
    const lightScore = (mean >= 30 && mean <= 230) ? 1 : (mean >= 15 && mean <= 245) ? 0.6 : 0.2;
    // overallQuality: reduced facialPattern weight (unreliable on zoomed crops) and boosted blur weight
    const overallQuality = blurScore * 0.55 + lightScore * 0.30 + facialPattern * 0.15;

    return { variance, meanLighting: mean, facialPattern, overallQuality };
  } catch {
    return { variance: 0, meanLighting: 0, facialPattern: 0, overallQuality: 0 };
  }
}

export async function analyzeImageLocally(imageBase64: string): Promise<{
  has_face: boolean;
  face_count: number;
  face_quality: 'LOW' | 'MEDIUM' | 'HIGH';
  lighting_quality: 'POOR' | 'ADEQUATE' | 'GOOD';
  occlusion_detected: boolean;
  liveness_score: number;
}> {
  try {
    const img = await loadImage(imageBase64);
    const gray = imageToGrayscale(img, ANALYSIS_SIZE);
    const propScore = computeProportionScore(gray, ANALYSIS_SIZE);

    let mean = 0;
    for (let i = 0; i < gray.length; i++) mean += gray[i];
    mean /= gray.length;
    let variance = 0;
    for (let i = 0; i < gray.length; i++) {
      const d = gray[i] - mean;
      variance += d * d;
    }
    variance /= gray.length;

    const hasFace = propScore > 0.5;
    const quality: 'LOW' | 'MEDIUM' | 'HIGH' = variance > 1500 ? 'HIGH' : variance > 500 ? 'MEDIUM' : 'LOW';
    const lighting: 'POOR' | 'ADEQUATE' | 'GOOD' =
      mean < 40 || mean > 220 ? 'POOR' : mean < 80 || mean > 180 ? 'ADEQUATE' : 'GOOD';

    return {
      has_face: hasFace,
      face_count: hasFace ? 1 : 0,
      face_quality: quality,
      lighting_quality: lighting,
      occlusion_detected: !hasFace,
      liveness_score: propScore,
    };
  } catch {
    return {
      has_face: false,
      face_count: 0,
      face_quality: 'LOW',
      lighting_quality: 'POOR',
      occlusion_detected: true,
      liveness_score: 0,
    };
  }
}
