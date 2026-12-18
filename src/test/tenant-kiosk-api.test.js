import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';

const mocks=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../../supabase/functions/_shared/access.ts',()=>({authorizeDevice:vi.fn(),serviceClient:()=>({rpc:mocks.rpc})}));
vi.mock('../../supabase/functions/_shared/paid-access.ts',()=>({requirePaidFeature:vi.fn()}));
let handler;
beforeAll(async()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Deno',{serve:fn=>{handler=fn;},env:{get:()=>undefined}});await import('../../supabase/functions/kiosk-terminal/index.ts');});
beforeEach(()=>mocks.rpc.mockReset());
function request(body){return new Request('https://example.test/kiosk-terminal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
describe('vinculação por endereço de empresa',()=>{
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
});
