// Run only against a new disposable database; this fixture creates roles and schemas.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';

if (!process.env.PREPAID_TEST_DATABASE_URL) throw new Error('Informe PREPAID_TEST_DATABASE_URL para um banco descartável vazio.');
const sql = postgres(process.env.PREPAID_TEST_DATABASE_URL, { max: 4 });
const actor = '10000000-0000-0000-0000-000000000001';
const org = '20000000-0000-0000-0000-000000000001';
const proposal = '30000000-0000-0000-0000-000000000001';
const invoice = '40000000-0000-0000-0000-000000000001';
try {
  // Reuse the synthetic fixture; it creates objects rather than deleting anything.
  const fixture = await readFile('scripts/test-prepaid-invoice-link.mjs', 'utf8');
  const body = fixture.match(/await db\.exec\(`([\s\S]*?)`\);/)[1];
  const vars = { actor, org, other: '20000000-0000-0000-0000-000000000002', proposal, invoice };
  await sql.unsafe(body.replace(/\$\{(\w+)\}/g, (_, key) => vars[key]));
  await sql.unsafe(await readFile('supabase/migrations/20270103000000_prepaid_invoice_link.sql','utf8'));
  await sql`INSERT INTO license_private.proposals VALUES ('30000000-0000-0000-0000-000000000004',${org},'accepted',2097)`;
  const link = (p) => sql.begin(async tx => {
    await tx`SELECT set_config('test.actor', ${actor}, true)`;
    return tx`SELECT public.prepaid_invoice_link('link',${p},${invoice})`;
  });
  const results = await Promise.allSettled([link(proposal),link('30000000-0000-0000-0000-000000000004')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length,1);
  assert.equal(results.filter(r => r.status === 'rejected' && r.reason.code === '23505').length,1);
  assert.equal(Number((await sql`SELECT count(*) AS n FROM license_private.invoice_links WHERE invoice_id=${invoice}`)[0].n),1);
  await assert.rejects(sql`UPDATE master_private.invoices SET amount_cents=100 WHERE id=${invoice}`,/não podem ser alterados/);
  console.log('PostgreSQL: concorrência de duas propostas pela mesma fatura e proteção de valor validadas.');
} finally { await sql.end(); }
