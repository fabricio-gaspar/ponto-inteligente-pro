// Runner for a systemd timer or another external scheduler. Secrets stay in the environment.
const raw=process.env.MASTER_FUNCTIONS_BASE_URL||'';
const token=process.env.MASTER_WORKER_TOKEN||'';
const publicKey=process.env.MASTER_PUBLIC_API_KEY||'';
let base;
try{base=new URL(raw);}catch{throw new Error('MASTER_FUNCTIONS_BASE_URL inválida.');}
const localTest=process.env.MASTER_ALLOW_LOCAL_HTTP==='true'&&['127.0.0.1','localhost','::1'].includes(base.hostname);
if((base.protocol!=='https:'&&!(localTest&&base.protocol==='http:'))||base.username||base.password||base.search||base.hash)throw new Error('A URL do serviço deve usar HTTPS e não conter credenciais ou parâmetros.');
if(token.length<32||token.length>255||/\s/.test(token))throw new Error('Token do trabalhador ausente ou inválido.');
const targets=['master-jobs',...(process.env.MASTER_RUN_ASAAS==='true'?['asaas-worker']:[])];
let failed=false;
for(const target of targets){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),30000);
  try{
    const url=new URL(`${base.pathname.replace(/\/$/,'')}/${target}`,base.origin);
    const response=await fetch(url,{method:'POST',headers:{'x-master-worker-token':token,...(publicKey?{apikey:publicKey,authorization:`Bearer ${publicKey}`}:{})},redirect:'error',signal:controller.signal});
    if(!response.ok){failed=true;console.error(`${target}: HTTP ${response.status}`);}else console.log(`${target}: concluído`);
  }catch{failed=true;console.error(`${target}: indisponível`);}finally{clearTimeout(timer);}
}
if(failed)process.exitCode=1;
