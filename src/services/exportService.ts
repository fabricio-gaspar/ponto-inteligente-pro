/**
 * Export Service - Geração de arquivos AFDT e ACJEF
 * Conforme Portaria MTE 1510/2009 e 671/2021
 */

import { Employee, Punch, Company, Schedule } from '../types';
import { getEmployees, getEmployeeById, getPunchesByEmployee, getCompanyById, getScheduleById } from './databaseService';
import { format } from 'date-fns';

// ============= AFDT - Arquivo Fonte de Dados Tratados =============

interface AFDTHeader {
  tipoRegistro: '1';
  tipoCnpjCpf: '1' | '2'; // 1=CNPJ, 2=CPF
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
 * Arquivo de Dados Tratados
 */
export const generateAFDT = (
  companyId: string,
  startDate: string,
  endDate: string
): string => {
  const company = getCompanyById(companyId);
  if (!company) throw new Error('Empresa não encontrada');

  const employees = getEmployees().filter(e => e.empresa_id === companyId);
  
  const lines: string[] = [];
  let sequencia = 1;

  // Header (Tipo 1)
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

  // Detalhes (Tipo 2) - Marcações
  employees.forEach(emp => {
    const punches = getPunchesByEmployee(emp.id, startDate, endDate);
    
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
  });

  // Trailer (Tipo 9)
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
  // Converte YYYY-MM-DD para DDMMYYYY
  const [year, month, day] = date.split('-');
  return `${day}${month}${year}`;
};

const getCodMarcacao = (type: Punch['type']): string => {
  switch (type) {
    case 'ENTRADA':
      return 'E';
    case 'SAIDA':
      return 'S';
    case 'INICIO_INTERVALO':
      return 'I';
    case 'FIM_INTERVALO':
      return 'F';
    default:
      return 'X';
  }
};

// ============= ACJEF - Arquivo de Controle de Jornada para Efeitos Fiscais =============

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

/**
 * Gera arquivo ACJEF conforme Portaria 1510
 * Arquivo de Controle de Jornada para Efeitos Fiscais
 */
export const generateACJEF = (
  companyId: string,
  month: number,
  year: number
): string => {
  const company = getCompanyById(companyId);
  if (!company) throw new Error('Empresa não encontrada');

  const employees = getEmployees().filter(e => e.empresa_id === companyId);
  
  const lines: string[] = [];

  // Header (Tipo 1)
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

  // Detalhes (Tipo 2) - Resumo por funcionário/dia
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;

  employees.forEach(emp => {
    const punches = getPunchesByEmployee(emp.id, startDate, endDate);
    
    // Agrupar por dia
    const punchesByDay = new Map<string, Punch[]>();
    punches.forEach(p => {
      const day = p.timestamp.split('T')[0];
      if (!punchesByDay.has(day)) {
        punchesByDay.set(day, []);
      }
      punchesByDay.get(day)!.push(p);
    });

    punchesByDay.forEach((dayPunches, day) => {
      const detalhe = formatACJEFDetalhe({
        tipoRegistro: '2',
        pis: (emp.pis_pasep || '').replace(/\D/g, '').padStart(12, '0'),
        data: formatDateAFDT(day),
        horasTrabalhadasDiurnas: '0800', // Placeholder - calcular real
        horasTrabalhadasNoturnas: '0000',
        horasExtrasDiurnas: '0000',
        horasExtrasNoturnas: '0000',
        horasFaltaAtrasos: '0000',
      });
      lines.push(detalhe);
    });
  });

  // Trailer
  lines.push(`9${String(lines.length + 1).padStart(9, '0')}`);

  return lines.join('\r\n');
};

const formatACJEFHeader = (h: ACJEFHeader): string => {
  return `${h.tipoRegistro}${h.tipoCnpjCpf}${h.cnpjCpf}${h.cei}${h.razaoSocial}${h.anoReferencia}${h.mesReferencia}`;
};

const formatACJEFDetalhe = (d: ACJEFDetalhe): string => {
  return `${d.tipoRegistro}${d.pis}${d.data}${d.horasTrabalhadasDiurnas}${d.horasTrabalhadasNoturnas}${d.horasExtrasDiurnas}${d.horasExtrasNoturnas}${d.horasFaltaAtrasos}`;
};

// ============= Export Helpers =============

/**
 * Download de arquivo texto
 */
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

/**
 * Exporta AFDT e inicia download
 */
export const exportAFDT = (
  companyId: string,
  startDate: string,
  endDate: string
): void => {
  const content = generateAFDT(companyId, startDate, endDate);
  const filename = `AFDT_${startDate}_${endDate}.txt`;
  downloadTextFile(content, filename);
};

/**
 * Exporta ACJEF e inicia download
 */
export const exportACJEF = (
  companyId: string,
  month: number,
  year: number
): void => {
  const content = generateACJEF(companyId, month, year);
  const filename = `ACJEF_${year}${String(month).padStart(2, '0')}.txt`;
  downloadTextFile(content, filename);
};

/**
 * Exporta espelho de ponto como CSV
 */
export const exportEspelhoCSV = (
  employeeId: string,
  month: number,
  year: number,
  rows: Array<{
    day: string;
    weekday: string;
    e1: string;
    s1: string;
    e2: string;
    s2: string;
    e3: string;
    s3: string;
    normais: string;
    faltas: string;
    ex50: string;
    ex70: string;
    ex100: string;
  }>
): void => {
  const employee = getEmployeeById(employeeId);
  const lines = [
    `Espelho de Ponto - ${employee?.nome || 'Funcionário'}`,
    `Período: ${month}/${year}`,
    '',
    'Dia,Semana,E1,S1,E2,S2,E3,S3,Normais,Faltas,Ex50%,Ex70%,Ex100%',
  ];

  rows.forEach(row => {
    lines.push(
      `${row.day},${row.weekday},${row.e1 || '-'},${row.s1 || '-'},${row.e2 || '-'},${row.s2 || '-'},${row.e3 || '-'},${row.s3 || '-'},${row.normais || '-'},${row.faltas || '-'},${row.ex50 || '-'},${row.ex70 || '-'},${row.ex100 || '-'}`
    );
  });

  const content = lines.join('\n');
  const filename = `Espelho_${employee?.matricula || employeeId}_${year}${String(month).padStart(2, '0')}.csv`;
  downloadTextFile(content, filename);
};
