import { describe, expect, it } from 'vitest';
import { csvCell, csvRow, formatEspelhoCSV } from '@/services/exportService';

describe('neutralização de fórmulas em CSV exportado', () => {
  it('impede que um nome iniciado por fórmula vire fórmula na planilha', () => {
    expect(csvCell('=cmd|calc', ',')).toBe("'=cmd|calc");
    expect(csvCell('+1+1', ';')).toBe("'+1+1");
    expect(csvCell('-2+3', ';')).toBe("'-2+3");
    expect(csvCell('@nome', ',')).toBe("'@nome");
  });

  it('mantém intactos os valores comuns de relatório', () => {
    expect(csvCell('MARIA DA SILVA', ';')).toBe('MARIA DA SILVA');
    expect(csvCell('01:30', ',')).toBe('01:30');
    expect(csvCell(12, ',')).toBe('12');
    expect(csvCell(null, ',')).toBe('');
    expect(csvCell(undefined, ',')).toBe('');
  });

  it('cita a célula quando contém o separador, aspas ou quebra de linha', () => {
    expect(csvRow(['A;B', 'normal'], ';')).toBe('"A;B";normal');
    expect(csvRow(['d"entro'], ',')).toBe('"d""entro"');
    expect(csvRow(['linha1\nlinha2'], ',')).toBe('"linha1\nlinha2"');
  });

  it('monta uma linha completa separando corretamente os campos', () => {
    expect(csvRow(['10', 'JOÃO', '02:00'], ';')).toBe('10;JOÃO;02:00');
  });
  it('exporta todas as marcações e observações de conflito', () => {
    const csv = formatEspelhoCSV('Pessoa fictícia', 11, 2026, [{
      day: '30', weekday: 'Seg', e1: '08:00', s1: '10:00', e2: '10:30', s2: '12:30', e3: '13:00', s3: '15:00',
      additionalPunches: ['15:30', '17:30'], punchCount: 8, normais: '08:00', faltas: '', ex50: '', ex70: '', ex100: '',
      justificativa: { tipo: 'absence_credit', observacao: 'Abono parcial' },
    }]);
    expect(csv).toContain('Demais marcações,Observações');
    expect(csv).toContain('15:30 | 17:30');
    expect(csv).toContain('Abono: Abono parcial | Ocorrência e marcações no mesmo dia: conferir');
    expect(csv).toContain('13:00,15:00,08:00');
  });
});
