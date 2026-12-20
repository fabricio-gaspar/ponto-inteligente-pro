import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// An isolated fixture, with synthetic users and no connection to a real service.
const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA master_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
CREATE TABLE public.organizations(id uuid PRIMARY KEY);
CREATE TABLE public.organization_memberships(organization_id uuid,user_id uuid,ativo boolean,role text);
CREATE TABLE master_private.contracts(id uuid PRIMARY KEY,organization_id uuid);
CREATE TABLE master_private.contract_versions(id uuid PRIMARY KEY,contract_id uuid,status text);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001','pessoa@example.invalid'),('00000000-0000-0000-0000-000000000002','outra@example.invalid');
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
await db.close();
console.log('ok private contract notification queue');
