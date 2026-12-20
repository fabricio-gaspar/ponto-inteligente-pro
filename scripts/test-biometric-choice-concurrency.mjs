// Only synthetic data in a disposable local PostgreSQL database.
import assert from 'node:assert/strict';
import postgres from 'postgres';

const url = process.env.PONTO_TEST_DATABASE_URL;
if (process.env.PONTO_TEST_DISPOSABLE !== '1' || !url ||
    !['localhost', '127.0.0.1'].includes(new URL(url).hostname) ||
    new URL(url).pathname !== '/ponto_test') throw new Error('Banco descartável não indicado');
const opts = { max: 1, onnotice: () => {} };
const a = postgres(url, opts), b = postgres(url, opts), setup = postgres(url, opts);
const org = '20000000-0000-4000-8000-000000000001';
const company = '40000000-0000-4000-8000-000000000001';
const employee = '30000000-0000-4000-8000-000000000001';
const actor = '10000000-0000-4000-8000-000000000001';
const portal = '50000000-0000-4000-8000-000000000001';
const proof1 = '60000000-0000-4000-8000-000000000001';
const proof2 = '60000000-0000-4000-8000-000000000002';
const proof3 = '60000000-0000-4000-8000-000000000003';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const outcome = async promise => { try { return { ok: true, value: await promise }; } catch (error) { return { ok: false, code: error.code, message: error.message }; } };
const pending = async promise => Promise.race([promise.then(() => false), new Promise(resolve => setTimeout(() => resolve(true), 200))]);
const choice = (db, revoke) => db`select public.record_employee_biometric_choice(${portal},${org},${employee},${company},${revoke},'2.0',${'a'.repeat(64)},null)`;
const punch = (db, proof, key) => db`select public.record_verified_punch(${org},${employee},'2026-11-23T10:00:00Z','ENTRADA','web',null,null,null,${key},${proof})`;
async function run() {
  await setup`insert into auth.users(id,email) values (${actor},'consent-race@example.invalid')`;
  await setup`insert into public.organizations(id,nome,slug) values (${org},'QA','qa')`;
  await setup`insert into public.organization_memberships(organization_id,user_id,role) values (${org},${actor},'owner')`;
  await setup`insert into public.organization_subscriptions(organization_id,plan,status,employee_limit) values (${org},'trial','trialing',50)`;
  await setup`insert into public.companies(id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo,organization_id) values (${company},'QA','CNPJ','00000000000001','QA','QA',${org})`;
  await setup`insert into public.schedules(id,numero,descricao,tipo,empresa_id,config,organization_id) values ('70000000-0000-4000-8000-000000000001','1','Teste','SEMANAL',${company},'{}',${org})`;
  await setup`insert into public.employees(id,nome,cpf,matricula,empresa_id,horario_id,organization_id,ativo,portal_nivel) values (${employee},'Teste','00000000000','QA-1',${company},'70000000-0000-4000-8000-000000000001',${org},true,'leitura')`;
  await setup`update public.employees set biometric_requested=true where id=${employee}`;
  await setup`insert into public.employee_portal_sessions(id,organization_id,employee_id,token_hash,expires_at) values (${portal},${org},${employee},'synthetic-race',clock_timestamp()+interval '1 hour')`;
  for (const db of [a, b, setup]) await db`set statement_timeout='5s'`;
  await choice(setup, false);
  await setup`insert into public.biometric_sessions(id,organization_id,employee_id,provider,provider_session_id,purpose,status,expires_at) values (${proof1},${org},${employee},'synthetic','proof-one','punch','passed',clock_timestamp()+interval '1 hour')`;

  const held1 = deferred(), release1 = deferred();
  const revokeFirst = outcome(a.begin(async tx => { await choice(tx, true); held1.resolve(); await release1.promise; }));
  await held1.promise;
  const punchAfter = outcome(punch(b, proof1, 'synthetic-race-revoke-first'));
  const punchWaited = await pending(punchAfter);
  release1.resolve();
  assert.equal(punchWaited, true, 'A marcação deveria aguardar a revogação');
  assert.equal((await revokeFirst).ok, true);
  assert.equal((await punchAfter).code, 'PB403');

  await choice(setup, false);
  await setup`insert into public.biometric_sessions(id,organization_id,employee_id,provider,provider_session_id,purpose,status,expires_at) values (${proof2},${org},${employee},'synthetic','proof-two','punch','passed',clock_timestamp()+interval '1 hour')`;
  const held2 = deferred(), release2 = deferred();
  const punchFirst = outcome(a.begin(async tx => { await punch(tx, proof2, 'synthetic-race-punch-first'); held2.resolve(); await release2.promise; }));
  await held2.promise;
  const revokeAfter = outcome(choice(b, true));
  const revokeWaited = await pending(revokeAfter);
  release2.resolve();
  assert.equal(revokeWaited, true, 'A revogação deveria aguardar o consumo da prova');
  assert.equal((await punchFirst).ok, true);
  assert.equal((await revokeAfter).ok, true);
  const [after] = await setup`select facial_enabled,(select status from public.biometric_sessions where id=${proof2}) as status from public.employees where id=${employee}`;
  assert.equal(after.facial_enabled, false);
  assert.equal(after.status, 'consumed');

  await choice(setup, false);
  const held3 = deferred(), release3 = deferred();
  const revokeBeforeCreate = outcome(a.begin(async tx => { await choice(tx, true); held3.resolve(); await release3.promise; }));
  await held3.promise;
  const createAfter = outcome(b`insert into public.biometric_sessions(id,organization_id,employee_id,provider,provider_session_id,purpose,status,expires_at) values (${proof3},${org},${employee},'synthetic','proof-three','punch','created',clock_timestamp()+interval '1 hour')`);
  const createWaited = await pending(createAfter);
  release3.resolve();
  assert.equal(createWaited, true, 'A nova sessão deveria aguardar a revogação');
  assert.equal((await revokeBeforeCreate).ok, true);
  assert.equal((await createAfter).code, '42501');
  console.log('Concorrência entre revogação, prova e marcação validada em PostgreSQL.');
}
try { await run(); } finally { await Promise.all([a.end(), b.end(), setup.end()]); }
