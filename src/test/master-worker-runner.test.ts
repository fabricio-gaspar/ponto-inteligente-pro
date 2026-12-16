/// <reference types="node" />
import { createServer, type Server } from 'node:http';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';

let server:Server|undefined;
afterEach(async()=>{if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));server=undefined;});
function execute(env:Record<string,string>):Promise<{code:number|null;output:string}>{
  return new Promise((resolve,reject)=>{const child=spawn(process.execPath,['scripts/run-master-workers.mjs'],{cwd:process.cwd(),env:{PATH:process.env.PATH||'',...env}});let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);child.on('error',reject);child.on('close',code=>resolve({code,output}));});
}
describe('agendador externo',()=>{
  it('chama os serviços locais de teste sem registrar o token',async()=>{
    const seen:{url:string;token:string|undefined}[]=[];
    server=createServer((req,res)=>{seen.push({url:req.url||'',token:req.headers['x-master-worker-token'] as string|undefined});res.writeHead(200);res.end('{}');});
    await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));
    const address=server.address();if(!address||typeof address==='string')throw new Error('Servidor de teste indisponível.');
    const token='synthetic-token-'.repeat(3);
    const result=await execute({MASTER_FUNCTIONS_BASE_URL:`http://127.0.0.1:${address.port}/functions/v1`,MASTER_WORKER_TOKEN:token,MASTER_ALLOW_LOCAL_HTTP:'true',MASTER_RUN_ASAAS:'true'});
    expect(result.code).toBe(0);expect(seen.map(x=>x.url)).toEqual(['/functions/v1/master-jobs','/functions/v1/asaas-worker']);expect(seen.every(x=>x.token===token)).toBe(true);expect(result.output).not.toContain(token);
  });
  it('recusa HTTP externo ou token ausente sem fazer chamadas',async()=>{
    const result=await execute({MASTER_FUNCTIONS_BASE_URL:'http://example.test/functions/v1',MASTER_WORKER_TOKEN:'x'.repeat(32)});
    expect(result.code).not.toBe(0);expect(result.output).toContain('HTTPS');
  });
});
