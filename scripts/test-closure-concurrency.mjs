// Compare disposable schema-only clones of the live database, using synthetic data.
import assert from 'node:assert/strict';
import postgres from 'postgres';
const url=process.env.PONTO_TEST_DATABASE_URL;
if(process.env.PONTO_TEST_DISPOSABLE!=='1'||!url||!['localhost','127.0.0.1'].includes(new URL(url).hostname)||!['/ponto_test','/ponto_after'].includes(new URL(url).pathname)) throw Error('Banco descartável não indicado');
const after=new URL(url).pathname==='/ponto_after';
const opts={max:1,onnotice:()=>{}};const a=postgres(url,opts),b=postgres(url,opts),c=postgres(url,opts);
const org='20000000-0000-4000-8000-000000000001',company='40000000-0000-4000-8000-000000000001',employee='30000000-0000-4000-8000-000000000001',actor='10000000-0000-4000-8000-000000000001',bio='60000000-0000-4000-8000-000000000001';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const results={};
const outcome=async p=>{try{return {ok:true,value:await p}}catch(e){return {ok:false,code:e.code,message:e.message}}};
async function run(){
 await c`insert into auth.users(id,email) values (${actor},'qa@example.test')`;
 await c`insert into public.organizations(id,nome,slug) values (${org},'QA','qa')`;
 await c`insert into public.organization_memberships(organization_id,user_id,role) values (${org},${actor},'owner')`;
 await c`insert into public.organization_subscriptions(organization_id,plan,status,employee_limit) values (${org},'trial','trialing',50)`;
 await c`insert into public.companies(id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo,organization_id) values (${company},'QA','CNPJ','00000000000001','QA','QA',${org})`;
 await c`insert into public.schedules(id,numero,descricao,tipo,empresa_id,config,organization_id) values ('50000000-0000-4000-8000-000000000001','1','Teste','SEMANAL',${company},'{}',${org})`;
 await c`insert into public.employees(id,nome,cpf,matricula,empresa_id,horario_id,organization_id,ativo,data_admissao) values (${employee},'Teste','00000000000','QA-1',${company},'50000000-0000-4000-8000-000000000001',${org},true,'2010-01-01')`;
 for(const db of [a,b,c])await db`set statement_timeout='4s'`;
 if(after){
  const [security]=await c`select has_function_privilege('authenticated','public.closure_evidence_revision(uuid)','execute') auth_read, has_function_privilege('service_role','timecard_private.close_period_inner(uuid,uuid,date,date,jsonb,text,jsonb,uuid)','execute') bypass`;
  assert.equal(security.auth_read,false);assert.equal(security.bypass,false);
  const [triggers]=await c`select count(*)::int n from pg_trigger where tgrelid='fiscal_private.journey_day_revisions'::regclass and tgname='closure_source_revision_journey_day_revisions' and not tgisinternal`;assert.equal(triggers.n,1);
  const ownership=await c`select p.oid::regprocedure::text signature,pg_get_userbyid(p.proowner) owner from pg_proc p where p.oid in ('public.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid)'::regprocedure,'public.reopen_period_secure(uuid,uuid,text,uuid)'::regprocedure,'public.block_punch_immutable_fields()'::regprocedure,'timecard_private.close_period_inner(uuid,uuid,date,date,jsonb,text,jsonb,uuid)'::regprocedure,'timecard_private.reopen_period_inner(uuid,uuid,text,uuid)'::regprocedure,'public.closure_evidence_revision(uuid)'::regprocedure)`;
  assert.equal(ownership.length,6);assert.ok(ownership.every(row=>row.owner==='postgres'));
  const [ownerAccess]=await c`select rolsuper,rolbypassrls,has_schema_privilege('postgres','timecard_private','USAGE') internal_usage,has_column_privilege('postgres','period_closure_private.source_revisions','revision','UPDATE') revision_update,has_table_privilege('postgres','period_closure_private.source_revisions','UPDATE') table_update from pg_roles where rolname='postgres'`;
  assert.equal(ownerAccess.rolsuper,false);assert.equal(ownerAccess.rolbypassrls,true);assert.equal(ownerAccess.internal_usage,true);assert.equal(ownerAccess.revision_update,true);assert.equal(ownerAccess.table_update,false);
  const [wrapperAccess]=await c`select has_function_privilege('service_role','public.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid)','EXECUTE') service_close,has_function_privilege('service_role','public.reopen_period_secure(uuid,uuid,text,uuid)','EXECUTE') service_reopen,has_function_privilege('authenticated','public.close_period_secure(uuid,uuid,date,date,jsonb,text,jsonb,uuid)','EXECUTE') auth_close,has_function_privilege('anon','public.reopen_period_secure(uuid,uuid,text,uuid)','EXECUTE') anon_reopen,has_function_privilege('service_role','timecard_private.reopen_period_inner(uuid,uuid,text,uuid)','EXECUTE') inner_reopen`;
  assert.deepEqual({...wrapperAccess},{service_close:true,service_reopen:true,auth_close:false,anon_reopen:false,inner_reopen:false});
  const [fiscalAccess]=await c`select has_function_privilege('postgres','fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean)','EXECUTE') owner_exec, has_function_privilege('service_role','fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean)','EXECUTE') service_exec, has_function_privilege('authenticated','fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean)','EXECUTE') auth_exec, has_function_privilege('anon','fiscal_private.set_closure_punch_lock(uuid,uuid,date,date,text,boolean)','EXECUTE') anon_exec`;
  assert.deepEqual({...fiscalAccess},{owner_exec:true,service_exec:false,auth_exec:false,anon_exec:false});

 }
 const revision=async()=>(await c`select coalesce((select revision from period_closure_private.source_revisions where organization_id=${org}),0)::text value`)[0].value;
 const punch=(db,date,key,session=null)=>db`select public.record_verified_punch(${org},${employee},${date}::timestamptz,'ENTRADA','web',NULL,NULL,NULL,${key},${session}) p`;
 const close=(db,year,rev)=>db`select public.close_period_secure(${org},${company},${`${year}-01-01`}::date,${`${year}-01-31`}::date,${db.json({version:3,journeyDays:[],sourceEvidenceRevision:rev,organization:{timezone:'America/Sao_Paulo'}})},'synthetic','{}'::jsonb,${actor}) c`;
 const reopen=(db,id)=>db`select public.reopen_period_secure(${org},${id},'Justificativa sintética para reabertura',${actor}) r`;
 await c`insert into public.biometric_sessions(id,organization_id,employee_id,provider,provider_session_id,status,expires_at) values (${bio},${org},${employee},'synthetic','session-synthetic','passed',now()+interval '1 hour')`;
 const bioPunch=await outcome(punch(a,'2020-01-10T12:00:00Z','synthetic-biom-key-001',bio));
 results.biometric_punch=bioPunch.ok?'ok':bioPunch.code;
 if(bioPunch.ok){
  const retry=await outcome(punch(a,'2020-01-10T12:00:00Z','synthetic-biom-key-001',bio));
  results.biometric_idempotency=retry.ok && retry.value[0].p.id===bioPunch.value[0].p.id?'ok':retry.code||'different';
  const [proof]=await c`select session_id from punch_proof_private.punch_proofs where punch_id=${bioPunch.value[0].p.id}`;
  const [session]=await c`select status from public.biometric_sessions where id=${bio}`;
  results.biometric_consumption=proof?.session_id===bio&&session?.status==='consumed'?'ok':'failed';
  const conflict=await outcome(punch(a,'2020-01-11T12:00:00Z','synthetic-biom-key-001',bio));results.idempotency_conflict=conflict.ok?'accepted':conflict.code;
  const immutable=await outcome(a`update public.punches set timestamp=timestamp+interval '1 minute' where id=${bioPunch.value[0].p.id}`);results.evidence_immutable=immutable.ok?'accepted':immutable.code;
 }
 const closeBio=await outcome(close(a,2020,await revision()));results.close_with_biometric=closeBio.ok?'ok':`${closeBio.code}: ${closeBio.message}`;
 if(closeBio.ok){const result=await outcome(reopen(a,closeBio.value[0].c.id));results.reopen_biometric=result.ok?'ok':`${result.code}: ${result.message}`;}
 if(after){
   const snapshotRevision=await revision();
   const serviceClosed=await a.begin(async tx=>{await tx`set local role service_role`;return close(tx,2028,snapshotRevision)});
   const serviceReopened=await a.begin(async tx=>{await tx`set local role service_role`;return reopen(tx,serviceClosed[0].c.id)});
   assert.equal(serviceReopened[0].r.status,'reopened');results.service_role_close_reopen='ok';
   const denied=await outcome(a.begin(async tx=>{await tx`set local role authenticated`;return close(tx,2029,snapshotRevision)}));assert.equal(denied.code,'42501');
   const bypass=await outcome(a.begin(async tx=>{await tx`set local role service_role`;return tx`select timecard_private.reopen_period_inner(${org},${serviceClosed[0].c.id},'Justificativa sintética para reabertura',${actor})`}));assert.equal(bypass.code,'42501');results.role_denials='ok';
 }
 const old=await revision(); await c`update public.organizations set nome='alterado' where id=${org}`;
 const stale=await outcome(close(a,2021,old));results.stale_revision=stale.ok?'accepted':stale.code;
 const beforeJourney=await revision();const journey=await outcome(a`select public.save_journey_day(${org},${company},${employee},'2022-01-05',0,'none',0,0,0,0,'sintético',${actor})`);
 results.journey_write=journey.ok?'ok':`${journey.code}: ${journey.message}`;
 results.journey_revision=(await revision())!==beforeJourney?'changed':'unchanged';
 const journeyStale=await outcome(close(a,2022,beforeJourney));results.journey_stale_close=journeyStale.ok?'accepted':journeyStale.code;
 // Hold each transaction open while its counterpart enters the real RPC.
 const state=async promise=>Promise.race([promise.then(x=>({done:true,...x})),new Promise(r=>setTimeout(()=>r({done:false}),250))]);
 const closeHeld=deferred(),releaseClose=deferred();
 const closeFirst=outcome(a.begin(async tx=>{const v=await close(tx,2024,await revision());closeHeld.resolve();await releaseClose.promise;return v}));
 await closeHeld.promise;
 const punchSecond=outcome(punch(b,'2024-01-10T12:00:00Z','synthetic-race-key-close-first'));
 const punchWait=await state(punchSecond);releaseClose.resolve();const cf=await closeFirst, ps=await punchSecond;
 results.close_then_punch={close:cf.ok?'ok':cf.code,waited:!punchWait.done,punch:ps.ok?'accepted':ps.code};
 const oldPunchFirst=await revision(), punchHeld=deferred(),releasePunch=deferred();
 const punchFirst=outcome(a.begin(async tx=>{const v=await punch(tx,'2025-01-10T12:00:00Z','synthetic-race-key-punch-first');punchHeld.resolve();await releasePunch.promise;return v}));
 await punchHeld.promise;const closeSecond=outcome(close(b,2025,oldPunchFirst));const closeWait=await state(closeSecond);releasePunch.resolve();const pf=await punchFirst,cs=await closeSecond;
 results.punch_then_close={punch:pf.ok?'ok':pf.code,waited:!closeWait.done,close:cs.ok?'accepted':cs.code};
 const prep=await outcome(close(a,2026,await revision()));
 if(prep.ok){
   const reopeningHeld=deferred(),releaseReopen=deferred();
   const reopening=outcome(a.begin(async tx=>{const v=await reopen(tx,prep.value[0].c.id);reopeningHeld.resolve();await releaseReopen.promise;return v}));
   const ready=await Promise.race([reopeningHeld.promise.then(()=>true),reopening.then(()=>false)]);
   if(ready){const during=outcome(punch(b,'2026-01-10T12:00:00Z','synthetic-race-key-reopen-first'));const wait=await state(during);releaseReopen.resolve();const ro=await reopening,p=await during;results.reopen_then_punch={reopen:ro.ok?'ok':ro.code,waited:!wait.done,punch:p.ok?'accepted':p.code};}
   else {const ro=await reopening;results.reopen_then_punch={reopen:ro.code};}
 }
 const prepReverse=await outcome(close(a,2027,await revision()));
 if(prepReverse.ok){
   const heldPunch=deferred(),release=deferred();
   const replay=outcome(a.begin(async tx=>{const p=await punch(tx,'2020-01-10T12:00:00Z','synthetic-biom-key-001',bio);heldPunch.resolve();await release.promise;return p}));
   await heldPunch.promise;const reopening=outcome(reopen(b,prepReverse.value[0].c.id));const wait=await state(reopening);release.resolve();const p=await replay,r=await reopening;
   results.punch_then_reopen={punch:p.ok?'ok':p.code,waited:!wait.done,reopen:r.ok?'ok':r.code};
 }
 // Reproduce the pre-existing revision-row/ordinary-row cycle in both clones.
 const hs=await c`insert into public.holidays(organization_id,empresa_id,data,descricao) values (${org},${company},'2023-01-01','A'),(${org},${company},'2023-01-02','B') returning id`;
 const held=deferred(),go=deferred();const [{pid}]=await b`select pg_backend_pid() pid`;
 const one=outcome(a.begin(async tx=>{await tx`set local deadlock_timeout='100ms'`;await tx`update public.holidays set descricao='A1' where id=${hs[0].id}`;held.resolve();await go.promise;await tx`update public.holidays set descricao='B1' where id=${hs[1].id}`}));
 await held.promise;const two=outcome(b.begin(async tx=>{await tx`set local deadlock_timeout='100ms'`;await tx`update public.holidays set descricao='B2' where id=${hs[1].id}`}));
 let locked=false;for(let i=0;i<100;i++){const [x]=await c`select wait_event_type from pg_stat_activity where pid=${pid}`;if(x?.wait_event_type==='Lock'){locked=true;break}await new Promise(r=>setTimeout(r,20))}assert.ok(locked);go.resolve();
 results.preexisting_writer_deadlock=(await Promise.all([one,two])).filter(x=>!x.ok).map(x=>x.code);
 console.log(JSON.stringify({variant:after?'after':'before',...results},null,2));
 assert.equal(results.biometric_punch,'ok');assert.equal(results.biometric_idempotency,'ok');assert.equal(results.biometric_consumption,'ok');assert.equal(results.idempotency_conflict,'23505');
 assert.ok(results.preexisting_writer_deadlock.includes('40P01'));
 if(after){assert.equal(results.evidence_immutable,'P0001');assert.equal(results.journey_write,'ok');assert.equal(results.close_with_biometric,'ok');assert.equal(results.reopen_biometric,'ok');assert.equal(results.stale_revision,'40001');assert.equal(results.journey_revision,'changed');assert.equal(results.journey_stale_close,'40001');assert.deepEqual(results.close_then_punch,{close:'ok',waited:true,punch:'55000'});assert.deepEqual(results.punch_then_close,{punch:'ok',waited:true,close:'40001'});assert.deepEqual(results.reopen_then_punch,{reopen:'ok',waited:true,punch:'accepted'});assert.deepEqual(results.punch_then_reopen,{punch:'ok',waited:true,reopen:'ok'});}

}
try{await run()}finally{await Promise.all([a.end(),b.end(),c.end()])}
