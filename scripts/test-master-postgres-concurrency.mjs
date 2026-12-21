import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdir, readFile } from 'node:fs/promises';

// Only run against a fresh disposable local PostgreSQL cluster and database.
const database=process.env.MASTER_TEST_DATABASE||'';
if(process.env.MASTER_TEST_CONFIRM!=='disposable' || !/^codex_master_test_[a-z0-9_]+$/.test(database) || !process.env.PGHOST?.startsWith('/')) {
  throw new Error('Informe banco local vazio codex_master_test_<nome>, PGHOST de socket e MASTER_TEST_CONFIRM=disposable.');
}
const require=createRequire(import.meta.url);
let Client;
try { ({Client}=require(process.env.MASTER_TEST_PG_DRIVER||'pg')); }
catch { throw new Error('Instale o driver pg em ambiente de teste ou informe MASTER_TEST_PG_DRIVER.'); }
const connect=async()=>{const c=new Client({database});await c.connect();return c;};
const db=await connect();
const query=async(text,values)=>(await db.query(text,values)).rows;
const already=await query("SELECT count(*)::int AS n FROM pg_catalog.pg_namespace WHERE nspname IN ('auth','master_private')");
if(already[0].n!==0)throw new Error('O banco indicado não está vazio; não será alterado.');
await db.query(`
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
CREATE TABLE auth.sessions (id uuid PRIMARY KEY, not_after timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL REFERENCES storage.buckets(id), name text NOT NULL, owner uuid);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(path text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(path, '/') $$;
`);
for(const file of (await readdir('supabase/migrations')).filter(x=>x.endsWith('.sql')).sort()) {
  await db.query('BEGIN');
  try { await db.query(await readFile(`supabase/migrations/${file}`,'utf8'));await db.query('COMMIT'); }
  catch(error){await db.query('ROLLBACK');throw new Error(`Migration ${file}: ${error.message}`);}
}
const owner='10000000-0000-4000-8000-000000000011';
await db.query(`GRANT USAGE ON SCHEMA public,auth TO authenticated;
INSERT INTO auth.users(id,email) VALUES('${owner}','owner@example.test');
INSERT INTO master_private.staff(user_id,display_name,role) VALUES('${owner}','Proprietária Teste','owner');`);
const orgs=['10000000-0000-4000-8000-000000000101','10000000-0000-4000-8000-000000000102','10000000-0000-4000-8000-000000000103','10000000-0000-4000-8000-000000000104'];
const companies=['20000000-0000-4000-8000-000000000101','20000000-0000-4000-8000-000000000102','20000000-0000-4000-8000-000000000103','20000000-0000-4000-8000-000000000104'];
const schedules=['30000000-0000-4000-8000-000000000101','30000000-0000-4000-8000-000000000102','30000000-0000-4000-8000-000000000103','30000000-0000-4000-8000-000000000104'];
for(let i=0;i<orgs.length;i++) {
  await db.query(`
    INSERT INTO public.organizations(id,nome,slug,status,timezone) VALUES('${orgs[i]}','Empresa Teste ${i}','empresa-teste-${i}','active','America/Sao_Paulo');
    INSERT INTO public.organization_subscriptions(organization_id,plan,status,employee_limit) VALUES('${orgs[i]}','trial','trialing',1);
    INSERT INTO public.companies(id,organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo) VALUES('${companies[i]}','${orgs[i]}','Empresa','CNPJ','1234567800010${i}','Responsável','Direção');
    INSERT INTO public.schedules(id,organization_id,numero,descricao,tipo,empresa_id,config) VALUES('${schedules[i]}','${orgs[i]}','1','Horário','SEMANAL','${companies[i]}','{}');
    SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${owner}',false);
    SELECT public.master_capacity('configure',jsonb_build_object('organization_id','${orgs[i]}','employee_limit',1,'enforced',true,'reason','Teste de concorrência','request_id','40000000-0000-4000-8000-00000000010${i}'));
    RESET ROLE;
  `);
}
async function concurrentInsert(i,number,isolation) {
  const employee=`50000000-0000-4000-8000-0000000001${i}${number}`;const c=await connect();
  try {
    await c.query(`BEGIN ISOLATION LEVEL ${isolation}`);await c.query("SET LOCAL statement_timeout='10s'");
    await c.query('INSERT INTO public.employees(id,organization_id,nome,cpf,matricula,empresa_id,horario_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[employee,orgs[i],'Pessoa Teste',`test-${i}-${number}`,`test-${i}-${number}`,companies[i],schedules[i]]);
    await c.query('SELECT pg_sleep(0.4)');await c.query('COMMIT');return {ok:true};
  } catch(error){await c.query('ROLLBACK');return {ok:false,code:error.code,message:error.message};}
  finally{await c.end();}
}
for(const [i,isolation] of ['READ COMMITTED','REPEATABLE READ','SERIALIZABLE'].entries()) {
  const results=await Promise.all([concurrentInsert(i,1,isolation),concurrentInsert(i,2,isolation)]);
  assert.equal(results.filter(r=>r.ok).length,1,`${isolation}: exatamente uma inserção deve ser aceita: ${JSON.stringify(results)}`);
  const failure=results.find(r=>!r.ok);assert.ok(failure.code==='23514'||failure.code==='40001',JSON.stringify(failure));
  assert.equal((await query('SELECT active_count FROM master_private.employee_capacity WHERE organization_id=$1',[orgs[i]]))[0].active_count,'1');
  assert.equal((await query('SELECT count(*)::int AS n FROM public.employees WHERE organization_id=$1 AND ativo',[orgs[i]]))[0].n,1);
}
async function concurrentCompany(i,number,isolation){
  const c=await connect();try{
    await c.query(`BEGIN ISOLATION LEVEL ${isolation}`);await c.query("SET LOCAL statement_timeout='10s'");
    await c.query("INSERT INTO public.companies(organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo) VALUES($1,'Empresa Teste','CNPJ',$2,'Responsável','Direção')",[orgs[i],`company-${i}-${number}`]);
    await c.query('SELECT pg_sleep(0.4)');await c.query('COMMIT');return {ok:true};
  }catch(error){await c.query('ROLLBACK');return {ok:false,code:error.code,message:error.message};}finally{await c.end();}
}
for(const [i,isolation] of ['READ COMMITTED','REPEATABLE READ','SERIALIZABLE'].entries()){
  await db.query("UPDATE master_private.resource_capacity SET configured=true,enforced=true,resource_limit=2 WHERE organization_id=$1 AND resource='companies'",[orgs[i]]);
  const results=await Promise.all([concurrentCompany(i,1,isolation),concurrentCompany(i,2,isolation)]);
  assert.equal(results.filter(r=>r.ok).length,1,`${isolation}: apenas uma empresa deve ocupar a última vaga: ${JSON.stringify(results)}`);
  assert.ok(['23514','40001'].includes(results.find(r=>!r.ok).code),JSON.stringify(results));
  assert.equal((await query("SELECT used FROM master_private.resource_capacity WHERE organization_id=$1 AND resource='companies'",[orgs[i]]))[0].used,'2');
}
await assert.rejects(db.query(`INSERT INTO public.employees(organization_id,nome,cpf,matricula,empresa_id,horario_id) VALUES
 ($1,'Pessoa 1','bulk-1','bulk-1',$2,$3),($1,'Pessoa 2','bulk-2','bulk-2',$2,$3)`,[orgs[3],companies[3],schedules[3]]),/Limite de funcionários/);
assert.equal((await query('SELECT active_count FROM master_private.employee_capacity WHERE organization_id=$1',[orgs[3]]))[0].active_count,'0');
assert.equal((await query('SELECT count(*)::int AS n FROM public.employees WHERE organization_id=$1',[orgs[3]]))[0].n,0);

// Two organizations race for the final allowed use of the same coupon.
const couponId='60000000-0000-4000-8000-000000000001';
const invoiceIds=['70000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000002'];
await db.query(`INSERT INTO master_private.coupons(id,code,name,kind,value,status,starts_on,max_uses,created_by)
 VALUES($1,'ULTIMO','Último cupom','percent',1000,'active','2020-01-01',1,$2)`,[couponId,owner]);
for(let i=0;i<2;i++)await db.query('INSERT INTO master_private.invoices(id,organization_id,description,amount_cents,due_on,request_id,created_by) VALUES($1,$2,$3,10000,$4,$5,$6)',
  [invoiceIds[i],orgs[i],'Fatura de teste','2027-01-10',`80000000-0000-4000-8000-00000000000${i+1}`,owner]);
async function redeem(i) {
  const c=await connect();try{
    await c.query('BEGIN');await c.query('SET LOCAL ROLE authenticated');await c.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[owner]);
    const payload={invoice_id:invoiceIds[i],code:'ULTIMO',reason:'Teste concorrente',expected_original_cents:10000,expected_discount_cents:1000,request_id:`90000000-0000-4000-8000-00000000000${i+1}`};
    await c.query("SELECT public.master_commercial('coupons.apply',$1::jsonb)",[JSON.stringify(payload)]);await c.query('SELECT pg_sleep(0.4)');await c.query('COMMIT');return {ok:true};
  }catch(error){await c.query('ROLLBACK');return {ok:false,code:error.code,message:error.message};}finally{await c.end();}
}
const couponResults=await Promise.all([redeem(0),redeem(1)]);
assert.equal(couponResults.filter(r=>r.ok).length,1,JSON.stringify(couponResults));
assert.match(couponResults.find(r=>!r.ok).message,/Limite de utilizações/);
assert.equal((await query('SELECT uses FROM master_private.coupons WHERE id=$1',[couponId]))[0].uses,1);
assert.equal((await query('SELECT count(*)::int AS n FROM master_private.coupon_redemptions WHERE coupon_id=$1',[couponId]))[0].n,1);

// Concurrent recurring runs must create at most one invoice for a cycle.
const plan='a0000000-0000-4000-8000-000000000001';const version='a0000000-0000-4000-8000-000000000002';
await db.query("INSERT INTO master_private.plans(id,code,name,status,created_by) VALUES($1,'concurrency_test','Plano teste','active',$2)",[plan,owner]);
await db.query('INSERT INTO master_private.plan_versions(id,plan_id,version,monthly_cents,created_by) VALUES($1,$2,1,10000,$3)',[version,plan,owner]);
await db.query("UPDATE public.organization_subscriptions SET status='active' WHERE organization_id=$1",[orgs[3]]);
await db.query("INSERT INTO master_private.subscription_terms(organization_id,plan_version_id,monthly_cents,starts_on,created_by) VALUES($1,$2,10000,'2020-01-01',$3)",[orgs[3],version,owner]);
await db.query("INSERT INTO master_private.billing_schedules(organization_id,enabled,next_due,billing_day,updated_by) VALUES($1,true,(now() AT TIME ZONE 'America/Sao_Paulo')::date,extract(day FROM (now() AT TIME ZONE 'America/Sao_Paulo'))::int,$2)",[orgs[3],owner]);
async function runJob(){const c=await connect();try{await c.query('BEGIN');const result=(await c.query('SELECT public.master_run_billing_automation() AS r')).rows[0].r;await c.query('SELECT pg_sleep(0.4)');await c.query('COMMIT');return result;}finally{await c.end();}}
const jobResults=await Promise.all([runJob(),runJob()]);
assert.equal(jobResults.reduce((n,r)=>n+(r.processed||0),0),1,JSON.stringify(jobResults));
assert.equal((await query('SELECT count(*)::int AS n FROM master_private.billing_cycles WHERE organization_id=$1',[orgs[3]]))[0].n,1);

// Two workers consume different notifications for the same external payment.
const gatewayInvoice='b0000000-0000-4000-8000-000000000001';const charge='b0000000-0000-4000-8000-000000000002';
const externalRef=`wf-ponto-invoice:${gatewayInvoice}`;
await db.query("INSERT INTO master_private.invoices(id,organization_id,description,amount_cents,due_on,request_id,created_by) VALUES($1,$2,'Fatura do provedor',2000,'2027-01-10',$3,$4)",[gatewayInvoice,orgs[0],'b0000000-0000-4000-8000-000000000003',owner]);
await db.query("INSERT INTO master_private.gateway_charges(id,invoice_id,organization_id,environment,external_reference,external_customer_id,external_payment_id,billing_type,amount_cents,due_on,state,request_id,created_by) VALUES($1,$2,$3,'production',$4,'cus_test1','pay_test1','PIX',2000,'2027-01-10','issued',$5,$6)",[charge,gatewayInvoice,orgs[0],externalRef,'b0000000-0000-4000-8000-000000000004',owner]);
for(const id of ['evt_concurrent_1','evt_concurrent_2'])await db.query("SELECT public.master_gateway_service('ingest',$1::jsonb)",[JSON.stringify({event_id:id,event_type:'PAYMENT_RECEIVED',payment_id:'pay_test1',external_reference:externalRef,environment:'production'})]);
async function runGatewayWorker(){
  const c=await connect();try{
    await c.query('BEGIN');const claim=(await c.query("SELECT public.master_gateway_service('claim',$1::jsonb) AS r",[JSON.stringify({environment:'production'})])).rows[0].r;
    assert.equal(claim.empty,false);
    const payload={event_id:claim.event_id,lease_id:claim.lease_id,payment_id:'pay_test1',customer_id:'cus_test1',external_reference:externalRef,amount_cents:2000,due_on:'2027-01-10',provider_status:'RECEIVED',paid_on:'2027-01-10',method:'pix'};
    const result=(await c.query("SELECT public.master_gateway_service('apply',$1::jsonb) AS r",[JSON.stringify(payload)])).rows[0].r;
    await c.query('SELECT pg_sleep(0.4)');await c.query('COMMIT');return result;
  }catch(error){await c.query('ROLLBACK');throw error;}finally{await c.end();}
}
const gatewayResults=await Promise.all([runGatewayWorker(),runGatewayWorker()]);
assert.ok(gatewayResults.every(r=>r.status==='processed'),JSON.stringify(gatewayResults));
assert.equal((await query('SELECT count(*)::int AS n FROM master_private.payments WHERE invoice_id=$1',[gatewayInvoice]))[0].n,1);
assert.equal((await query('SELECT status FROM master_private.invoices WHERE id=$1',[gatewayInvoice]))[0].status,'paid');

// A stale snapshot must not edit a plan version assigned by a concurrent transaction.
const historicalPlan='c0000000-0000-4000-8000-000000000001';const historicalVersion='c0000000-0000-4000-8000-000000000002';
await db.query("INSERT INTO master_private.plans(id,code,name,status,created_by) VALUES($1,'historico_teste','Plano histórico','active',$2)",[historicalPlan,owner]);
await db.query('INSERT INTO master_private.plan_versions(id,plan_id,version,monthly_cents,created_by) VALUES($1,$2,1,5000,$3)',[historicalVersion,historicalPlan,owner]);
const historicalLimits=[{resource:'employees',limit:5},{resource:'companies',limit:1},{resource:'members',limit:2},{resource:'kiosks',limit:1},{resource:'sites',limit:null}];
const stale=await connect();
try{
  await stale.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await stale.query('SET LOCAL ROLE authenticated');
  await stale.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[owner]);
  const snapshot=(await stale.query("SELECT public.master_resources('plan.get',$1::jsonb) AS result",[JSON.stringify({version_id:historicalVersion})])).rows[0].result;
  assert.equal(snapshot.locked,false);
  await db.query('SET ROLE authenticated');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.query("SELECT public.master_saas('plans.assign_terms',$1::jsonb)",[JSON.stringify({organization_id:orgs[3],version_id:historicalVersion,monthly_cents:5000,starts_on:'2020-01-01'})]);
  await assert.rejects(stale.query("SELECT public.master_resources('plan.save',$1::jsonb)",[JSON.stringify({version_id:historicalVersion,limits:historicalLimits})]),error=>error.code==='40001');
  await stale.query('ROLLBACK');
  await db.query("SELECT public.master_saas('plans.assign_terms',$1::jsonb)",[JSON.stringify({organization_id:orgs[3],version_id:version,monthly_cents:10000,starts_on:'2020-01-01'})]);
  const locked=(await db.query("SELECT public.master_resources('plan.get',$1::jsonb) AS result",[JSON.stringify({version_id:historicalVersion})])).rows[0].result;
  assert.equal(locked.locked,true);
  await assert.rejects(db.query("SELECT public.master_resources('plan.save',$1::jsonb)",[JSON.stringify({version_id:historicalVersion,limits:historicalLimits})]),/já está contratada/);
  await db.query('RESET ROLE');
}finally{await stale.end();}
await (await import('./test-single-plan.mjs')).testSinglePlan(db);
async function raceTariff(cents) {
  const connection=await connect();
  try {
    await connection.query('BEGIN');
    await connection.query('SET LOCAL ROLE authenticated');
    await connection.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[owner]);
    await connection.query("SELECT public.master_single_plan('save',$1,NULL)",[cents]);
    await connection.query('COMMIT');
    return 'saved';
  } catch(error) {
    await connection.query('ROLLBACK');
    return error.code;
  } finally { await connection.end(); }
}
const tariffRace=await Promise.all([raceTariff(699),raceTariff(899)]);
assert.equal(tariffRace.filter(value=>value==='saved').length,1,JSON.stringify(tariffRace));
assert.equal(tariffRace.filter(value=>value==='40001').length,1,JSON.stringify(tariffRace));
assert.equal((await query('SELECT count(*)::int AS n FROM master_private.global_user_rates'))[0].n,1);
await db.end();
console.log('PostgreSQL: limites, lote, cupom, faturamento, conciliação e histórico de planos sob concorrência validados.');
