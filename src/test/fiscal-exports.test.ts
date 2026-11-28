import {describe,it,expect} from 'vitest';
import {aej,afd,crc16,fiscalTime,latin1,reconcilePunchCounts,type ClosedEmployee,type FiscalHeader} from '../../supabase/functions/export-period/formats';
import {payrollBatch} from '../../supabase/functions/export-period/payroll';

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
