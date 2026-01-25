import { PointRow, CalculatedRow, ExtraConfig } from '../types';

/**
 * Converte string HH:mm para minutos totais.
 */
export const toMins = (time: string): number => {
  if (!time || !time.includes(':')) return 0;
  const [h, m] = time.split(':').map(Number);
  return isNaN(h) || isNaN(m) ? 0 : (h * 60) + m;
};

/**
 * Converte minutos totais para string HH:mm.
 */
export const toHHMM = (mins: number): string => {
  if (mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

/**
 * Calcula diferença entre dois horários em minutos
 */
export const calcDiff = (start: string, end: string): number => {
  const startMins = toMins(start);
  const endMins = toMins(end);
  if (startMins === 0 || endMins === 0) return 0;
  return Math.max(0, endMins - startMins);
};

/**
 * Calcula uma linha completa do cartão ponto.
 * Prioridade de Extras: Feriado > Domingo > Sábado > Folga > Útil.
 */
export const calculateRow = (row: PointRow, cargaDiaria: number, tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA' = 'UTIL', extraConfig: ExtraConfig = defaultExtraConfig): CalculatedRow => {
  // Calcula tempo trabalhado em cada período
  const t1 = calcDiff(row.e1, row.s1);
  const t2 = calcDiff(row.e2, row.s2);
  const t3 = calcDiff(row.e3, row.s3);
  
  const totalTrabalhado = t1 + t2 + t3;
  const cargaMins = row.folga ? 0 : cargaDiaria;
  
  let normais = 0;
  let extras = 0;
  let faltas = 0;

  if (totalTrabalhado > 0) {
    if (totalTrabalhado > cargaMins) {
      normais = cargaMins;
      extras = totalTrabalhado - cargaMins;
    } else {
      normais = totalTrabalhado;
      faltas = cargaMins - totalTrabalhado;
    }
  } else if (!row.folga) {
    faltas = cargaMins;
  }

  let ex50 = '', ex70 = '', ex100 = '';
  
  if (extras > 0) {
    let percent = '50';

    // Usa tipoExtra para determinar percentual
    switch (tipoExtra) {
      case 'FERIADO':
        percent = extraConfig['Feriados']?.[0]?.coluna || '100';
        break;
      case 'DOMINGO':
        percent = extraConfig['Domingos']?.[0]?.coluna || '100';
        break;
      case 'SABADO':
        percent = extraConfig['Sábados']?.[0]?.coluna || '70';
        break;
      case 'FOLGA':
        percent = extraConfig['Folgas']?.[0]?.coluna || '100';
        break;
      default:
        percent = extraConfig['Dias Úteis']?.[0]?.coluna || '50';
    }

    if (percent === '100') ex100 = toHHMM(extras);
    else if (percent === '70') ex70 = toHHMM(extras);
    else ex50 = toHHMM(extras);
  }

  return {
    ...row,
    normais: toHHMM(normais),
    faltas: toHHMM(faltas),
    ex50,
    ex70,
    ex100
  };
};

/**
 * Calcula resumo do período
 */
export const calculateSummary = (rows: CalculatedRow[]) => {
  let totalNormais = 0;
  let totalFaltas = 0;
  let totalEx50 = 0;
  let totalEx70 = 0;
  let totalEx100 = 0;

  rows.forEach(row => {
    totalNormais += toMins(row.normais);
    totalFaltas += toMins(row.faltas);
    totalEx50 += toMins(row.ex50);
    totalEx70 += toMins(row.ex70);
    totalEx100 += toMins(row.ex100);
  });

  return {
    normais: toHHMM(totalNormais),
    faltas: toHHMM(totalFaltas),
    ex50: toHHMM(totalEx50),
    ex70: toHHMM(totalEx70),
    ex100: toHHMM(totalEx100),
    totalExtras: toHHMM(totalEx50 + totalEx70 + totalEx100)
  };
};

/**
 * Gera hash SHA-256 simulado para integridade da batida
 */
export const generatePunchHash = async (data: string): Promise<string> => {
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Configuração padrão de extras
 */
export const defaultExtraConfig: ExtraConfig = {
  'Dias Úteis': [{ coluna: '50' }],
  'Sábados': [{ coluna: '70' }],
  'Domingos': [{ coluna: '100' }],
  'Feriados': [{ coluna: '100' }],
  'Folgas': [{ coluna: '100' }]
};
