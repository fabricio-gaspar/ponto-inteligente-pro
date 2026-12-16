import { describe, expect, it } from 'vitest';
import { hasDeviceCredentials, readDeviceCredentials } from '../../supabase/functions/_shared/device-credentials';
const id='10000000-0000-4000-8000-000000000001';
const secret='a'.repeat(64);
const req=(headers:Record<string,string>)=>new Request('https://example.test',{headers});
describe('credencial do quiosque',()=>{
  it('aceita cookie protegido ou cabeçalhos legados válidos',()=>{
    expect(readDeviceCredentials(req({cookie:`__Host-ponto-terminal=${id}.${secret}`}))).toEqual({publicId:id,secret});
    expect(readDeviceCredentials(req({'x-device-id':id,'x-device-secret':secret}))).toEqual({publicId:id,secret});
  });
  it('rejeita cookie malformado e não mistura credenciais de origens diferentes',()=>{
    expect(hasDeviceCredentials(req({cookie:'__Host-ponto-terminal=invalido'}))).toBe(true);
    expect(readDeviceCredentials(req({cookie:'__Host-ponto-terminal=invalido'}))).toBeNull();
    expect(readDeviceCredentials(req({cookie:`__Host-ponto-terminal=${id}.${secret}`,'x-device-id':id}))).toBeNull();
    expect(hasDeviceCredentials(req({}))).toBe(false);
  });
});
