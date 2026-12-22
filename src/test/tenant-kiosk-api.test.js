import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { HttpError } from '../../supabase/functions/_shared/http.ts';

const mocks=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),authorizeDevice:vi.fn(),authorizeUser:vi.fn()}));
vi.mock('../../supabase/functions/_shared/access.ts',()=>({authorizeDevice:mocks.authorizeDevice,authorizeUser:mocks.authorizeUser,serviceClient:()=>({rpc:mocks.rpc,from:mocks.from})}));
vi.mock('../../supabase/functions/_shared/paid-access.ts',()=>({requirePaidFeature:vi.fn()}));
let handler;
beforeAll(async()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Deno',{serve:fn=>{handler=fn;},env:{get:()=>undefined}});await import('../../supabase/functions/kiosk-terminal/index.ts');});
beforeEach(()=>{mocks.rpc.mockReset();mocks.from.mockReset();mocks.authorizeDevice.mockReset();mocks.authorizeUser.mockReset();});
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
  it('registra apenas o formato da tentativa, sem registrar o código',async()=>{
    const log=vi.spyOn(console,'info').mockImplementation(()=>{});
    try {
      const code='123456789';
      const response=await handler(request({action:'pair',code,slug:'seasaembalagens-quiosque'}));
      expect(response.status).toBe(400);
      expect(log).toHaveBeenCalledWith('kiosk_pair_attempt',{codeLength:9,codeFormat:'invalid',slugPresent:true,slugHasKioskSuffix:true});
      expect(JSON.stringify(log.mock.calls)).not.toContain(code);
    } finally { log.mockRestore(); }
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

describe('verificação de revogação do terminal',()=>{
  const publicId='20000000-0000-4000-8000-000000000001';
  const secret='a'.repeat(64);
  const cookie=`__Host-ponto-terminal=${publicId}.${secret}`;
  const statusRequest=(value=cookie,action='status')=>new Request('https://example.test/kiosk-terminal',{
    method:'POST',headers:{'Content-Type':'application/json',cookie:value},body:JSON.stringify({action}),
  });
  const rejected=()=>new HttpError(401,'Dispositivo não autorizado.','INVALID_DEVICE');
  async function hash(value){return [...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(byte=>byte.toString(16).padStart(2,'0')).join('');}
  function lookup(result){
    const query={select:vi.fn(()=>query),eq:vi.fn(()=>query),maybeSingle:vi.fn(async()=>result)};
    mocks.from.mockReturnValue(query);return query;
  }
  it('identifica revogação somente para a credencial do próprio aparelho e mantém o cookie',async()=>{
    mocks.authorizeDevice.mockRejectedValue(rejected());
    const query=lookup({data:{status:'revoked',secret_hash:await hash(secret)},error:null});
    const response=await handler(statusRequest());
    expect(response.status).toBe(401);expect(await response.json()).toMatchObject({code:'DEVICE_REVOKED'});
    expect(query.eq).toHaveBeenCalledWith('public_id',publicId);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('não revela revogação quando a credencial não corresponde',async()=>{
    mocks.authorizeDevice.mockRejectedValue(rejected());lookup({data:{status:'revoked',secret_hash:await hash('b'.repeat(64))},error:null});
    const response=await handler(statusRequest());
    expect(response.status).toBe(401);expect(await response.json()).toMatchObject({code:'INVALID_DEVICE'});
  });
  it('não confunde uma credencial inválida de aparelho ativo com revogação',async()=>{
    mocks.authorizeDevice.mockRejectedValue(rejected());lookup({data:{status:'active',secret_hash:await hash(secret)},error:null});
    const response=await handler(statusRequest());
    expect(response.status).toBe(401);expect(await response.json()).toMatchObject({code:'INVALID_DEVICE'});
  });
  it('não informa revogação quando a consulta ao banco está indisponível',async()=>{
    mocks.authorizeDevice.mockRejectedValue(rejected());lookup({data:null,error:{message:'indisponível'}});
    const response=await handler(statusRequest());
    expect(response.status).toBe(503);expect(await response.json()).not.toHaveProperty('code','DEVICE_REVOKED');
  });
  it('não consulta nem revela o estado em outras ações do terminal',async()=>{
    mocks.authorizeDevice.mockRejectedValue(rejected());
    const response=await handler(statusRequest(cookie,'history'));
    expect(response.status).toBe(401);expect(await response.json()).toMatchObject({code:'INVALID_DEVICE'});
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe('desconexão administrativa do aparelho atual',()=>{
  const device={organizationId:'10000000-0000-4000-8000-000000000001',companyId:'20000000-0000-4000-8000-000000000001',deviceId:'30000000-0000-4000-8000-000000000001'};
  const actor={userId:'40000000-0000-4000-8000-000000000001',role:'admin'};
  const disconnect=(body={action:'disconnect'})=>new Request('https://example.test/kiosk-terminal',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer synthetic-session'},body:JSON.stringify(body)});
  beforeEach(()=>{mocks.authorizeDevice.mockResolvedValue(device);mocks.authorizeUser.mockResolvedValue(actor);});
  it('autoriza aparelho e administrador, revoga apenas o vínculo atual e expira o cookie',async()=>{
    mocks.rpc.mockResolvedValue({data:true,error:null});const req=disconnect();const response=await handler(req);
    expect(response.status).toBe(200);expect(await response.json()).toEqual({disconnected:true});
    expect(mocks.authorizeUser).toHaveBeenCalledWith(req,device.organizationId,['owner','admin']);
    expect(mocks.authorizeDevice.mock.invocationCallOrder[0]).toBeLessThan(mocks.authorizeUser.mock.invocationCallOrder[0]);
    expect(mocks.rpc).toHaveBeenCalledWith('disconnect_kiosk_device',{p_organization_id:device.organizationId,p_device_id:device.deviceId,p_actor_id:actor.userId});
    const cookie=response.headers.get('set-cookie');expect(cookie).toContain('__Host-ponto-terminal=;');
    for(const attribute of ['Path=/','Max-Age=0','Secure','HttpOnly','SameSite=Strict'])expect(cookie).toContain(attribute);
  });
  it('não aceita dispositivo não autenticado',async()=>{
    mocks.authorizeDevice.mockRejectedValue(new HttpError(401,'Dispositivo inválido.','INVALID_DEVICE'));
    const response=await handler(disconnect());expect(response.status).toBe(401);
    expect(mocks.authorizeUser).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('não revoga quando o usuário não é administrador do tenant',async()=>{
    mocks.authorizeUser.mockRejectedValue(new HttpError(403,'Sem permissão.','FORBIDDEN'));
    const response=await handler(disconnect());expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();expect(response.headers.get('set-cookie')).toBeNull();
  });
  it.each([{data:false,error:null},{data:null,error:{code:'XX000'}}])('não expira o cookie quando a transação não confirma a revogação',async result=>{
    mocks.rpc.mockResolvedValue(result);const response=await handler(disconnect());
    expect(response.ok).toBe(false);expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('não aceita outro identificador de dispositivo no corpo da solicitação',async()=>{
    const response=await handler(disconnect({action:'disconnect',deviceId:'30000000-0000-4000-8000-000000000099'}));
    expect(response.status).toBe(400);expect(mocks.authorizeDevice).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
