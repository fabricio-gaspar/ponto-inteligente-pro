import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
const org = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const owner = '20000000-0000-0000-0000-000000000001';
const manager = '20000000-0000-0000-0000-000000000002';
const outsider = '20000000-0000-0000-0000-000000000003';
const request = '30000000-0000-0000-0000-000000000001';

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.organizations (id uuid PRIMARY KEY, status text NOT NULL);
    CREATE TABLE public.organization_memberships (organization_id uuid REFERENCES public.organizations, user_id uuid REFERENCES auth.users, role text, ativo boolean);
    INSERT INTO auth.users VALUES ('${owner}'), ('${manager}'), ('${outsider}');
    INSERT INTO public.organizations VALUES ('${org}', 'ATIVA'), ('${other}', 'active');
    INSERT INTO public.organization_memberships VALUES ('${org}', '${owner}', 'owner', true), ('${org}', '${manager}', 'manager', true), ('${other}', '${outsider}', 'admin', true);
  `);
  await db.exec(await readFile('supabase/migrations/20270102000000_prepaid_license_proposals.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20270105000000_prepaid_cycle_estimates.sql', 'utf8'));
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${owner}'`);
  const call = async (action, organization, key = null, quantity = null, id = null) =>
    (await db.query('SELECT public.license_proposals($1,$2,$3,$4,$5) AS proposal', [action, organization, key, quantity, id])).rows[0].proposal;

  for (const quantity of [0, -1, 1000001, null]) await assert.rejects(call('create', org, request, quantity), /inválidos/);
  const proposal = await call('create', org, request, 3);
  assert.equal(proposal.unit_price_cents, 699);
  assert.equal(proposal.monthly_total_cents, 2097);
  assert.equal(proposal.status, 'proposed');
  const estimate = async (organization, id, start, kind, extra = null, effective = null, contractStart = '2027-04-01') =>
    (await db.query('SELECT public.prepaid_cycle_estimate($1,$2,$3,$4,$5,$6,$7) AS result',[organization,id,start,kind,extra,effective,contractStart])).rows[0].result;
  const monthly = await estimate(org,proposal.id,'2028-02-29','monthly',null,null,'2028-02-29');
  assert.equal(monthly.estimate_only,true);
  assert.equal(monthly.amount_cents,2097);
  assert.equal(monthly.cycle_days,29);
  assert.equal(monthly.cycle_end_exclusive,'2028-03-29');
  assert.equal(monthly.renewal_scenario.renewal_on,'2029-02-28');
  assert.equal(monthly.renewal_scenario.notice_on,'2029-01-29');
  assert.equal(monthly.renewal_scenario.notice_channel,'email');
  for (const [anchor,start,end] of [
    ['2027-01-29','2027-01-29','2027-02-28'],['2027-01-29','2027-02-28','2027-03-29'],
    ['2027-01-30','2027-01-30','2027-02-28'],['2027-01-30','2027-02-28','2027-03-30'],
    ['2027-01-31','2027-01-31','2027-02-28'],['2027-01-31','2027-02-28','2027-03-31'],
    ['2028-01-29','2028-01-29','2028-02-29'],['2028-01-29','2028-02-29','2028-03-29'],
    ['2028-01-30','2028-01-30','2028-02-29'],['2028-01-30','2028-02-29','2028-03-30'],
    ['2028-01-31','2028-01-31','2028-02-29'],['2028-01-31','2028-02-29','2028-03-31'],
    ['2027-08-31','2027-09-30','2027-10-31'],['2027-12-31','2027-12-31','2028-01-31'],
    ['2027-02-28','2027-02-28','2027-03-28'],
    ['2024-02-29','2025-02-28','2025-03-29'],['2024-02-29','2028-02-29','2028-03-29'],
  ]) {
    const cycle = await estimate(org,proposal.id,start,'monthly',null,null,anchor);
    assert.equal(cycle.cycle_start,start);
    assert.equal(cycle.cycle_end_exclusive,end,`${anchor}: ${start}`);
    assert.equal(cycle.amount_cents,2097);
  }
  const quote = (extra,effective) => estimate(org,proposal.id,'2027-01-31','additional',extra,effective,'2027-01-31');
  assert.equal((await quote(1,'2027-02-14')).amount_cents,350);
  assert.equal((await quote(2,'2027-02-14')).amount_cents,699);
  assert.equal((await quote(1,'2027-02-27')).amount_cents,25);
  assert.equal((await quote(1,'2027-01-31')).amount_cents,699);
  assert.equal((await quote(1000000,'2027-01-31')).amount_cents,699000000);
  assert.equal((await quote(1,'2027-02-27')).remaining_days,1);
  await assert.rejects(quote(1,'2027-02-28'),/inválidos/);
  await assert.rejects(quote(1,'2027-01-30'),/inválidos/);
  await assert.rejects(estimate(org,proposal.id,'2027-03-28','monthly',null,null,'2027-01-31'),/incompatível/);
  await assert.rejects(estimate(org,proposal.id,'2027-02-27','monthly',null,null,'2027-01-31'),/incompatível/);
  await assert.rejects(estimate(org,proposal.id,'2026-12-31','monthly',null,null,'2027-01-31'),/inválido/);
  await assert.rejects(estimate(org,proposal.id,'2027-04-01','monthly',null,null,null),/inválida/);
  for (const [start,kind,extra,effective] of [
    ['2027-04-01','monthly',1,null],
    ['2027-04-01','additional',0,'2027-04-16'],['2027-04-01','additional',1000001,'2027-04-16'],
    ['2027-04-01','additional',1,'2027-05-01'],['2027-04-01','additional',1,'2027-03-31'],
    ['infinity','monthly',null,null],['2027-04-01','unknown',null,null],
  ]) await assert.rejects(estimate(org,proposal.id,start,kind,extra,effective),/inválid/);
  await assert.rejects(estimate(org,proposal.id,'2027-04-01','monthly',null,null,'infinity'),/inválida/);
  assert.equal((await call('create', org, request, 3)).id, proposal.id);
  await assert.rejects(call('create', org, request, 4), /outra quantidade/);
  assert.equal((await call('list', org)).length, 1);
  await assert.rejects(db.exec('SELECT * FROM license_private.proposals'), /permission denied/);
  await assert.rejects(call('create', other, request, 3), /acesso negado/);
  await db.exec(`SET request.jwt.claim.sub = '${manager}'`);
  await assert.rejects(call('list', org), /acesso negado/);
  await assert.rejects(estimate(org,proposal.id,'2027-04-01','monthly'),/acesso negado/);
  await assert.rejects(call('accept', org, null, null, proposal.id), /acesso negado/);
  await db.exec(`SET request.jwt.claim.sub = '${outsider}'`);
  await assert.rejects(call('accept', other, null, null, proposal.id), /não encontrada/);
  await assert.rejects(estimate(other,proposal.id,'2027-04-01','monthly'),/indisponível/);
  await db.exec(`SET request.jwt.claim.sub = '${owner}'`);
  const accepted = await call('accept', org, null, null, proposal.id);
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.accepted_by, owner);
  assert.equal((await call('accept', org, null, null, proposal.id)).accepted_at, accepted.accepted_at);
  await assert.rejects(call('cancel', org, null, null, proposal.id), /Transição/);
  const cancelled = await call('create', org, '30000000-0000-0000-0000-000000000002', 1);
  assert.equal(cancelled.monthly_total_cents, 699);
  assert.equal((await call('cancel', org, null, null, cancelled.id)).status, 'cancelled');
  await assert.rejects(estimate(org,cancelled.id,'2027-04-01','monthly'),/indisponível/);
  await assert.rejects(call('accept', org, null, null, cancelled.id), /Transição/);
  await db.exec('RESET ROLE');
  await db.exec(`UPDATE public.organizations SET status='SUSPENSA' WHERE id='${org}'; SET ROLE authenticated`);
  await assert.rejects(call('list', org), /acesso negado/);
  await assert.rejects(estimate(org,proposal.id,'2027-04-01','monthly'),/acesso negado/);
  await db.exec('RESET ROLE; SET ROLE anon');
  await assert.rejects(call('list', org), /permission denied/);
  await assert.rejects(estimate(org,proposal.id,'2027-04-01','monthly'),/permission denied/);
  console.log('prepaid license proposals: price, tenant authorization, retries and transitions validated');
} finally {
  await db.close();
}
