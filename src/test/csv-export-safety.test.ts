import { describe, expect, it } from 'vitest';
import { csvCell, csvRow } from '@/services/exportService';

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
});
