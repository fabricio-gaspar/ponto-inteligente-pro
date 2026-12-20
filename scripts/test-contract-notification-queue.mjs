import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// An isolated fixture, with synthetic users and no connection to a real service.
const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA master_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE public.organizations(id uuid PRIMARY KEY);
CREATE TABLE public.organization_memberships(organization_id uuid,user_id uuid,ativo boolean,role text);
CREATE TABLE master_private.contracts(id uuid PRIMARY KEY,organization_id uuid);
CREATE TABLE master_private.contract_versions(id uuid PRIMARY KEY,contract_id uuid,status text);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001','pessoa@example.invalid',now()),('00000000-0000-0000-0000-000000000002','outra@example.invalid',now());
INSERT INTO public.organizations VALUES ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
INSERT INTO public.organization_memberships VALUES ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',true,'admin'),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002',true,'owner');
INSERT INTO master_private.contracts VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
INSERT INTO master_private.contract_versions VALUES ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','offered'),('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','draft');
`);
await db.exec(await readFile('supabase/migrations/20270102010000_contract_notification_queue.sql','utf8'));
const org='10000000-0000-0000-0000-000000000001', ver='30000000-0000-0000-0000-000000000001', user='00000000-0000-0000-0000-000000000001';
const enqueue=async (event,organization=org,version=ver,recipient=user) => (await db.query('SELECT master_private.enqueue_contract_notification($1,$2,$3,$4) AS id',[event,organization,version,recipient])).rows[0].id;
const simulate=async (fail=false) => (await db.query('SELECT master_private.simulate_contract_notification($1) AS state',[fail])).rows[0].state;
const event='40000000-0000-0000-0000-000000000001';
const id=await enqueue(event);
assert.equal(await enqueue(event),id);
await assert.rejects(enqueue(event,org,ver,'00000000-0000-0000-0000-000000000002'),/Evento reutilizado/);
await assert.rejects(enqueue('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',ver,user),/não autorizado/);
await assert.rejects(enqueue('40000000-0000-0000-0000-000000000002',org,'30000000-0000-0000-0000-000000000002',user),/não autorizado/);
assert.equal(await simulate(true),'retry');
assert.equal(await simulate(),'empty');
for(let n=0;n<4;n++) {
  await db.exec("UPDATE master_private.contract_notification_queue SET next_attempt_at=now() WHERE state='retry'");
  assert.equal(await simulate(true), n===3?'failed':'retry');
}
assert.equal((await db.query('SELECT attempts FROM master_private.contract_notification_queue WHERE id=$1',[id])).rows[0].attempts,5);
await enqueue('40000000-0000-0000-0000-000000000003');
assert.equal(await simulate(),'simulated');
await enqueue('40000000-0000-0000-0000-000000000004');
await db.exec('UPDATE public.organization_memberships SET ativo=false');
assert.equal(await simulate(),'cancelled');
for(const role of ['anon','authenticated','service_role']) {
  const privileges=await db.query(`SELECT has_table_privilege($1,'master_private.contract_notification_queue','SELECT') AS read, has_function_privilege($1,'master_private.enqueue_contract_notification(uuid,uuid,uuid,uuid)','EXECUTE') AS enqueue, has_function_privilege($1,'master_private.simulate_contract_notification(boolean)','EXECUTE') AS worker`,[role]);
  assert.deepEqual(privileges.rows[0],{read:false,enqueue:false,worker:false});
}
await db.exec(await readFile('supabase/migrations/20270103010000_contract_notification_smtp.sql','utf8'));
await db.exec('UPDATE public.organization_memberships SET ativo=true');
const call = async (sql, args=[]) => (await db.query(sql,args)).rows[0].result;
const claim = () => call('SELECT public.contract_notification_claim() AS result');
const begin = (c) => call('SELECT public.contract_notification_begin($1,$2) AS result',[c.id,c.lease_id]);
const finish = (c,accepted) => call('SELECT public.contract_notification_finish($1,$2,$3) AS result',[c.id,c.lease_id,accepted]);
await enqueue('40000000-0000-0000-0000-000000000005');
let c=await claim();
assert.deepEqual(await claim(),{empty:true});
assert.deepEqual(await begin({...c,lease_id:'50000000-0000-0000-0000-000000000001'}),{status:'stale'});
assert.equal((await begin(c)).email,'pessoa@example.invalid');
assert.equal(await finish(c,true),true);
assert.equal(await finish(c,true),false);
assert.equal((await db.query('SELECT state FROM master_private.contract_notification_queue WHERE id=$1',[c.id])).rows[0].state,'smtp_accepted');
await enqueue('40000000-0000-0000-0000-000000000006');
c=await claim();
await begin(c);
await db.exec("UPDATE master_private.contract_notification_queue SET lease_until=now()-interval '1 second' WHERE state='sending'");
assert.deepEqual(await claim(),{empty:true});
assert.equal(await finish(c,true),false);
assert.equal((await db.query('SELECT state FROM master_private.contract_notification_queue WHERE id=$1',[c.id])).rows[0].state,'uncertain');
await enqueue('40000000-0000-0000-0000-000000000007');
c=await claim();
await db.exec("UPDATE master_private.contract_notification_queue SET lease_until=now()-interval '1 second' WHERE state='reserved'");
const replacement=await claim();
assert.equal(replacement.id,c.id);
assert.notEqual(replacement.lease_id,c.lease_id);
assert.equal((await begin(c)).status,'stale');
await db.exec('UPDATE public.organization_memberships SET ativo=false');
assert.equal((await begin(replacement)).status,'cancelled');
await db.exec('UPDATE public.organization_memberships SET ativo=true; UPDATE auth.users SET email_confirmed_at=NULL WHERE id=\'00000000-0000-0000-0000-000000000001\'');
await enqueue('40000000-0000-0000-0000-000000000008');
c=await claim();
assert.equal((await begin(c)).status,'cancelled');
await db.exec('UPDATE auth.users SET email_confirmed_at=now()');
await enqueue('40000000-0000-0000-0000-000000000009');
c=await claim();
await begin(c);
assert.equal(await finish(c,false),true);
assert.equal((await db.query('SELECT state FROM master_private.contract_notification_queue WHERE id=$1',[c.id])).rows[0].state,'uncertain');
assert.deepEqual(await claim(),{empty:true});
for(const role of ['anon','authenticated']) {
  assert.equal((await db.query("SELECT has_function_privilege($1,'public.contract_notification_begin(uuid,uuid)','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
}
assert.equal((await db.query("SELECT has_function_privilege('service_role','public.contract_notification_begin(uuid,uuid)','EXECUTE') AS allowed")).rows[0].allowed,true);
await db.close();
console.log('ok private contract notification queue');
