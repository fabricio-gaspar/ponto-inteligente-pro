import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';

const mocks=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),authorizeDevice:vi.fn()}));
vi.mock('../../supabase/functions/_shared/access.ts',()=>({authorizeDevice:mocks.authorizeDevice,serviceClient:()=>({rpc:mocks.rpc,from:mocks.from})}));
vi.mock('../../supabase/functions/_shared/paid-access.ts',()=>({requirePaidFeature:vi.fn()}));
let handler;
beforeAll(async()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Deno',{serve:fn=>{handler=fn;},env:{get:()=>undefined}});await import('../../supabase/functions/kiosk-terminal/index.ts');});
beforeEach(()=>{mocks.rpc.mockReset();mocks.from.mockReset();mocks.authorizeDevice.mockReset();});
function request(body){return new Request('https://example.test/kiosk-terminal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
describe('vinculação por endereço de empresa',()=>{
  it('retorna o domínio público do dispositivo junto do identificador interno',async()=>{
    mocks.authorizeDevice.mockResolvedValue({organizationId:'org',companyId:'unit'});
    mocks.from.mockImplementation(table=>{
      const data=table==='companies'?{id:'unit',nome:'Unidade',ativo:true,rep_config:{}}:{id:'org',nome:'Seasa',slug:'ceasa-embalagens',domain_slug:'seasaembalagens',display_name:'Seasa Embalagens',status:'active',timezone:'America/Sao_Paulo'};
      const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data,error:null})};return query;
    });
    const response=await handler(request({action:'status'}));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({organizationSlug:'ceasa-embalagens',organizationDomainSlug:'seasaembalagens',organizationName:'Seasa Embalagens'});
  });
  it('não instala credencial quando o código pertence a outra empresa',async()=>{
    mocks.rpc.mockResolvedValue({data:null,error:{message:'inválido'}});
    const response=await handler(request({action:'pair',code:'a'.repeat(32),slug:'outra-empresa'}));
    expect(mocks.rpc).toHaveBeenCalledWith('claim_kiosk_pairing_for_tenant',expect.objectContaining({p_slug:'outra-empresa'}));
    expect(response.status).toBe(400);expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('mantém o fluxo antigo para aparelhos sem endereço específico',async()=>{
    mocks.rpc.mockResolvedValue({data:{public_id:'20000000-0000-4000-8000-000000000001'},error:null});
    const response=await handler(request({action:'pair',code:'a'.repeat(32)}));
    expect(mocks.rpc).toHaveBeenCalledWith('claim_kiosk_pairing',expect.any(Object));
    expect(response.status).toBe(201);expect(response.headers.get('set-cookie')).toContain('__Host-ponto-terminal=');
  });
  it('vincula um código numérico apenas ao domínio da empresa',async()=>{
    mocks.rpc.mockResolvedValue({data:{status:'paired',public_id:'20000000-0000-4000-8000-000000000001'},error:null});
    const response=await handler(request({action:'pair',code:'0123 4567',slug:'seasaembalagens'}));
    expect(mocks.rpc).toHaveBeenCalledWith('claim_numeric_kiosk_pairing_for_tenant',expect.objectContaining({p_code:'01234567',p_slug:'seasaembalagens'}));
    expect(response.status).toBe(201);expect(response.headers.get('set-cookie')).toContain('__Host-ponto-terminal=');
  });
  it('não aceita código numérico sem o domínio da empresa',async()=>{
    const response=await handler(request({action:'pair',code:'01234567'}));
    expect(response.status).toBe(400);expect(mocks.rpc).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('bloqueia tentativas excedidas e não instala credencial',async()=>{
    mocks.rpc.mockResolvedValue({data:{status:'limited'},error:null});
    const response=await handler(request({action:'pair',code:'01234567',slug:'seasaembalagens'}));
    expect(response.status).toBe(429);expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('falha de forma fechada quando a verificação não está disponível',async()=>{
    mocks.rpc.mockResolvedValue({data:null,error:{message:'offline'}});
    const response=await handler(request({action:'pair',code:'01234567',slug:'seasaembalagens'}));
    expect(response.status).toBe(503);expect(response.headers.get('set-cookie')).toBeNull();
  });
});
