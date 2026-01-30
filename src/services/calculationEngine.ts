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
 * 
 * ALMOÇO LIVRE:
 * Quando almocoLivre = true, o funcionário pode sair para almoço em qualquer horário.
 * O sistema valida apenas:
 * - Se cumpriu a carga diária total
 * - Se teve intervalo mínimo de 1h para refeição (CLT)
 */
export const calculateRow = (row: PointRow, cargaDiaria: number, tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA' = 'UTIL', extraConfig: ExtraConfig = defaultExtraConfig): CalculatedRow => {
  // Calcula tempo trabalhado em cada período
  const t1 = calcDiff(row.e1, row.s1);
  const t2 = calcDiff(row.e2, row.s2);
  const t3 = calcDiff(row.e3, row.s3);
  
  // ============= ALMOÇO LIVRE: Validação de Intervalo =============
  // Intervalo entre período 1 (saída) e período 2 (entrada) = intervalo de almoço
  const intervaloAlmoco = calcDiff(row.s1, row.e2);
  const intervaloMinimo = row.intervaloMinimo ?? 60; // Padrão CLT: 1 hora
  const almocoLivre = row.almocoLivre ?? false;
  
  // Gera alerta se intervalo menor que mínimo (só quando há intervalo detectado)
  // Quando almocoLivre está ativo, valida apenas o intervalo mínimo
  const alertaIntervalo = almocoLivre && intervaloAlmoco > 0 && intervaloAlmoco < intervaloMinimo;
  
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
    ex100,
    alertaIntervalo,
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

// ============= DSR (Descanso Semanal Remunerado) =============

export interface DSRResult {
  valor: number;
  perdido: boolean;
  motivo?: string;
}

/**
 * Calcula DSR (Descanso Semanal Remunerado)
 * Conforme CLT/Portaria 671 - Perda de DSR quando há faltas na semana
 */
export const calculateDSR = (
  weekRows: CalculatedRow[], 
  valorDiario: number
): DSRResult => {
  // Verifica se há faltas na semana
  let temFalta = false;
  let totalFaltasMinutos = 0;
  
  weekRows.forEach(row => {
    const faltaMins = toMins(row.faltas);
    if (faltaMins > 0) {
      temFalta = true;
      totalFaltasMinutos += faltaMins;
    }
  });
  
  if (temFalta) {
    return {
      valor: 0,
      perdido: true,
      motivo: `Faltas na semana: ${toHHMM(totalFaltasMinutos)}`
    };
  }
  
  return {
    valor: valorDiario,
    perdido: false
  };
};

// ============= Jornada 44h Semanais =============

export interface Week44hResult {
  horasDiarias: string;
  minutosSemanais: number;
  distribuicao: number[];
}

/**
 * Calcula jornada 44h semanais
 * Distribui automaticamente em 5 ou 6 dias úteis
 */
export const calculate44hWeek = (
  diasTrabalho: number = 5,
  horasTotaisSemanais: number = 44
): Week44hResult => {
  const minutosSemanais = horasTotaisSemanais * 60;
  const minutosPorDia = Math.floor(minutosSemanais / diasTrabalho);
  const resto = minutosSemanais % diasTrabalho;
  
  // Distribui os minutos extras nos primeiros dias
  const distribuicao: number[] = [];
  for (let i = 0; i < diasTrabalho; i++) {
    distribuicao.push(minutosPorDia + (i < resto ? 1 : 0));
  }
  
  return {
    horasDiarias: toHHMM(minutosPorDia),
    minutosSemanais,
    distribuicao
  };
};

// ============= Banco de Horas =============

export interface BancoHorasResult {
  saldo: number; // em minutos
  creditos: number; // horas extras trabalhadas
  debitos: number; // horas devidas
  saldoFormatado: string;
}

/**
 * Calcula banco de horas (compensação)
 * Positivo = crédito (trabalhou mais), Negativo = débito (trabalhou menos)
 */
export const calculateBancoHoras = (
  rows: CalculatedRow[],
  saldoAnterior: number = 0
): BancoHorasResult => {
  let creditos = 0;
  let debitos = 0;
  
  rows.forEach(row => {
    // Soma todas as horas extras como créditos
    creditos += toMins(row.ex50);
    creditos += toMins(row.ex70);
    creditos += toMins(row.ex100);
    
    // Soma faltas como débitos
    debitos += toMins(row.faltas);
  });
  
  const saldoPeriodo = creditos - debitos;
  const saldoTotal = saldoAnterior + saldoPeriodo;
  
  return {
    saldo: saldoTotal,
    creditos,
    debitos,
    saldoFormatado: formatSaldoBancoHoras(saldoTotal)
  };
};

/**
 * Formata saldo do banco de horas (pode ser negativo)
 */
export const formatSaldoBancoHoras = (mins: number): string => {
  const isNegativo = mins < 0;
  const absMinutos = Math.abs(mins);
  const h = Math.floor(absMinutos / 60);
  const m = absMinutos % 60;
  const formatted = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  return isNegativo ? `-${formatted}` : `+${formatted}`;
};

// ============= Resumo Semanal =============

export interface WeekSummary {
  semana: number;
  dataInicio: string;
  dataFim: string;
  normais: string;
  extras: string;
  faltas: string;
  dsr: DSRResult;
}

/**
 * Agrupa linhas por semana e calcula resumo
 */
export const calculateWeekSummaries = (
  rows: CalculatedRow[],
  valorDSR: number = 0
): WeekSummary[] => {
  const weeks: WeekSummary[] = [];
  let currentWeek: CalculatedRow[] = [];
  let weekNumber = 1;
  
  rows.forEach((row) => {
    currentWeek.push(row);
    
    // Se é domingo ou último dia, fecha a semana
    if (row.weekday === 'Dom' || row === rows[rows.length - 1]) {
      const summary = calculateSummary(currentWeek);
      const dsr = calculateDSR(currentWeek, valorDSR);
      
      weeks.push({
        semana: weekNumber,
        dataInicio: currentWeek[0]?.dateObj || '',
        dataFim: currentWeek[currentWeek.length - 1]?.dateObj || '',
        normais: summary.normais,
        extras: summary.totalExtras,
        faltas: summary.faltas,
        dsr
      });
      
      weekNumber++;
      currentWeek = [];
    }
  });
  
  return weeks;
};

// ============= Resumo Mensal Completo =============

export interface MonthSummary {
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
  totalExtras: string;
  dsrTotal: number;
  dsrPerdido: number;
  bancoHorasSaldo: number;
  bancoHorasSaldoFormatado: string;
}

/**
 * Calcula resumo mensal completo com DSR e banco de horas
 */
export const calculateMonthSummary = (
  rows: CalculatedRow[],
  valorDSR: number = 0,
  saldoBancoAnterior: number = 0
): MonthSummary => {
  const baseSummary = calculateSummary(rows);
  const weekSummaries = calculateWeekSummaries(rows, valorDSR);
  const bancoHoras = calculateBancoHoras(rows, saldoBancoAnterior);
  
  let dsrTotal = 0;
  let dsrPerdido = 0;
  
  weekSummaries.forEach(week => {
    if (week.dsr.perdido) {
      dsrPerdido += valorDSR;
    } else {
      dsrTotal += week.dsr.valor;
    }
  });
  
  return {
    ...baseSummary,
    dsrTotal,
    dsrPerdido,
    bancoHorasSaldo: bancoHoras.saldo,
    bancoHorasSaldoFormatado: bancoHoras.saldoFormatado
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
