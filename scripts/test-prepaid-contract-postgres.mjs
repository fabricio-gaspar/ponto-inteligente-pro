// Runs only against a new disposable PostgreSQL database; no provider is contacted.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

if (!process.env.PREPAID_TEST_DATABASE_URL || process.env.PREPAID_TEST_CONFIRM !== 'disposable') {
  throw new Error('Informe PREPAID_TEST_DATABASE_URL e PREPAID_TEST_CONFIRM=disposable para um banco vazio.');
}
const sql = postgres(process.env.PREPAID_TEST_DATABASE_URL, { max: 6, onnotice: () => {} });
const ids = {
  master: '10000000-0000-0000-0000-000000000001',
  client: '10000000-0000-0000-0000-000000000002',
  outsider: '10000000-0000-0000-0000-000000000003',
  finance: '10000000-0000-0000-0000-000000000004',
  sales: '10000000-0000-0000-0000-000000000005',
};
const request = n => `30000000-0000-0000-0000-${String(n).padStart(12,'0')}`;

async function as(role, user, work) {
  return sql.begin(async tx => {
    if (role === 'authenticated') await tx`SET LOCAL ROLE authenticated`;
    else if (role === 'service_role') await tx`SET LOCAL ROLE service_role`;
    else if (role === 'anon') await tx`SET LOCAL ROLE anon`;
    if (user) await tx`SELECT set_config('request.jwt.claim.sub',${user},true)`;
    return work(tx);
  });
}
const master = (action,payload={}) => as('authenticated',ids.master,async tx => (await tx`SELECT public.master_saas(${action},${tx.json(payload)}) AS v`)[0].v);
const contractLink = (user, action, proposal, version=null) => as('authenticated',user,async tx => (await tx`SELECT public.prepaid_contract_link(${action},${proposal},${version}) AS v`)[0].v);
const client = (user,org,action,payload={}) => as('authenticated',user,async tx => (await tx`SELECT public.client_subscription(${action},${org},${tx.json(payload)}) AS v`)[0].v);
const gateway = (action,payload={}) => as('authenticated',ids.master,async tx => (await tx`SELECT public.master_gateway(${action},${tx.json(payload)}) AS v`)[0].v);
const service = (action,payload={}) => as('service_role',null,async tx => (await tx`SELECT public.master_gateway_service(${action},${tx.json(payload)}) AS v`)[0].v);

try {
  const existing = await sql`SELECT count(*)::int AS n FROM pg_namespace WHERE nspname IN ('auth','master_private','license_private')`;
  if (existing[0].n) throw new Error('O banco não está vazio.');
  await sql.unsafe(`
    DO $$ BEGIN
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
    END $$;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL REFERENCES storage.buckets(id), name text NOT NULL, owner uuid);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(path text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(path, '/') $$;
  `);
  for (const file of (await readdir('supabase/migrations')).filter(name => name.endsWith('.sql')).sort()) {
    await sql.unsafe(await readFile(`supabase/migrations/${file}`,'utf8'));
  }
  await sql`GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role`;
  for (const [name,id] of Object.entries(ids)) await sql`INSERT INTO auth.users(id,email) VALUES (${id},${`${name}@example.test`})`;
  await sql`INSERT INTO master_private.staff(user_id,display_name,role) VALUES (${ids.master},'Master','owner'),(${ids.finance},'Financeiro','finance'),(${ids.sales},'Comercial','sales')`;
  const org = (await master('customers.create',{name:'Empresa teste',slug:'empresa-prepaga-teste'})).id;
  const otherOrg = (await master('customers.create',{name:'Outra empresa',slug:'outra-prepaga-teste'})).id;
  await sql`INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES (${org},${ids.client},'owner'),(${otherOrg},${ids.outsider},'owner')`;
  const proposal = (await as('authenticated',ids.client,async tx => (await tx`SELECT public.license_proposals('create',${org},${request(1)},3,NULL) AS v`)[0].v)).id;
  await as('authenticated',ids.client,tx => tx`SELECT public.license_proposals('accept',${org},NULL,NULL,${proposal})`);
  const initialCapacity = (await sql`SELECT status,employee_limit FROM public.organization_subscriptions WHERE organization_id=${org}`)[0];
  const initialInvoiceCount = (await sql`SELECT count(*)::int AS n FROM master_private.invoices`)[0].n;
  const estimate = (user,organization,kind,extra,effective,start='2027-01-31',anchor='2027-01-31') => as('authenticated',user,async tx =>
    (await tx`SELECT public.prepaid_cycle_estimate(${organization},${proposal},${start}::date,${kind},${extra}::int,${effective}::date,${anchor}::date) AS v`)[0].v);
  const parallel = await Promise.all(Array.from({length:12},() => estimate(ids.client,org,'additional',2,'2027-02-14')));
  assert.ok(parallel.every(x => x.estimate_only && x.amount_cents === 699 && x.remaining_days === 14));
  const concurrentAnchors = await Promise.all([29,30,31].flatMap(day => Array.from({length:4},async () => ({
    expected: `2027-03-${day}`,
    result: await estimate(ids.client,org,'monthly',null,null,'2027-02-28',`2027-01-${day}`),
  }))));
  assert.ok(concurrentAnchors.every(x => x.result.cycle_end_exclusive === x.expected));
  assert.equal((await estimate(ids.client,org,'monthly',null,null)).amount_cents,2097);
  for (const [anchor,start,end] of [
    ['2027-01-29','2027-01-29','2027-02-28'],['2027-01-29','2027-02-28','2027-03-29'],
    ['2027-01-30','2027-01-30','2027-02-28'],['2027-01-30','2027-02-28','2027-03-30'],
    ['2027-01-31','2027-01-31','2027-02-28'],['2027-01-31','2027-02-28','2027-03-31'],
    ['2028-01-29','2028-01-29','2028-02-29'],['2028-01-29','2028-02-29','2028-03-29'],
    ['2028-01-30','2028-01-30','2028-02-29'],['2028-01-30','2028-02-29','2028-03-30'],
    ['2028-01-31','2028-01-31','2028-02-29'],['2028-01-31','2028-02-29','2028-03-31'],
    ['2027-08-31','2027-09-30','2027-10-31'],['2024-02-29','2025-02-28','2025-03-29'],
  ]) assert.equal((await estimate(ids.client,org,'monthly',null,null,start,anchor)).cycle_end_exclusive,end);
  await assert.rejects(estimate(ids.client,org,'monthly',null,null,'2027-03-28','2027-01-31'),/incompatível/);
  await assert.rejects(estimate(ids.client,org,'additional',1,'2027-02-28'),/inválidos/);
  assert.equal((await estimate(ids.client,org,'additional',1,'2027-01-31')).remaining_days,28);
  assert.equal((await estimate(ids.client,org,'additional',1,'2027-02-27')).remaining_days,1);
  await assert.rejects(estimate(ids.outsider,otherOrg,'monthly',null,null),/indisponível/);
  await assert.rejects(estimate(ids.outsider,org,'monthly',null,null),/acesso negado/);
  assert.equal((await sql`SELECT count(*)::int AS n FROM master_private.invoices`)[0].n,initialInvoiceCount);
  assert.deepEqual((await sql`SELECT status,employee_limit FROM public.organization_subscriptions WHERE organization_id=${org}`)[0],initialCapacity);
  const before = await contractLink(ids.master,'get',proposal);
  assert.equal(before.linked,false);
  assert.match(before.commercial_block,/Quantidade: 3/);
  assert.match(before.commercial_block,/Total mensal: 2097 centavos/);
  await assert.rejects(contractLink(ids.client,'get',proposal),/não autorizado/);
  await assert.rejects(contractLink(ids.sales,'get',proposal),/Permissão insuficiente/);
  await assert.rejects(as('anon',null,tx => tx`SELECT public.prepaid_contract_link('get',${proposal},NULL)`),/permission denied/);
  await assert.rejects(as('authenticated',ids.client,tx => tx`SELECT * FROM license_private.contract_links`),/permission denied/);

  const badText = await master('contracts.create',{organization_id:org,title:'Texto sem proposta',content:'Contrato de exemplo sem a identificação comercial.'});
  await assert.rejects(contractLink(ids.master,'link',proposal,badText.version_id),/indisponível/);
  const foreign = await master('contracts.create',{organization_id:otherOrg,title:'Outra empresa',content:before.commercial_block});
  await assert.rejects(contractLink(ids.master,'link',proposal,foreign.version_id),/indisponível/);
  const offered = await master('contracts.create',{organization_id:org,title:'Versão já oferecida',content:before.commercial_block});
  await master('contracts.offer',{version_id:offered.version_id});
  await assert.rejects(contractLink(ids.master,'link',proposal,offered.version_id),/indisponível/);
  const versions = await Promise.all([1,2].map(n => master('contracts.create',{organization_id:org,title:`Proposta ${n}`,content:`Condições comerciais\n${before.commercial_block}`})));
  await assert.rejects(contractLink(ids.finance,'link',proposal,versions[0].version_id),/Permissão insuficiente/);
  const race = await Promise.allSettled(versions.map(v => contractLink(ids.master,'link',proposal,v.version_id)));
  assert.equal(race.filter(r => r.status === 'fulfilled').length,1);
  assert.equal(race.filter(r => r.status === 'rejected' && r.reason.code === '23505').length,1);
  const chosen = race.find(r => r.status === 'fulfilled').value.version_id;
  assert.equal((await contractLink(ids.master,'link',proposal,chosen)).version_id,chosen);
  assert.equal((await contractLink(ids.master,'get',proposal)).acceptance,null);
  await assert.rejects(client(ids.client,org,'accept_contract',{version_id:chosen,request_id:request(2),confirmed:true}),/não está disponível/);
  await master('contracts.offer',{version_id:chosen});
  await assert.rejects(client(ids.outsider,otherOrg,'accept_contract',{version_id:chosen,request_id:request(3),confirmed:true}),/não encontrado/);
  await assert.rejects(client(ids.client,org,'accept_contract',{version_id:chosen,request_id:request(4),confirmed:false}),/confirme/);
  const acceptance = await client(ids.client,org,'accept_contract',{version_id:chosen,request_id:request(5),confirmed:true});
  assert.equal((await contractLink(ids.master,'get',proposal)).acceptance.id,acceptance.id);
  assert.equal((await client(ids.client,org,'accept_contract',{version_id:chosen,request_id:request(5),confirmed:true})).replayed,true);

  // Offering and linking contend for the actual version row. If offering wins,
  // the association must fail; if linking wins it must precede the offer.
  const proposal2 = (await as('authenticated',ids.client,async tx => (await tx`SELECT public.license_proposals('create',${org},${request(20)},1,NULL) AS v`)[0].v)).id;
  await as('authenticated',ids.client,tx => tx`SELECT public.license_proposals('accept',${org},NULL,NULL,${proposal2})`);
  const block2 = (await contractLink(ids.master,'get',proposal2)).commercial_block;
  const version2 = (await master('contracts.create',{organization_id:org,title:'Disputa de oferta',content:block2})).version_id;
  const offerRace = await Promise.allSettled([contractLink(ids.master,'link',proposal2,version2),master('contracts.offer',{version_id:version2})]);
  assert.equal(offerRace[1].status,'fulfilled');
  const raceEvidence = await contractLink(ids.master,'get',proposal2);
  if (offerRace[0].status === 'fulfilled') {
    assert.equal(raceEvidence.linked,true);
    assert.equal(raceEvidence.version_status,'offered');
  } else {
    assert.match(offerRace[0].reason.message,/indisponível/);
    assert.equal(raceEvidence.linked,false);
  }

  const pair = [];
  for (const n of [21,22]) {
    const id = (await as('authenticated',ids.client,async tx => (await tx`SELECT public.license_proposals('create',${org},${request(n)},1,NULL) AS v`)[0].v)).id;
    await as('authenticated',ids.client,tx => tx`SELECT public.license_proposals('accept',${org},NULL,NULL,${id})`);
    pair.push({id,block:(await contractLink(ids.master,'get',id)).commercial_block});
  }
  const sharedVersion = (await master('contracts.create',{organization_id:org,title:'Disputa de versão',content:pair.map(p => p.block).join('\n')})).version_id;
  const versionRace = await Promise.allSettled(pair.map(p => contractLink(ids.master,'link',p.id,sharedVersion)));
  assert.equal(versionRace.filter(r => r.status === 'fulfilled').length,1);
  assert.equal(versionRace.filter(r => r.status === 'rejected' && r.reason.code === '23505').length,1);
  assert.equal((await sql`SELECT count(*)::int AS n FROM license_private.contract_links WHERE version_id=${sharedVersion}`)[0].n,1);

  const inv = await master('billing.create_invoice',{organization_id:org,description:'Fatura de teste',amount_cents:2097,due_on:'2027-01-10',request_id:request(6)});
  await as('authenticated',ids.master,tx => tx`SELECT public.prepaid_invoice_link('link',${proposal},${inv.id})`);
  await gateway('link_customer',{organization_id:org,environment:'sandbox',external_customer_id:'cus_prepaidtest',reason:'Cliente sintético'});
  await sql`UPDATE master_private.gateway_settings SET allow_sandbox_posting=true`;
  const charge = await gateway('reserve',{invoice_id:inv.id,environment:'sandbox',billing_type:'PIX',request_id:request(7)});
  const provider = {payment_id:'pay_prepaidtest',customer_id:'cus_prepaidtest',external_reference:charge.external_reference,amount_cents:2097,due_on:'2027-01-10'};
  assert.equal((await service('finish_charge',{charge_id:charge.id,state:'issued',provider_status:'PENDING',...provider})).state,'issued');
  assert.deepEqual((await contractLink(ids.master,'get',proposal)).invoice.asaas_postings,[]);
  await service('ingest',{event_id:'evt_prepaid_wrong',event_type:'PAYMENT_RECEIVED',payment_id:provider.payment_id,external_reference:provider.external_reference,environment:'sandbox'});
  const wrongClaim = await service('claim',{environment:'sandbox'});
  assert.equal((await service('apply',{event_id:wrongClaim.event_id,lease_id:wrongClaim.lease_id,...provider,amount_cents:699,provider_status:'RECEIVED',paid_on:'2027-01-10',method:'pix'})).status,'review');
  assert.deepEqual((await contractLink(ids.master,'get',proposal)).invoice.asaas_postings,[]);
  const event = {event_id:'evt_prepaid_test',event_type:'PAYMENT_RECEIVED',payment_id:provider.payment_id,external_reference:provider.external_reference,environment:'sandbox'};
  assert.equal((await service('ingest',event)).duplicate,false);
  assert.equal((await service('ingest',event)).duplicate,true);
  const claim = await service('claim',{environment:'sandbox'});
  assert.equal((await service('apply',{event_id:claim.event_id,lease_id:claim.lease_id,...provider,provider_status:'RECEIVED',paid_on:'2027-01-10',method:'pix'})).status,'processed');
  const evidence = await contractLink(ids.master,'get',proposal);
  assert.equal(evidence.acceptance.id,acceptance.id);
  assert.equal(evidence.invoice.invoice_status,'paid');
  assert.equal(evidence.invoice.asaas_postings[0].environment,'sandbox');
  assert.equal(evidence.invoice.asaas_postings[0].amount_cents,2097);
  assert.equal((await sql`SELECT count(*)::int AS n FROM master_private.gateway_postings WHERE gateway_charge_id=${charge.id}`)[0].n,1);
  assert.deepEqual((await sql`SELECT status,employee_limit FROM public.organization_subscriptions WHERE organization_id=${org}`)[0],initialCapacity);
  console.log('PostgreSQL: vínculo concorrente, autorização real, aceite e conciliação Asaas simulada validados sem ativação.');
} finally { await sql.end(); }
