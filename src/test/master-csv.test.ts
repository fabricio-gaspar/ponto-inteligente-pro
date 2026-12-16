import { expect, it } from 'vitest';
import { createCsv } from '@/services/master/csv';

it('escapa delimitadores, aspas e fórmulas ao exportar dados não confiáveis',()=>{
  const csv=createCsv([['Nome','Observação'],['=HYPERLINK("x")','A;B'],['  +1','Linha\nseguinte']]);
  expect(csv).toContain('"\'=HYPERLINK(""x"")"');
  expect(csv).toContain('"\'  +1"');
  expect(csv).toContain('"A;B"');
  expect(csv.startsWith('\uFEFF')).toBe(true);
});
