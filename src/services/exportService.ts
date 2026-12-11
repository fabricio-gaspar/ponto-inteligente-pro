/**
 * Export Service.
 * Os layouts AFDT/ACJEF abaixo são legados e não são apresentados como AEJ
 * ou arquivo oficial sem homologação jurídica e técnica específica.
 */

import { Employee, Punch, Company, Schedule } from '../types';
import { getEmployees, getEmployeeById, getPunchesByEmployee, getCompanyById, getScheduleById } from './databaseService';
import { generateTimecard } from './timecardService';
import { toMins, calcularAdicionalNoturno } from './calculationEngine';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';
import { requireActiveOrganizationId } from '@/services/organizationScope';


// ============= AFDT - Arquivo Fonte de Dados Tratados =============

interface AFDTHeader {
  tipoRegistro: '1';
  tipoCnpjCpf: '1' | '2';
  cnpjCpf: string;
  cei: string;
  razaoSocial: string;
  numFabricacao: string;
  dataInicial: string;
  dataFinal: string;
}

interface AFDTDetalhe {
  tipoRegistro: '2';
  numSeqRegistro: string;
  pis: string;
  dataMarcacao: string;
  horaMarcacao: string;
  codMarcacao: string;
}

interface AFDTTrailer {
  tipoRegistro: '9';
  numSeqRegistro: string;
}

/**
 * Gera arquivo AFDT conforme Portaria 1510
 */
export const generateAFDT = async (
  companyId: string,
  startDate: string,
  endDate: string
): Promise<string> => {
  const planState = getCommercialPlanState();
  if (!isFeatureEnabled(planState, 'exportacao')) {
    throw new Error(getFeatureAccessMessage('exportacao'));
  }

  const company = await getCompanyById(companyId);
  if (!company) throw new Error('Empresa não encontrada');

  const allEmployees = await getEmployees();
  const employees = allEmployees.filter(e => e.empresa_id === companyId);
  
  const lines: string[] = [];
  let sequencia = 1;

  const header = formatAFDTHeader({
    tipoRegistro: '1',
    tipoCnpjCpf: company.tipo_documento === 'CNPJ' ? '1' : '2',
    cnpjCpf: company.cnpj.replace(/\D/g, '').padStart(14, '0'),
    cei: (company.cei || '').padStart(12, '0'),
    razaoSocial: company.nome.substring(0, 150).padEnd(150, ' '),
    numFabricacao: 'REP-P001'.padEnd(17, '0'),
    dataInicial: formatDateAFDT(startDate),
    dataFinal: formatDateAFDT(endDate),
  });
  lines.push(header);

  for (const emp of employees) {
    const punches = await getPunchesByEmployee(emp.id, startDate, endDate);
    
    punches.forEach(punch => {
      const detalhe = formatAFDTDetalhe({
        tipoRegistro: '2',
        numSeqRegistro: String(sequencia).padStart(9, '0'),
        pis: (emp.pis_pasep || '').replace(/\D/g, '').padStart(12, '0'),
        dataMarcacao: formatDateAFDT(punch.timestamp.split('T')[0]),
        horaMarcacao: punch.timestamp.split('T')[1].substring(0, 5).replace(':', ''),
        codMarcacao: getCodMarcacao(punch.type),
      });
      lines.push(detalhe);
      sequencia++;
    });
  }

  const trailer = formatAFDTTrailer({
    tipoRegistro: '9',
    numSeqRegistro: String(sequencia).padStart(9, '0'),
  });
  lines.push(trailer);

  return lines.join('\r\n');
};

const formatAFDTHeader = (h: AFDTHeader): string => {
  return `${h.tipoRegistro}${h.tipoCnpjCpf}${h.cnpjCpf}${h.cei}${h.razaoSocial}${h.numFabricacao}${h.dataInicial}${h.dataFinal}`;
};

const formatAFDTDetalhe = (d: AFDTDetalhe): string => {
  return `${d.tipoRegistro}${d.numSeqRegistro}${d.pis}${d.dataMarcacao}${d.horaMarcacao}${d.codMarcacao}`;
};

const formatAFDTTrailer = (t: AFDTTrailer): string => {
  return `${t.tipoRegistro}${t.numSeqRegistro}`;
};

const formatDateAFDT = (date: string): string => {
  const [year, month, day] = date.split('-');
  return `${day}${month}${year}`;
};

const getCodMarcacao = (type: Punch['type']): string => {
  switch (type) {
    case 'ENTRADA': return 'E';
    case 'SAIDA': return 'S';
    case 'INICIO_INTERVALO': return 'I';
    case 'FIM_INTERVALO': return 'F';
    default: return 'X';
  }
};

// ============= ACJEF =============

/** Converte minutos em string HHMM com 4 dígitos (ex: 480 → "0800") */
const minsToHHMM4 = (mins: number): string => {
  if (!mins || mins <= 0) return '0000';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`;
};

interface ACJEFHeader {
  tipoRegistro: '1';
  tipoCnpjCpf: '1' | '2';
  cnpjCpf: string;
  cei: string;
  razaoSocial: string;
  anoReferencia: string;
  mesReferencia: string;
}

interface ACJEFDetalhe {
  tipoRegistro: '2';
  pis: string;
  data: string;
  horasTrabalhadasDiurnas: string;
  horasTrabalhadasNoturnas: string;
  horasExtrasDiurnas: string;
  horasExtrasNoturnas: string;
  horasFaltaAtrasos: string;
}

export const generateACJEF = async (
  companyId: string,
  month: number,
  year: number
): Promise<string> => {
  const planState = getCommercialPlanState();
  if (!isFeatureEnabled(planState, 'exportacao')) {
    throw new Error(getFeatureAccessMessage('exportacao'));
  }

  const company = await getCompanyById(companyId);
  if (!company) throw new Error('Empresa não encontrada');

  const allEmployees = await getEmployees();
  const employees = allEmployees.filter(e => e.empresa_id === companyId);
  
  const lines: string[] = [];

  const header = formatACJEFHeader({
    tipoRegistro: '1',
    tipoCnpjCpf: company.tipo_documento === 'CNPJ' ? '1' : '2',
    cnpjCpf: company.cnpj.replace(/\D/g, '').padStart(14, '0'),
    cei: (company.cei || '').padStart(12, '0'),
    razaoSocial: company.nome.substring(0, 150).padEnd(150, ' '),
    anoReferencia: String(year),
    mesReferencia: String(month).padStart(2, '0'),
  });
  lines.push(header);

  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;

  for (const emp of employees) {
    // ACJEF com dados reais via timecardService (Portaria 671/2021)
    const timecard = await generateTimecard(emp.id, year, month);
    if (!timecard) continue;

    timecard.rows.forEach(row => {
      // Apenas dias com atividade real (com batidas ou não-folga)
      if (row.folga && !row.e1) return;

      const normaisMin = toMins(row.normais || '');
      const ex50Min = toMins(row.ex50 || '');
      const ex70Min = toMins(row.ex70 || '');
      const ex100Min = toMins(row.ex100 || '');
      const faltasMin = toMins(row.faltas || '');

      const totalExtrasMin = ex50Min + ex70Min + ex100Min;

      // Calcular adicional noturno real (Art. 73 CLT + Portaria 671)
      const { noturnasNormais, noturnasExtras } = calcularAdicionalNoturno(
        row.e1 || '', row.s1 || '',
        row.e2 || '', row.s2 || '',
        row.e3 || '', row.s3 || '',
        normaisMin
      );

      const detalhe = formatACJEFDetalhe({
        tipoRegistro: '2',
        pis: (emp.pis_pasep || '').replace(/\D/g, '').padStart(12, '0'),
        data: formatDateAFDT(row.dateObj),
        horasTrabalhadasDiurnas: minsToHHMM4(Math.max(0, normaisMin - noturnasNormais)),
        horasTrabalhadasNoturnas: minsToHHMM4(noturnasNormais),
        horasExtrasDiurnas: minsToHHMM4(Math.max(0, totalExtrasMin - noturnasExtras)),
        horasExtrasNoturnas: minsToHHMM4(noturnasExtras),
        horasFaltaAtrasos: minsToHHMM4(faltasMin),
      });
      lines.push(detalhe);
    });
  }

  lines.push(`9${String(lines.length + 1).padStart(9, '0')}`);
  return lines.join('\r\n');
};


const formatACJEFHeader = (h: ACJEFHeader): string => {
  return `${h.tipoRegistro}${h.tipoCnpjCpf}${h.cnpjCpf}${h.cei}${h.razaoSocial}${h.anoReferencia}${h.mesReferencia}`;
};

const formatACJEFDetalhe = (d: ACJEFDetalhe): string => {
  return `${d.tipoRegistro}${d.pis}${d.data}${d.horasTrabalhadasDiurnas}${d.horasTrabalhadasNoturnas}${d.horasExtrasDiurnas}${d.horasExtrasNoturnas}${d.horasFaltaAtrasos}`;
};

// ============= Utilitário para hash SHA-256 do arquivo =============

const hashArquivo = async (content: string): Promise<string> => {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

// ============= Registrar log de exportação fiscal (Portaria 671/2021) =============

const registrarExportLog = async (
  tipo: 'AFDT' | 'ACJEF' | 'ESPELHO_CSV',
  empresaId: string | null,
  periodoInicio: string | null,
  periodoFim: string | null,
  conteudo: string
): Promise<void> => {
  try {
    const hash = await hashArquivo(conteudo);
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('export_logs').insert({
      organization_id: requireActiveOrganizationId(),
      tipo,
      empresa_id: empresaId || null,
      periodo_inicio: periodoInicio || null,
      periodo_fim: periodoFim || null,
      usuario_id: user?.id || null,
      usuario_email: user?.email || null,
      hash_arquivo: hash,
    });
  } catch (e: unknown) {
    console.warn('[ExportLog] Falha ao registrar log de exportação:', e);
  }
};

// ============= Export Helpers =============

/**
 * Neutraliza células de CSV: impede que um texto iniciado por fórmula
 * (=, +, -, @, tab ou CR) seja executado pelo editor de planilhas de quem
 * abre o arquivo, e cita a célula quando contém separador, aspas ou quebra
 * de linha.
 */
export const csvCell = (value: unknown, delimiter = ','): string => {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (text.includes(delimiter) || text.includes('"') || text.includes('\n') || text.includes('\r')) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

export const csvRow = (values: unknown[], delimiter = ','): string =>
  values.map((value) => csvCell(value, delimiter)).join(delimiter);

export const downloadTextFile = (content: string, filename: string): void => {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportAFDT = async (
  companyId: string,
  startDate: string,
  endDate: string
): Promise<void> => {
  const content = await generateAFDT(companyId, startDate, endDate);
  const filename = `AFDT_${startDate}_${endDate}.txt`;
  await registrarExportLog('AFDT', companyId, startDate, endDate, content);
  downloadTextFile(content, filename);
};

export const exportACJEF = async (
  companyId: string,
  month: number,
  year: number
): Promise<void> => {
  const content = await generateACJEF(companyId, month, year);
  const filename = `ACJEF_${year}${String(month).padStart(2, '0')}.txt`;
  const periodoInicio = `${year}-${String(month).padStart(2, '0')}-01`;
  const periodoFim = `${year}-${String(month).padStart(2, '0')}-31`;
  await registrarExportLog('ACJEF', companyId, periodoInicio, periodoFim, content);
  downloadTextFile(content, filename);
};

export const exportEspelhoCSV = async (
  employeeId: string,
  month: number,
  year: number,
  rows: Array<{
    day: string; weekday: string; e1: string; s1: string; e2: string; s2: string;
    e3: string; s3: string; normais: string; faltas: string; ex50: string; ex70: string; ex100: string;
  }>
): Promise<void> => {
  const employee = await getEmployeeById(employeeId);
  const lines = [
    csvCell(`Espelho de Ponto - ${employee?.nome || 'Funcionário'}`),
    csvCell(`Período: ${month}/${year}`),
    '',
    csvRow(['Dia', 'Semana', 'E1', 'S1', 'E2', 'S2', 'E3', 'S3', 'Normais', 'Faltas', 'Ex50%', 'Ex70%', 'Ex100%']),
  ];

  rows.forEach(row => {
    lines.push(
      csvRow([
        row.day, row.weekday, row.e1 || '-', row.s1 || '-', row.e2 || '-', row.s2 || '-',
        row.e3 || '-', row.s3 || '-', row.normais || '-', row.faltas || '-',
        row.ex50 || '-', row.ex70 || '-', row.ex100 || '-',
      ])
    );
  });

  const content = lines.join('\n');
  const filename = `Espelho_${employee?.matricula || employeeId}_${year}${String(month).padStart(2, '0')}.csv`;
  const periodoInicio = `${year}-${String(month).padStart(2, '0')}-01`;
  const periodoFim = `${year}-${String(month).padStart(2, '0')}-31`;
  await registrarExportLog('ESPELHO_CSV', employee?.empresa_id || null, periodoInicio, periodoFim, content);
  downloadTextFile(content, filename);
};
