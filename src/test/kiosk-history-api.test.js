import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

const mocks=vi.hoisted(()=>({authorize:vi.fn(),tables:{},queries:[]}));
vi.mock('../../supabase/functions/_shared/access.ts',()=>({
  authorizeDevice:mocks.authorize,
  serviceClient:()=>({from:table=>{
    const filters=[];const query={
      select:()=>query,
      eq:(key,value)=>{filters.push(row=>row[key]===value);mocks.queries.push([table,key,value]);return query;},
      gte:(key,value)=>{filters.push(row=>row[key]>=value);return query;},
      lte:(key,value)=>{filters.push(row=>row[key]<=value);return query;},
      in:(key,values)=>{filters.push(row=>values.includes(row[key]));return query;},
      order:()=>query,
      range:(start,end)=>{query.slice=[start,end+1];return query;},
      maybeSingle:async()=>({data:(mocks.tables[table]||[]).find(row=>filters.every(f=>f(row)))||null,error:null}),
      then:resolve=>{let rows=(mocks.tables[table]||[]).filter(row=>filters.every(f=>f(row)));if(query.slice)rows=rows.slice(...query.slice);return Promise.resolve(resolve({data:rows,error:null}));},
    };return query;
  }})
}));
vi.mock('../../supabase/functions/_shared/paid-access.ts',()=>({requirePaidFeature:vi.fn()}));
let handler;
beforeAll(async()=>{vi.stubGlobal('Deno',{serve:fn=>{handler=fn;},env:{get:()=>undefined}});await import('../../supabase/functions/kiosk-terminal/index.ts');});
beforeEach(()=>{
  mocks.queries=[];
  mocks.authorize.mockReset();mocks.authorize.mockResolvedValue({organizationId:'org-a',companyId:'company-a',deviceId:'device-a'});
  const timestamp=new Date().toISOString();
  mocks.tables={
    organizations:[{id:'org-a',nome:'Organização A',slug:'a',status:'ATIVA',timezone:'UTC'}],
    companies:[{id:'company-a',organization_id:'org-a',nome:'Unidade A',ativo:true,rep_config:{}}],
    employees:[{id:'a',nome:'Pessoa A',organization_id:'org-a',empresa_id:'company-a',cpf:'segredo'}, {id:'b',nome:'Pessoa B',organization_id:'org-b',empresa_id:'company-b'}],
    punches:[{id:'1',employee_id:'a',organization_id:'org-a',empresa_id:'company-a',timestamp,type:'ENTRADA',status:'ATIVO',hash:'segredo'},
      {id:'2',employee_id:'b',organization_id:'org-b',empresa_id:'company-b',timestamp,type:'SAIDA',status:'ATIVO'},
      {id:'3',employee_id:'a',organization_id:'org-a',empresa_id:'company-a',timestamp,type:'SAIDA',status:'CANCELADO'}],
  };
});
const request=body=>new Request('https://example.test/kiosk-terminal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
it('limita o histórico ao aparelho e retorna somente nome, horário e tipo',async()=>{
  const response=await handler(request({action:'history',organizationId:'org-b',companyId:'company-b'}));
  expect(response.status).toBe(200);
  const result=await response.json();
  expect(result.items).toEqual([{name:'Pessoa A',timestamp:mocks.tables.punches[0].timestamp,type:'ENTRADA'}]);
  expect(mocks.queries).toContainEqual(['punches','organization_id','org-a']);
  expect(mocks.queries).toContainEqual(['punches','empresa_id','company-a']);
  expect(mocks.queries).toContainEqual(['employees','organization_id','org-a']);
  expect(mocks.queries).toContainEqual(['employees','empresa_id','company-a']);
});
it('não retorna histórico sem credencial válida do aparelho',async()=>{
  mocks.authorize.mockRejectedValue(new Error('dispositivo inválido'));
  const response=await handler(request({action:'history'}));
  expect(response.ok).toBe(false);expect(mocks.queries).toHaveLength(0);
});
it('considera o dia civil no fuso da empresa, inclusive antes das seis',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-20T04:00:00Z'));
  mocks.tables.organizations[0].timezone='America/Sao_Paulo';
  mocks.tables.punches=[
    {id:'1',employee_id:'a',organization_id:'org-a',empresa_id:'company-a',timestamp:'2026-12-20T03:30:00.000Z',type:'ENTRADA',status:'ATIVO'},
    {id:'2',employee_id:'a',organization_id:'org-a',empresa_id:'company-a',timestamp:'2026-12-20T02:30:00.000Z',type:'SAIDA',status:'ATIVO'},
  ];
  try {
    const response=await handler(request({action:'history'}));const result=await response.json();
    expect(result.items).toEqual([{name:'Pessoa A',timestamp:'2026-12-20T03:30:00.000Z',type:'ENTRADA'}]);
  } finally {vi.useRealTimers();}
});
