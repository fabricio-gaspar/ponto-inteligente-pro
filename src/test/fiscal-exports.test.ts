import {describe,it,expect} from 'vitest';
import {aej,afd,afdFilename,crc16,fiscalTime,latin1,reconcilePunchCounts,type ClosedEmployee,type FiscalHeader} from '../../supabase/functions/_shared/fiscal-preview/formats';
import {payrollBatch} from '../../supabase/functions/_shared/fiscal-preview/payroll';

const h:FiscalHeader={company:{name:'Fábrica de Teste',document:'12.ABC.345/0001-98'},developer:{name:'Emissor',document:'12345678901'},
  start:'2026-11-01',end:'2026-11-30',generated:'2026-12-01T08:00:00-0300',inpi:'BR 51 2026 123456-7',email:'qa@example.test',version:'1.0'};
const zone='America/Sao_Paulo';
const decode=(bytes:Uint8Array)=>new TextDecoder('iso-8859-1').decode(bytes);
function card():ClosedEmployee {
  return {employeeId:'qa',registration:'A',payrollCode:'0002',name:'João',cpf:'12345678901',
    punches:[{id:'in',timestamp:'2026-12-01T01:00:33Z',nsr:10,status:'ATIVO'},
      {id:'dup',timestamp:'2026-12-01T01:01:33Z',nsr:11,status:'CANCELADO',motivo_cancelamento:'Duplicada'},
      {id:'out',timestamp:'2026-12-01T06:30:07Z',nsr:12,status:'ATIVO'}],
    rows:[{dateObj:'2026-11-30',contractTimes:['22:00','03:30'],cargaDiaria:360,e1:'22:00',s1:'03:30',e2:'',s2:'',e3:'',s3:'',
      folga:false,normais:'04:00',ex50:'01:30',ex70:'',ex100:'',faltas:''}],
    summary:{ex50:'01:30',ex70:'',ex100:'',faltas:''}};
}
const mapping={ex50:'0101',ex70:'0102',ex100:'0103',faltas:'0104'};
describe('AFD 004',()=>{
  it('grava CRC Kermit, bytes Latin-1, largura fixa e contadores',()=>{
    expect(crc16('123456789')).toBe('2189');
    const event='0000000016'+'2026-11-30T12:00:00-0300'+'07';
    const bytes=afd(h,[event]);const lines=decode(bytes).split('\r\n');
    expect(bytes).toContain(225);
    expect(lines[0]).toHaveLength(302);
    expect(lines[0].slice(10,25)).toBe('112ABC345000198'.padEnd(15));
    expect(lines[0].slice(189,206)).toBe('5120261234567'.padEnd(17));
    expect(lines[0].slice(250,253)).toBe('004');
    expect(lines[0].slice(-4)).toBe(crc16(lines[0].slice(0,-4)));
    expect(lines[2]).toBe('999999999'+'000000000'.repeat(4)+'0000000010000000009');
    expect(lines[3]).toHaveLength(100);expect(lines[4]).toBe('');
  });
  it('rejeita lacuna de origem e caractere não representável',()=>{
    expect(()=>afd(h,[null])).toThrow(/evidência/);
    expect(()=>latin1('😀')).toThrow(/8859/);
  });
});
describe('AEJ 002',()=>{
  it('mantém as datas do turno noturno e identifica o motivo do descarte',()=>{
    const text=decode(aej(h,[card()],zone));
    expect(text).toContain('04|H1|360|2200|0330||\r\n');
    expect(text).toContain('05|1|2026-11-30T22:00:00-0300|1|E|1|O|H1|');
    expect(text).toContain('05|1|2026-11-30T22:01:00-0300|1|D|1|O||Duplicada');
    expect(text).toContain('05|1|2026-12-01T03:30:00-0300|1|S|1|O||');
    expect(text).toContain('99|1|1|1|1|3|0|0|1\r\n');
  });
  it('conserva o original desconsiderado e a correção justificada após meia-noite',()=>{
    const emp=card();emp.rows[0].s1='03:00';
    emp.edits=[{manual_edits:[{dateObj:'2026-11-30',field:'s1',value:'03:00',reason:'Correção conferida'}]}];
    const text=decode(aej(h,[emp],zone));
    expect(text).toContain('05|1|2026-12-01T03:30:00-0300|1|D|1|O||Correção conferida');
    expect(text).toContain('05|1|2026-12-01T03:00:00-0300||S|1|I||Correção conferida');
  });
  it('rejeita ajuste sem motivo e CPF ausente',()=>{
    const emp=card();emp.rows[0].s1='03:00';
    expect(()=>aej(h,[emp],zone)).toThrow(/manual/);
    delete emp.cpf;expect(()=>aej(h,[emp],zone)).toThrow(/CPF/);
  });
  it('rejeita delimitador e respeita offset diferente de Brasília',()=>{
    expect(()=>aej({...h,company:{...h.company,name:'x|y'}},[],zone)).toThrow();
    expect(fiscalTime('2026-11-30T12:15:56Z','America/Manaus')).toBe('2026-11-30T08:15:00-0400');
  });
});
describe('Contmatic',()=>{
  it('confere batidas do fechamento com originais e vigência do contrato',()=>{
    const emp=card();emp.rows[0].punchCount=2;
    expect(()=>reconcilePunchCounts(emp,zone)).not.toThrow();
    emp.rows[0].punchCount=1;
    expect(()=>reconcilePunchCounts(emp,zone)).toThrow(/Quantidade/);
    emp.departedOn='2026-11-29';
    expect(()=>reconcilePunchCounts(emp,zone)).toThrow(/vigência/);
  });
  it('soma em minutos, preserva a rubrica e confere com o resumo',()=>{
    expect(payrollBatch([card()],mapping)[0]).toEqual({employee:'2',event:'0101',minutes:90});
  });
  it('rejeita divergência, códigos repetidos e hora inválida',()=>{
    const emp=card();emp.summary.ex50='';
    expect(()=>payrollBatch([emp],mapping)).toThrow(/divergem/);
    expect(()=>payrollBatch([card(),card()],mapping)).toThrow(/duplicado/);
    expect(()=>payrollBatch([card()],{...mapping,ex50:mapping.faltas})).toThrow(/distintos/);
    emp.rows[0].ex50='01:99';expect(()=>payrollBatch([emp],mapping)).toThrow(/Duração/);
  });
});

describe('DSR e banco no fechamento', () => {
  const baseDay = { employeeId: 'qa', date: h.end, rest: 'none' as const, reason: 'Conferência',
    credit50: 0, credit70: 0, credit100: 0, used: 0, revision: 1 };
  function absent() {
    const emp = card();
    emp.punches = [];
    Object.assign(emp.rows[0], { e1: '', s1: '', faltas: '06:00', ex50: '' });
    Object.assign(emp.summary, { faltas: '06:00', ex50: '' });
    return emp;
  }
  it.each([['dsr', 1], ['holiday_rest', 4]] as const)('preserva %s sem desconto de falta integral', (rest, type) => {
    const emp = absent();
    emp.journeyDays = [{ ...baseDay, rest }];
    const file = decode(aej(h, [emp], zone));
    expect(file).toContain('07|1|' + type + '|2026-11-30||\r\n');
    expect(file).not.toContain('07|1|2|');
    expect(file).toContain('99|1|1|1|0|0|0|1|1\r\n');
    expect(payrollBatch([emp], mapping).find(e => e.event === mapping.faltas)?.minutes).toBe(0);
  });
  it('soma as três faixas no crédito do AEJ e preserva o residual na folha por rubrica', () => {
    const emp = card();
    Object.assign(emp.rows[0], { ex70: '00:15', ex100: '00:35' });
    Object.assign(emp.summary, { ex70: '00:15', ex100: '00:35' });
    emp.journeyDays = [{ ...baseDay, credit50: 30, credit70: 15, credit100: 20 }];
    expect(decode(aej(h, [emp], zone))).toContain('07|1|3|2026-11-30|65|1\r\n');
    expect(payrollBatch([emp], mapping).map(e => e.minutes)).toEqual([60, 0, 15, 0]);
  });
  it.each([0, 45, 360])('concilia a ausência integral com %i minutos de compensação', used => {
    const emp = absent();
    emp.journeyDays = [{ ...baseDay, used }];
    const records = decode(aej(h, [emp], zone)).split('\r\n').filter(r => r.startsWith('07|'));
    const expected = [];
    if (used) expected.push('07|1|3|2026-11-30|' + used + '|2');
    if (used < 360) expected.push('07|1|2|2026-11-30|' + (used ? 360 - used : '') + '|');
    expect(records).toEqual(expected);
    expect(payrollBatch([emp], mapping)[3].minutes).toBe(360 - used);
  });
  it('conserva os registros do fechamento legado e de uma revisão estornada', () => {
    const emp = card();
    const legacy = aej(h, [emp], zone);
    emp.journeyDays = [{ ...baseDay, revision: 2, reason: 'Estorno justificado' }];
    expect(aej(h, [emp], zone)).toEqual(legacy);
    expect(payrollBatch([emp], mapping)[0].minutes).toBe(90);
  });
  it('rejeita crédito acima da faixa, data sem cartão e dia duplicado', () => {
    const emp = card();
    emp.journeyDays = [{ ...baseDay, credit70: 5 }];
    expect(() => aej(h, [emp], zone)).toThrow(/excede/);
    expect(() => payrollBatch([emp], mapping)).toThrow(/excede/);
    emp.journeyDays = [{ ...baseDay, date: '2026-10-31' }];
    expect(() => aej(h, [emp], zone)).toThrow(/Data/);
    emp.journeyDays = [baseDay, baseDay];
    expect(() => aej(h, [emp], zone)).toThrow(/duplicada/);
  });
  it('usa INPI e documento do empregador no nome do AFD e aceita só eventos sensíveis de REP-P', () => {
    expect(afdFilename(h)).toBe('AFD512026123456712ABC345000198REP_P.txt');
    expect(afdFilename({...h, company: {name: 'Teste', document: '123.456.789-01'}})).toBe('AFD512026123456712345678901REP_P.txt');
    const prefix = '0000000016' + '2026-11-30T12:00:00-0300';
    for (const type of ['02', '07', '08']) expect(() => afd(h, [prefix + type])).not.toThrow();
    expect(() => afd(h, [prefix + '01'])).toThrow(/Registro fiscal/);
  });
});
