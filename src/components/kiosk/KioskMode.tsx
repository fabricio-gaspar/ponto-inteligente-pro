import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, CheckCircle2, XCircle, Loader2, Clock, User, MapPin, Fingerprint, Wifi, WifiOff, CloudOff, Lock, FileText, History, Keyboard, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Employee, KioskState, Punch } from '@/types';
import { supabase } from '@/integrations/supabase/client';
import { captureFrame, requestCameraPermission, compareFacesWithAI } from '@/services/geminiService';
import { compareImagesLocally, analyzeImageQuality, preProcessImage, compareWithPreProcessed, type PreProcessedData } from '@/services/localFacialCompare';
import { getSyncStatus, savePunch as saveOfflinePunch, cacheEmployee, getCachedFacialEmployees, getTodayPunches as getOfflineTodayPunches, getEmployeeByMatricula as getOfflineEmployeeByMatricula } from '@/services/offlineStorage';
import { generatePunchHash } from '@/services/calculationEngine';
import { startSyncLoop, stopSyncLoop, cacheAllEmployees } from '@/services/syncService';
import { KioskHistory } from './KioskHistory';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';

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
let configuredCacheTTL = 60000;

// Pre-processed photo cache for fast comparison
let preProcessedCache: Map<string, PreProcessedData> = new Map();
let preProcessedTimestamp = 0;

// Device filters config
let deviceFiltersConfig: {
  enabled: boolean;
  filtrarDepartamento: boolean;
  departamentos: string[];
  filtrarSexo: boolean;
  sexo: string | null;
  usarHistorico: boolean;
} = { enabled: false, filtrarDepartamento: false, departamentos: [], filtrarSexo: false, sexo: null, usarHistorico: false };

async function fetchFacialEmployees(applyFilters = true): Promise<Employee[]> {
  const now = Date.now();
  // Use cache only if no filter change
  if (facialEmployeesCache && (now - facialCacheTimestamp) < configuredCacheTTL && !applyFilters) {
    return facialEmployeesCache;
  }

  // If offline, go straight to IndexedDB
  if (!navigator.onLine) {
    try {
      const cached = await getCachedFacialEmployees();
      if (cached.length > 0) {
        const filtered = applyFilters ? applyDeviceFilters(cached) : cached;
        console.log(`[Offline] Loaded ${cached.length} facial employees, after filters: ${filtered.length}`);
        return filtered;
      }
    } catch (err) {
      console.error('[Offline] Failed to get cached facial employees:', err);
    }
    return facialEmployeesCache || [];
  }

  try {
    let query = supabase
      .from('employees')
      .select('*')
      .eq('facial_enabled', true)
      .eq('ativo', true)
      .not('foto_base64', 'is', null);

    // Apply Supabase-level filters if enabled
    if (applyFilters && deviceFiltersConfig.enabled) {
      if (deviceFiltersConfig.filtrarDepartamento && deviceFiltersConfig.departamentos.length > 0) {
        query = query.in('departamento', deviceFiltersConfig.departamentos);
      }
      if (deviceFiltersConfig.filtrarSexo && deviceFiltersConfig.sexo) {
        query = query.eq('sexo', deviceFiltersConfig.sexo);
      }
    }

    const { data, error } = await query;
    if (error) throw error;
    const employees = (data || []) as unknown as Employee[];
    
    // Only cache unfiltered results
    if (!applyFilters || !deviceFiltersConfig.enabled) {
      facialEmployeesCache = employees;
      facialCacheTimestamp = now;
    }
    
    console.log(`[FetchFacial] Fetched ${employees.length} employees (filters=${applyFilters && deviceFiltersConfig.enabled})`);
    return employees;
  } catch (err) {
    console.error('Supabase failed, falling back to IndexedDB:', err);
    try {
      const cached = await getCachedFacialEmployees();
      if (cached.length > 0) {
        const filtered = applyFilters ? applyDeviceFilters(cached) : cached;
        facialEmployeesCache = cached;
        facialCacheTimestamp = now;
        return filtered;
      }
    } catch {}
    return facialEmployeesCache || [];
  }
}

function applyDeviceFilters(employees: Employee[]): Employee[] {
  if (!deviceFiltersConfig.enabled) return employees;
  let filtered = employees;
  if (deviceFiltersConfig.filtrarDepartamento && deviceFiltersConfig.departamentos.length > 0) {
    filtered = filtered.filter(e => e.departamento && deviceFiltersConfig.departamentos.includes(e.departamento));
  }
  if (deviceFiltersConfig.filtrarSexo && deviceFiltersConfig.sexo) {
    filtered = filtered.filter(e => e.sexo === deviceFiltersConfig.sexo);
  }
  return filtered;
}

let facialConfigThreshold = 0.68;
let facialConfigMinMargin = 0.03;
let geminiEnabled = true; // toggle de IA
let geminiThreshold = 0.70; // threshold mínimo da IA (0–1)
let biometriaAtiva = true; // toggle biometria facial no quiosque
let commercialPlanState = getCommercialPlanState();

// Filtros físicos de pré-seleção (sem IA)
let facialPhysicalFilters: {
  sexo: string | null; // 'M' | 'F' | null
  cabelo: string | null;
  oculos: string | null; // 'sim' | 'nao' | null
} = { sexo: null, cabelo: null, oculos: null };
let performanceConfig = {
  biometryCaptureResolution: 480,
  biometryComparisonSize: 48,
  biometryPreloadPhotos: true,
  biometryCacheTTL: 300,
};
let biometryConfig = {
  biometryMinQuality: 0.55,          // lowered: 0.70→0.55 (more permissive for tablets)
  biometryBlurDetection: true,
  biometryBlurThreshold: 200,        // lowered: 500→200 (tablet cameras have lower variance)
  biometryMinLighting: true,
  biometryLightingMin: 30,           // widened: 40→30
  biometryLightingMax: 230,          // widened: 220→230
  biometryFramingCheck: false,       // disabled by default: unreliable on facial-cropped captures
  biometryFramingMinPercent: 0.20,   // lowered: 0.30→0.20
  biometrySaveScores: true,
};

async function loadFacialConfig() {
  try {
    const { data } = await supabase.from('companies').select('rep_config').limit(1).maybeSingle();
    if (data?.rep_config) {
      const cfg = data.rep_config as any;
      commercialPlanState = getCommercialPlanState({ plan: cfg?.plan, repConfig: cfg });
      if (typeof cfg.facialThreshold === 'number') facialConfigThreshold = cfg.facialThreshold;
      if (typeof cfg.facialMinMargin === 'number') {
        // Proteção: nunca aceitar margem mais restritiva que 4% (inviável com 30+ funcionários)
        facialConfigMinMargin = Math.min(cfg.facialMinMargin, 0.04);
      }
      // Load biometry quality config
      if (typeof cfg.biometryMinQuality === 'number') {
        biometryConfig.biometryMinQuality = Math.min(cfg.biometryMinQuality, 0.70);
      }
      if (typeof cfg.biometryBlurDetection === 'boolean') biometryConfig.biometryBlurDetection = cfg.biometryBlurDetection;
      if (typeof cfg.biometryBlurThreshold === 'number') {
        biometryConfig.biometryBlurThreshold = Math.min(cfg.biometryBlurThreshold, 300);
      }
      if (typeof cfg.biometryMinLighting === 'boolean') biometryConfig.biometryMinLighting = cfg.biometryMinLighting;
      if (typeof cfg.biometryLightingMin === 'number') biometryConfig.biometryLightingMin = cfg.biometryLightingMin;
      if (typeof cfg.biometryLightingMax === 'number') biometryConfig.biometryLightingMax = cfg.biometryLightingMax;
      if (Object.prototype.hasOwnProperty.call(cfg, 'biometryFramingCheck') && typeof cfg.biometryFramingCheck === 'boolean') {
        biometryConfig.biometryFramingCheck = cfg.biometryFramingCheck;
      }
      if (typeof cfg.biometryFramingMinPercent === 'number') biometryConfig.biometryFramingMinPercent = cfg.biometryFramingMinPercent;
      if (typeof cfg.biometrySaveScores === 'boolean') biometryConfig.biometrySaveScores = cfg.biometrySaveScores;
      // Performance config
      if (typeof cfg.biometryCaptureResolution === 'number') performanceConfig.biometryCaptureResolution = cfg.biometryCaptureResolution;
      if (typeof cfg.biometryComparisonSize === 'number') performanceConfig.biometryComparisonSize = cfg.biometryComparisonSize;
      if (typeof cfg.biometryPreloadPhotos === 'boolean') performanceConfig.biometryPreloadPhotos = cfg.biometryPreloadPhotos;
      if (typeof cfg.biometryCacheTTL === 'number') performanceConfig.biometryCacheTTL = cfg.biometryCacheTTL;
      configuredCacheTTL = performanceConfig.biometryCacheTTL * 1000;
      // Load device filters (legado)
      if (cfg.deviceFilters) {
        deviceFiltersConfig = { ...deviceFiltersConfig, ...cfg.deviceFilters };
      }
      // ── NOVOS CAMPOS ──────────────────────────────────────────────────
      // Toggle biometria facial
      if (typeof cfg.biometriaAtiva === 'boolean') biometriaAtiva = cfg.biometriaAtiva;
      // Toggle de IA
      if (typeof cfg.geminiEnabled === 'boolean') geminiEnabled = cfg.geminiEnabled;
      if (typeof cfg.geminiThreshold === 'number') geminiThreshold = cfg.geminiThreshold / 100; // converte de 0-100 para 0-1
      // Filtros físicos de pré-seleção (sem IA)
      facialPhysicalFilters.sexo = (cfg.filtroSexo && cfg.filtroSexo !== 'nao_filtrar') ? cfg.filtroSexo : null;
      facialPhysicalFilters.cabelo = (cfg.filtroCabelo && cfg.filtroCabelo !== 'nao_filtrar') ? cfg.filtroCabelo : null;
      facialPhysicalFilters.oculos = (cfg.filtroOculos && cfg.filtroOculos !== 'nao_filtrar') ? cfg.filtroOculos : null;
      // Threshold de reconhecimento (confiancaMinReconhecimento converte de 0-100 para 0-1)
      if (typeof cfg.confiancaMinReconhecimento === 'number') {
        facialConfigThreshold = cfg.confiancaMinReconhecimento / 100;
      }
      console.log(`[FacialConfig] threshold=${facialConfigThreshold}, geminiEnabled=${geminiEnabled}, biometriaAtiva=${biometriaAtiva}, physicalFilters=`, facialPhysicalFilters);
    }
  } catch (err) {
    console.warn('[FacialConfig] Failed to load, using defaults:', err);
  }
}

async function preloadAndProcessPhotos() {
  if (!isFeatureEnabled(commercialPlanState, 'biometria')) {
    return;
  }
  const employees = await fetchFacialEmployees();
  const now = Date.now();
  if (preProcessedCache.size > 0 && (now - preProcessedTimestamp) < configuredCacheTTL) {
    console.log(`[Preload] Using cached pre-processed data for ${preProcessedCache.size} employees`);
    return;
  }
  const pSize = performanceConfig.biometryComparisonSize;
  const aSize = Math.max(pSize * 2, 64);
  let count = 0;
  for (const emp of employees) {
    if (!emp.foto_base64 || preProcessedCache.has(emp.id)) continue;
    try {
      const data = await preProcessImage(emp.foto_base64, pSize, aSize);
      preProcessedCache.set(emp.id, data);
      count++;
    } catch (err) {
      console.warn(`[Preload] Failed to process ${emp.nome}:`, err);
    }
  }
  preProcessedTimestamp = now;
  console.log(`[Preload] Pre-processed ${count} new photos, total cached: ${preProcessedCache.size}`);
}

/**
 * Normaliza uma foto do banco para ter o mesmo crop facial que a captura do quiosque.
 * Aplica crop central 60% largura x 70% altura com 15% de offset superior.
 * Isso garante que a IA compare imagens com o mesmo enquadramento.
 */
function normalizeFotoParaIA(base64: string): string {
  try {
    // Already a data URL? use as-is for the canvas; otherwise convert
    const src = base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
    const img = new Image();
    img.src = src;
    // Synchronous trick: if not loaded yet, return original (canvas drawImage handles it async)
    // For async path we return the original and the AI will still work (just without crop)
    if (!img.complete || !img.naturalWidth) return base64;

    const canvas = document.createElement('canvas');
    const cropW = img.naturalWidth * 0.6;
    const cropH = img.naturalHeight * 0.7;
    const sx = (img.naturalWidth - cropW) / 2;
    const sy = img.naturalHeight * 0.15; // 15% from top, same as captureFrame
    canvas.width = Math.round(cropW);
    canvas.height = Math.round(cropH);
    const ctx = canvas.getContext('2d');
    if (!ctx) return base64;
    ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return base64;
  }
}

/**
 * Normaliza uma foto do banco de forma assíncrona para garantir que a imagem
 * seja carregada antes do crop. Versão assíncrona do normalizeFotoParaIA.
 */
async function normalizeFotoParaIAAsync(base64: string): Promise<string> {
  return new Promise((resolve) => {
    try {
      const src = base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const cropW = img.naturalWidth * 0.6;
          const cropH = img.naturalHeight * 0.7;
          const sx = (img.naturalWidth - cropW) / 2;
          const sy = img.naturalHeight * 0.15;
          canvas.width = Math.round(cropW);
          canvas.height = Math.round(cropH);
          const ctx = canvas.getContext('2d');
          if (!ctx) { resolve(base64); return; }
          ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch {
          resolve(base64);
        }
      };
      img.onerror = () => resolve(base64);
      img.src = src;
    } catch {
      resolve(base64);
    }
  });
}


async function applyPhysicalFilters(employees: Employee[]): Promise<Employee[]> {
  const { sexo, cabelo, oculos } = facialPhysicalFilters;
  if (!sexo && !cabelo && !oculos) return employees;
  
  const filtered = employees.filter(emp => {
    const e = emp as any;
    if (sexo && e.sexo && e.sexo !== sexo) return false;
    if (cabelo && e.cor_cabelo && e.cor_cabelo !== cabelo) return false;
    if (oculos !== null && oculos !== undefined) {
      const empOculos = e.usa_oculos;
      if (oculos === 'sim' && empOculos === false) return false;
      if (oculos === 'nao' && empOculos === true) return false;
    }
    return true;
  });

  // Se o filtro eliminar todos (atributos não preenchidos), usa lista original para não bloquear todos
  const result = filtered.length > 0 ? filtered : employees;
  console.log(`[PhysicalFilter] ${employees.length} → ${result.length} (sexo=${sexo}, cabelo=${cabelo}, óculos=${oculos})`);
  return result;
}

async function runFacialComparison(
  employees: Employee[],
  imageBase64: string,
  onProgress?: (current: number, total: number) => void
): Promise<{ employee: Employee; score: number; offlineAccepted?: boolean } | null> {
  const pSize = performanceConfig.biometryComparisonSize;
  const aSize = Math.max(pSize * 2, 64);

  // ── Pré-filtragem por atributos físicos (sexo, cabelo, óculos) ────────
  const filteredEmployees = await applyPhysicalFilters(employees);

  // ── Estágio 1: Pré-processar imagem capturada ───────────────────────
  let capturedData: PreProcessedData | null = null;
  try {
    capturedData = await preProcessImage(imageBase64, pSize, aSize);
  } catch (err) {
    console.error('[IdentifyByFace] Failed to pre-process captured image:', err);
  }

  // ── Estágio 1: Score local rápido em todos os funcionários filtrados ──
  const allScores: { employee: Employee; score: number }[] = [];
  const total = filteredEmployees.filter(e => e.foto_base64).length;
  let current = 0;

  for (const emp of filteredEmployees) {
    if (!emp.foto_base64) continue;
    current++;
    onProgress?.(current, total);
    try {
      const cachedData = preProcessedCache.get(emp.id);
      if (capturedData && cachedData) {
        const result = compareWithPreProcessed(capturedData, cachedData, pSize, aSize, 0);
        if (result.match_score !== undefined) {
          allScores.push({ employee: emp, score: result.match_score });
        }
      } else {
        const result = await compareImagesLocally(imageBase64, emp.foto_base64, 0);
        if (result.match_score !== undefined) {
          allScores.push({ employee: emp, score: result.match_score });
        }
      }
    } catch (err) {
      console.error(`[IdentifyByFace] Error comparing with ${emp.nome}:`, err);
    }
  }

  if (allScores.length === 0) return null;

  allScores.sort((a, b) => b.score - a.score);
  const best = allScores[0];
  const secondBestScore = allScores.length > 1 ? allScores[1].score : 0;
  const margin = best.score - secondBestScore;

  console.log(`[IdentifyByFace] Best: ${best.employee.nome} (${best.score.toFixed(3)}), 2nd: ${secondBestScore.toFixed(3)}, margin: ${margin.toFixed(3)}, threshold: ${facialConfigThreshold}, geminiEnabled: ${geminiEnabled}`);

  // ── Early Exit: score muito alto com margem segura → sem IA ─────────
  const EARLY_EXIT_SCORE = 0.85;
  const EARLY_EXIT_MARGIN = 0.10;
  if (best.score >= EARLY_EXIT_SCORE && margin >= EARLY_EXIT_MARGIN) {
    console.log(`[IdentifyByFace] Early exit: match local claro (${best.score.toFixed(3)}, margin ${margin.toFixed(3)}). Sem IA.`);
    return { employee: best.employee, score: best.score };
  }

  // ── Offline: usar local com threshold elevado ────────────────────────
  if (!navigator.onLine) {
    const offlineBoostThreshold = facialConfigThreshold + 0.10;
    if (best.score >= offlineBoostThreshold) {
      console.log(`[IdentifyByFace] Offline: aceitando com score elevado (${best.score.toFixed(3)}).`);
      return { employee: best.employee, score: best.score, offlineAccepted: true };
    }
    console.warn(`[IdentifyByFace] Offline: score insuficiente (${best.score.toFixed(3)} < ${offlineBoostThreshold}). Rejeitando.`);
    return null;
  }

  // ── Estágio 2: IA (apenas se geminiEnabled = true) ──────────────────
  if (!geminiEnabled) {
    // Modo local puro — sem chamada à IA
    const localThreshold = Math.min(facialConfigThreshold, 0.60);
    if (best.score >= localThreshold && margin >= facialConfigMinMargin) {
      console.log(`[IdentifyByFace][LocalPuro] Aceito por score local (${best.score.toFixed(3)}, margin=${margin.toFixed(3)})`);
      return { employee: best.employee, score: best.score };
    }
    console.warn(`[IdentifyByFace][LocalPuro] Score insuficiente (${best.score.toFixed(3)} < ${localThreshold}). Rejeitando.`);
    return null;
  }

  // ── Estágio 2: IA decide entre os TOP 3 candidatos em paralelo ──────
  const top3 = allScores.slice(0, 3).filter(c => c.employee.foto_base64);
  console.log(`[IdentifyByFace] Enviando TOP ${top3.length} para IA (paralelo): ${top3.map(c => c.employee.nome).join(', ')}`);

  const normalizedPhotos = await Promise.all(
    top3.map(c => normalizeFotoParaIAAsync(c.employee.foto_base64!))
  );

  const aiResults = await Promise.allSettled(
    top3.map((c, i) => compareFacesWithAI(imageBase64, normalizedPhotos[i]))
  );

  let bestAI: { employee: Employee; aiScore: number; localScore: number } | null = null;
  aiResults.forEach((res, i) => {
    const candidate = top3[i];
    if (res.status === 'fulfilled') {
      const aiScore = res.value.match_score ?? res.value.confidence ?? 0;
      console.log(`[IdentifyByFace][AI] ${candidate.employee.nome}: success=${res.value.success}, aiScore=${aiScore.toFixed(3)}`);
      if (res.value.success && (!bestAI || aiScore > bestAI.aiScore)) {
        bestAI = { employee: candidate.employee, aiScore, localScore: candidate.score };
      }
    } else {
      console.error(`[IdentifyByFace][AI] Erro para ${candidate?.employee.nome}:`, res.reason);
    }
  });

  if (bestAI) {
    console.log(`[IdentifyByFace] IA confirmou: ${(bestAI as any).employee.nome} (aiScore=${((bestAI as any).aiScore).toFixed(3)})`);
    return { employee: (bestAI as any).employee, score: (bestAI as any).aiScore };
  }

  // ── Fallback final: IA falhou, usar local ────────────────────────────
  if (best.score >= Math.min(facialConfigThreshold, 0.60) && margin >= facialConfigMinMargin) {
    console.log(`[IdentifyByFace] IA sem resultado, usando fallback local (score=${best.score.toFixed(3)}, margin=${margin.toFixed(3)})`);
    return { employee: best.employee, score: best.score };
  }

  console.warn(`[IdentifyByFace] Nenhuma confirmação (IA falhou, local insuficiente). Rejeitando.`);
  return null;
}


async function identifyByFace(
  imageBase64: string,
  onProgress?: (current: number, total: number) => void
): Promise<{ employee: Employee; score: number; offlineAccepted?: boolean } | null> {
  // Try with filters first
  const filteredEmployees = await fetchFacialEmployees(true);
  console.log(`[IdentifyByFace] Trying with ${filteredEmployees.length} filtered employees`);
  
  if (filteredEmployees.length > 0) {
    const result = await runFacialComparison(filteredEmployees, imageBase64, onProgress);
    if (result) return result;
  }

  // Fallback: try without filters if filters were active
  if (deviceFiltersConfig.enabled) {
    console.log(`[IdentifyByFace] No match with filters, trying fallback without filters...`);
    const allEmployees = await fetchFacialEmployees(false);
    if (allEmployees.length > filteredEmployees.length) {
      const result = await runFacialComparison(allEmployees, imageBase64, onProgress);
      if (result) {
        console.log(`[IdentifyByFace] Fallback found: ${result.employee.nome}`);
        return result;
      }
    }
  }

  return null;
}

async function fetchEmployeeByMatricula(matricula: string): Promise<Employee | null> {
  // If offline, skip Supabase to avoid timeout
  if (!navigator.onLine) {
    console.log('[Offline] Fetching employee by matricula from IndexedDB');
    return getOfflineEmployeeByMatricula(matricula);
  }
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
    return getOfflineEmployeeByMatricula(matricula);
  }
}

async function fetchTodayPunches(employeeId: string): Promise<Punch[]> {
  const today = new Date().toISOString().split('T')[0];

  let serverPunches: Punch[] = [];
  let offlinePunches: Punch[] = [];

  // Try server if online
  if (navigator.onLine) {
    try {
      const { data, error } = await supabase
        .from('punches').select('*').eq('employee_id', employeeId)
        .gte('timestamp', `${today}T00:00:00`).lte('timestamp', `${today}T23:59:59`)
        .order('timestamp', { ascending: true });
      if (!error) serverPunches = (data || []) as unknown as Punch[];
    } catch {}
  }

  // Always check IndexedDB for unsynced punches
  try {
    offlinePunches = await getOfflineTodayPunches(employeeId);
  } catch {}

  // If no server data (offline), use only local
  if (serverPunches.length === 0 && !navigator.onLine) {
    return offlinePunches;
  }

  // Merge & deduplicate by hash
  const hashSet = new Set(serverPunches.map(p => p.hash));
  const merged = [...serverPunches];
  for (const p of offlinePunches) {
    if (!hashSet.has(p.hash)) {
      merged.push(p);
      hashSet.add(p.hash);
    }
  }
  return merged.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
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

const COUNTDOWN_SECONDS = 3;
const SUCCESS_DISPLAY_SECONDS = 7;

const PUNCH_TYPE_LABELS: Record<string, string> = {
  'ENTRADA': 'Entrada',
  'SAIDA': 'Saída',
  'INICIO_INTERVALO': 'Início Intervalo',
  'FIM_INTERVALO': 'Fim Intervalo',
};

export function KioskMode() {
  const { config: kioskConfig } = useSystemConfig();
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
  const [cameraReady, setCameraReady] = useState(false);
  const [comparisonProgress, setComparisonProgress] = useState<{ current: number; total: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const autoCapTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sync loop + cache employees on mount + preload photos
  useEffect(() => {
    cacheAllEmployees();
    fetchFacialEmployees();
    loadFacialConfig().then(() => {
      if (performanceConfig.biometryPreloadPhotos) {
        preloadAndProcessPhotos();
      }
    });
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

  // Auto-capture countdown - only starts when cameraReady
  useEffect(() => {
    if (state.step === 'CAMERA' && cameraReady) {
      setAutoCapCountdown(COUNTDOWN_SECONDS);
      let count = COUNTDOWN_SECONDS;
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
    } else if (state.step !== 'CAMERA') {
      if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
      setAutoCapCountdown(null);
    }
    return () => {
      if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, cameraReady]);

  const startCamera = useCallback(async () => {
    setCameraReady(false);
    const mediaStream = await requestCameraPermission();
    if (mediaStream && videoRef.current) {
      videoRef.current.srcObject = mediaStream;
      setStream(mediaStream);
      // Wait for video to actually be ready
      videoRef.current.onloadeddata = () => {
        if (videoRef.current && videoRef.current.videoWidth > 0) {
          setCameraReady(true);
        }
      };
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (stream) { stream.getTracks().forEach(t => t.stop()); setStream(null); }
    setCameraReady(false);
  }, [stream]);

  const handleIdentify = async () => {
    setState({ step: 'CAMERA' });
    await startCamera();
  };

  const handleCapture = async () => {
    if (!videoRef.current) return;
    if (autoCapTimerRef.current) { clearInterval(autoCapTimerRef.current); autoCapTimerRef.current = null; }
    setAutoCapCountdown(null);

    const imageBase64 = captureFrame(videoRef.current, performanceConfig.biometryCaptureResolution, true);
    if (!imageBase64) {
      setState({ step: 'ERROR', errorMessage: 'Câmera não está pronta. Tente novamente.' });
      BEEP_ERROR();
      stopCamera();
      return;
    }

    setState({ step: 'PROCESSING', capturedImage: imageBase64 });
    setIdentifyingStatus('Verificando qualidade da captura...');
    setComparisonProgress(null);
    stopCamera();

    // Quality validation before identification
    const quality = await analyzeImageQuality(imageBase64);
    console.log('[BiometryQuality]', {
      variance: Math.round(quality.variance),
      meanLighting: Math.round(quality.meanLighting),
      facialPattern: (quality.facialPattern * 100).toFixed(0) + '%',
      overallQuality: (quality.overallQuality * 100).toFixed(0) + '%',
      thresholdMin: (biometryConfig.biometryMinQuality * 100).toFixed(0) + '%',
    });

    const qualityErrors: string[] = [];
    if (quality.overallQuality < biometryConfig.biometryMinQuality) {
      qualityErrors.push(`Qualidade insuficiente: ${Math.round(quality.overallQuality * 100)}% (mín. ${Math.round(biometryConfig.biometryMinQuality * 100)}%)`);
    }
    if (biometryConfig.biometryBlurDetection && quality.variance < biometryConfig.biometryBlurThreshold) {
      qualityErrors.push(`Imagem desfocada: variância ${Math.round(quality.variance)} (mín. ${biometryConfig.biometryBlurThreshold})`);
    }
    if (biometryConfig.biometryMinLighting && (quality.meanLighting < biometryConfig.biometryLightingMin || quality.meanLighting > biometryConfig.biometryLightingMax)) {
      qualityErrors.push(`Iluminação fora do intervalo: ${Math.round(quality.meanLighting)} (aceito: ${biometryConfig.biometryLightingMin}–${biometryConfig.biometryLightingMax})`);
    }
    if (biometryConfig.biometryFramingCheck && quality.facialPattern < biometryConfig.biometryFramingMinPercent) {
      qualityErrors.push(`Enquadramento insuficiente: ${Math.round(quality.facialPattern * 100)}% (mín. ${Math.round(biometryConfig.biometryFramingMinPercent * 100)}%)`);
    }

    if (qualityErrors.length > 0) {
      BEEP_ERROR();
      setState({
        step: 'ERROR',
        errorMessage: `Captura rejeitada. Ajuste a posição/iluminação:\n• ${qualityErrors.join('\n• ')}`,
        capturedImage: imageBase64,
      });
      setFallbackMatricula('');
      return;
    }

    setIdentifyingStatus('Identificando funcionário...');

    const match = await identifyByFace(imageBase64, (current, total) => {
      setComparisonProgress({ current, total });
      setIdentifyingStatus(`Comparando ${current}/${total} funcionários...`);
    });

    if (match) {
      const punches = await fetchTodayPunches(match.employee.id);
      setTodayPunches(punches);
      // Log quality scores for audit
      if (biometryConfig.biometrySaveScores) {
        console.log('[BiometryAudit]', {
          employee: match.employee.nome,
          matchScore: match.score,
          quality: {
            variance: Math.round(quality.variance),
            meanLighting: Math.round(quality.meanLighting),
            facialPattern: Math.round(quality.facialPattern * 100),
            overallQuality: Math.round(quality.overallQuality * 100),
          }
        });
      }
      await registerPunch(match.employee, imageBase64, punches.length, match.score, match.offlineAccepted);
    } else {
      BEEP_ERROR();
      setState({
        step: 'ERROR',
        errorMessage: 'Não foi possível identificar o funcionário. Tente aproximar o rosto da câmera e garantir boa iluminação. Use a matrícula como alternativa.',
        capturedImage: imageBase64,
      });
      setFallbackMatricula('');
    }
  };

  const registerPunch = async (employee: Employee, foto_base64?: string, punchesCount?: number, score?: number, offlineAccepted?: boolean) => {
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
    setState({
      step: 'SUCCESS',
      employee,
      lastPunch: punch,
      capturedImage: foto_base64,
      matchScore: score,
      offlineAccepted,
    });
    setTimeout(() => {
      setState({ step: 'IDENTIFY' });
      setTodayPunches([]);
      setLastNsr(null);
      setComparisonProgress(null);
    }, SUCCESS_DISPLAY_SECONDS * 1000);
  };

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

  const handleRetryCamera = () => {
    setState({ step: 'CAMERA' });
    startCamera();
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
  const countdownProgress = autoCapCountdown !== null ? ((COUNTDOWN_SECONDS - autoCapCountdown) / COUNTDOWN_SECONDS) * 100 : 0;

  return (
    <div className="kiosk-mode flex flex-col items-center justify-start pt-20 sm:pt-24 lg:pt-28 px-4 sm:px-6 lg:px-8 pb-20 sm:pb-24 overflow-y-auto">
      {/* Conteúdo centralizado verticalmente quando há espaço */}
      <div className="flex flex-col items-center w-full min-h-[calc(100vh-10rem)] justify-center">

      {/* Header */}
      <div className="absolute top-3 left-3 sm:top-6 sm:left-6 lg:top-8 lg:left-8 flex items-center gap-2 max-w-[42%]">
        {kioskConfig.logo ? (
          <img src={kioskConfig.logo} alt="Logo" className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-contain bg-white/10 p-1 flex-shrink-0" />
        ) : (
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-primary flex items-center justify-center flex-shrink-0">
            <Clock className="w-6 h-6 sm:w-7 sm:h-7 text-primary-foreground" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-base sm:text-xl font-bold text-white truncate">{kioskConfig.systemTitle}</h1>
          <p className="hidden sm:block text-xs sm:text-sm text-white/60 uppercase tracking-wider">REP-P Digital</p>
        </div>
      </div>

      {/* Status badges */}
      <div className="absolute top-3 right-3 sm:top-6 sm:right-6 lg:top-8 lg:right-8 flex items-center gap-1.5 sm:gap-2">
        {pendingSyncs > 0 && (
          <div className="flex items-center gap-1.5 px-2 py-1 sm:px-3 sm:py-1.5 rounded-full bg-warning/20 text-warning border border-warning/30">
            <CloudOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
            <span className="text-xs sm:text-sm font-medium">
              <span className="sm:hidden">{pendingSyncs}</span>
              <span className="hidden sm:inline">{pendingSyncs} pendente(s)</span>
            </span>
          </div>
        )}
        <div className={cn(
          "flex items-center gap-1.5 px-2 py-1 sm:px-3 sm:py-1.5 rounded-full border",
          isOnline ? "bg-success/20 text-success border-success/30" : "bg-destructive/20 text-destructive border-destructive/30"
        )}>
          {isOnline ? <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <WifiOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          <span className="hidden sm:inline text-sm font-medium">{isOnline ? 'Online' : 'Offline'}</span>
        </div>
        <button onClick={() => setShowPinDialog(true)} className="p-1.5 sm:p-2 rounded-full hover:bg-white/10 transition-colors" title="Sair do Quiosque">
          <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white/40" />
        </button>
      </div>

      {/* Clock */}
      <div className="text-center mb-4 sm:mb-6 lg:mb-10 w-full">
        <div className="font-mono text-[40px] sm:text-[64px] md:text-[80px] lg:text-[112px] xl:text-[128px] font-bold text-white tracking-tighter leading-none mb-1 sm:mb-2">{formatTime(currentTime)}</div>
        <div className="text-sm sm:text-base md:text-xl text-white/70 capitalize">{formatDate(currentTime)}</div>
      </div>

      {/* Main Card */}
      <div className={cn("kiosk-card p-4 sm:p-6 lg:p-8 w-full transition-all duration-500", isCamera ? "max-w-2xl" : state.step === 'SUCCESS' ? "max-w-lg" : "max-w-md")}>
      {state.step === 'IDENTIFY' && (
          <div className="space-y-6">
            {biometriaAtiva ? (
              <>
                <div className="text-center">
                  <Fingerprint className="w-10 h-10 sm:w-14 sm:h-14 lg:w-16 lg:h-16 mx-auto text-primary mb-4" />
                  <h2 className="text-2xl font-semibold text-white">Registrar Ponto</h2>
                  <p className="text-white/60 mt-1">Clique para identificação facial</p>
                </div>
                <Button onClick={handleIdentify} className="w-full h-14 text-lg" size="lg">
                  <Camera className="mr-2 h-5 w-5" /> Identificar
                </Button>
              </>
            ) : (
              <>
                <div className="text-center">
                  <Keyboard className="w-10 h-10 sm:w-14 sm:h-14 lg:w-16 lg:h-16 mx-auto text-primary mb-4" />
                  <h2 className="text-2xl font-semibold text-white">Registrar Ponto</h2>
                  <p className="text-white/60 mt-1">Digite sua matrícula</p>
                </div>
                <div className="space-y-3">
                  <Input
                    type="text"
                    inputMode="numeric"
                    placeholder="Matrícula"
                    value={fallbackMatricula}
                    onChange={e => setFallbackMatricula(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleFallbackByMatricula()}
                    className="text-center text-2xl h-14 bg-white/10 border-white/20 text-white placeholder:text-white/40 font-mono tracking-widest"
                    autoFocus
                  />
                  <Button onClick={handleFallbackByMatricula} className="w-full h-14 text-lg" size="lg" disabled={!fallbackMatricula.trim()}>
                    <User className="mr-2 h-5 w-5" /> Registrar
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {state.step === 'CAMERA' && (
          <div className="space-y-4">
            <div className="text-center">
              <h2 className="text-xl font-semibold text-white">Identificação Facial</h2>
              <p className="text-white/60 text-sm">
                {!cameraReady
                  ? 'Iniciando câmera...'
                  : autoCapCountdown !== null
                    ? <span className="text-primary font-bold">Capturando em {autoCapCountdown}s</span>
                    : 'Posicione seu rosto no centro'}
              </p>
            </div>
            <div className="relative aspect-[16/10] max-h-[50vh] bg-black rounded-xl overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              {/* Face guide overlay */}
              <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <ellipse cx="50" cy="45" rx="25" ry="35" fill="none" stroke="currentColor" strokeWidth="0.5" className="text-primary face-overlay" strokeDasharray="5,3" />
              </svg>
              {/* Scan line */}
              {cameraReady && (
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                  <div className="scan-line absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent opacity-80" />
                </div>
              )}
              {/* Loading overlay when camera not ready */}
              {!cameraReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                  <Loader2 className="w-12 h-12 text-primary animate-spin" />
                </div>
              )}
              {/* Circular countdown */}
              {autoCapCountdown !== null && (
                <div className="absolute top-4 right-4">
                  <div className="kiosk-countdown-ring">
                    <svg width="56" height="56" viewBox="0 0 56 56">
                      <circle cx="28" cy="28" r="24" fill="none" stroke="hsl(var(--primary) / 0.2)" strokeWidth="3" />
                      <circle
                        cx="28" cy="28" r="24" fill="none" stroke="hsl(var(--primary))" strokeWidth="3"
                        strokeDasharray={`${2 * Math.PI * 24}`}
                        strokeDashoffset={`${2 * Math.PI * 24 * (1 - countdownProgress / 100)}`}
                        strokeLinecap="round"
                        transform="rotate(-90 28 28)"
                        className="transition-all duration-1000 ease-linear"
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-primary">
                      {autoCapCountdown}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={handleCancel} className="flex-1 h-12 border-white/20 text-white hover:bg-white/10">
                <X className="mr-2 h-4 w-4" /> Cancelar
              </Button>
              <Button onClick={handleCapture} disabled={!cameraReady} className="flex-1 h-12">
                <Camera className="mr-2 h-5 w-5" /> Capturar Agora
              </Button>
            </div>
          </div>
        )}

        {state.step === 'PROCESSING' && (
          <div className="text-center space-y-6 py-6">
            {/* Show captured image with scanning effect */}
            {state.capturedImage && (
              <div className="relative w-32 h-32 mx-auto rounded-full overflow-hidden border-2 border-primary/50">
                <img src={state.capturedImage} alt="Captura" className="w-full h-full object-cover" />
                <div className="absolute inset-0 overflow-hidden">
                  <div className="scan-line absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-primary to-transparent opacity-80" />
                </div>
              </div>
            )}
            <Loader2 className="w-10 h-10 mx-auto text-primary animate-spin" />
            <div>
              <h2 className="text-xl font-semibold text-white">Processando...</h2>
              <p className="text-white/60 mt-1">{identifyingStatus || 'Validando biometria facial'}</p>
            </div>
            {comparisonProgress && (
              <div className="w-full max-w-xs mx-auto">
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${(comparisonProgress.current / comparisonProgress.total) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-white/40 mt-1">
                  {comparisonProgress.current} de {comparisonProgress.total} funcionários
                </p>
              </div>
            )}
          </div>
        )}

        {state.step === 'SUCCESS' && (
          <div className="text-center space-y-5 py-4">
            <div className="kiosk-success-check">
              <CheckCircle2 className="w-14 h-14 mx-auto text-success" />
            </div>
            <h2 className="text-2xl font-bold text-white">Ponto Registrado!</h2>

            {/* When biometria is off: show employee photo prominently for visual confirmation */}
            {!biometriaAtiva && state.employee?.foto_base64 ? (
              <div className="flex flex-col items-center gap-3">
                <div className="relative w-28 h-28 sm:w-32 sm:h-32 lg:w-36 lg:h-36 rounded-full overflow-hidden border-3 border-success/60 ring-4 ring-success/20">
                  <img src={state.employee.foto_base64} alt="Colaborador" className="w-full h-full object-cover" />
                  <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-success flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5 text-success-foreground" />
                  </div>
                </div>
                <p className="text-sm text-warning font-medium">Confirme: este ponto foi registrado para você</p>
              </div>
            ) : (
              /* Photos side by side (biometria mode) */
              <div className="flex items-center justify-center gap-6">
                {state.capturedImage && (
                  <div className="text-center">
                    <div className="relative w-16 h-16 sm:w-20 sm:h-20 lg:w-24 lg:h-24 rounded-full overflow-hidden border-2 border-success/50 kiosk-photo-validated">
                      <img src={state.capturedImage} alt="Captura" className="w-full h-full object-cover" />
                      <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-success flex items-center justify-center">
                        <CheckCircle2 className="w-4 h-4 text-success-foreground" />
                      </div>
                    </div>
                    <p className="text-[10px] text-white/40 mt-1">Captura</p>
                  </div>
                )}
                {state.employee?.foto_base64 && (
                  <div className="text-center">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 lg:w-24 lg:h-24 rounded-full overflow-hidden border-2 border-white/20">
                      <img src={state.employee.foto_base64} alt="Cadastro" className="w-full h-full object-cover" />
                    </div>
                    <p className="text-[10px] text-white/40 mt-1">Cadastro</p>
                  </div>
                )}
              </div>
            )}

            <div>
              <p className="text-lg text-white font-medium">{state.employee?.nome}</p>
              {/* Punch type badge */}
              {state.lastPunch && (
                <span className="inline-block mt-1 px-3 py-1 rounded-full text-xs font-semibold bg-primary/20 text-primary border border-primary/30">
                  {PUNCH_TYPE_LABELS[state.lastPunch.type] || state.lastPunch.type}
                </span>
              )}
            </div>

            <div className="text-4xl font-mono text-primary">
              {state.lastPunch?.timestamp.split('T')[1].substring(0, 8)}
            </div>

            {/* Match score */}
            {state.matchScore !== undefined && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-success/10 text-success border border-success/20">
                <ShieldCheck className="w-4 h-4" />
                <span className="text-sm font-medium">Confiança: {(state.matchScore * 100).toFixed(0)}%</span>
              </div>
            )}

            {/* Offline acceptance indicator */}
            {state.offlineAccepted && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-warning/10 text-warning border border-warning/20">
                <WifiOff className="w-4 h-4" />
                <span className="text-sm font-medium">Validado offline (sem confirmação IA)</span>
              </div>
            )}


            <div className="p-3 rounded-lg bg-white/5 border border-white/10 text-left space-y-1">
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
          <div className="text-center space-y-5 py-4">
            <XCircle className="w-14 h-14 mx-auto text-destructive" />
            <div>
              <h2 className="text-xl font-bold text-white">Erro na Identificação</h2>
              <p className="text-sm text-white/70 mt-2 leading-relaxed">{state.errorMessage}</p>
            </div>

            {/* Show captured image that failed */}
            {state.capturedImage && (
              <div className="w-20 h-20 mx-auto rounded-full overflow-hidden border-2 border-destructive/40 opacity-60">
                <img src={state.capturedImage} alt="Captura com falha" className="w-full h-full object-cover" />
              </div>
            )}

            {/* Tentar novamente — botão cheio e bem visível */}
            <Button
              variant="outline"
              onClick={handleRetryCamera}
              className="w-full h-13 text-base border-white/30 text-white bg-white/10 hover:bg-white/20"
            >
              <Camera className="mr-2 h-5 w-5 shrink-0" />
              Tentar Novamente
            </Button>

            {/* Fallback: matricula input */}
            <div className="pt-4 border-t border-white/10 space-y-3">
              <p className="text-xs text-white/50 flex items-center justify-center gap-2">
                <Keyboard className="w-4 h-4" /> Registrar por matrícula
              </p>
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
                <Button onClick={handleFallbackByMatricula} className="h-12 px-5 shrink-0">
                  <User className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>{/* end justify-center wrapper */}

      {/* Bottom bar: History button */}
      <div className="absolute left-1/2 -translate-x-1/2" style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
        <button
          onClick={() => setShowHistory(true)}
          className="flex items-center gap-2 px-4 py-2 sm:px-5 sm:py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white/60 hover:text-white transition-colors text-sm"
        >
          <History className="w-4 h-4" /> <span>Histórico do Dia</span>
        </button>
      </div>

      {/* PIN Exit Dialog */}
      {showPinDialog && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50" onClick={() => setShowPinDialog(false)}>
          <div className="bg-card p-6 rounded-xl w-[90vw] max-w-80 space-y-4" onClick={e => e.stopPropagation()}>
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
