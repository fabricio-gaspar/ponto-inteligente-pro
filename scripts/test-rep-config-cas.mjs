import assert from 'node:assert/strict';

// The surrounding migration fixture already supplies synthetic organizations.
export async function testRepConfigCas(database, { orgA, orgB, userA }) {
  const signature = 'public.compare_and_set_company_rep_config(uuid,uuid,jsonb,boolean,jsonb)';
  const privileges = await database.query(`
    SELECT has_function_privilege('anon', $1, 'EXECUTE') AS anon,
      has_function_privilege('authenticated', $1, 'EXECUTE') AS authenticated,
      has_function_privilege('service_role', $1, 'EXECUTE') AS service,
      (SELECT prosecdef FROM pg_proc WHERE oid = $1::regprocedure) AS definer
  `, [signature]);
  assert.deepEqual(privileges.rows[0], { anon: false, authenticated: true, service: false, definer: false });

  await database.exec('BEGIN');
  try {
    const companies = await database.query('SELECT id, organization_id FROM public.companies WHERE organization_id IN ($1::uuid, $2::uuid)', [orgA, orgB]);
    const companyA = companies.rows.find((row) => row.organization_id === orgA)?.id;
    const companyB = companies.rows.find((row) => row.organization_id === orgB)?.id;
    assert.ok(companyA && companyB);
    await database.query('UPDATE public.companies SET rep_config = NULL WHERE id IN ($1::uuid, $2::uuid)', [companyA, companyB]);
    // Mirror the clean installer's table grants; RLS remains active.
    await database.exec('GRANT UPDATE ON public.companies TO authenticated; SET LOCAL ROLE authenticated');
    await database.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userA]);
    const invoke = (org, company, expected, sqlNull, next) => database.query(
      'SELECT rep_config FROM public.compare_and_set_company_rep_config($1::uuid,$2::uuid,$3::jsonb,$4::boolean,$5::jsonb)',
      [org, company, expected === null ? null : JSON.stringify(expected), sqlNull, JSON.stringify(next)],
    );
    const initial = { oculta: { valor: 'preservado' }, livenessMinConfidence: 37 };
    assert.deepEqual((await invoke(orgA, companyA, null, true, initial)).rows[0].rep_config, initial);
    assert.equal((await invoke(orgA, companyA, null, true, { perda: true })).rows.length, 0);
    assert.equal((await invoke(orgB, companyB, null, true, { invasao: true })).rows.length, 0);
    assert.equal((await invoke(orgB, companyA, initial, false, { invasao: true })).rows.length, 0);
    await database.query("UPDATE public.companies SET rep_config = 'null'::jsonb WHERE id = $1::uuid", [companyA]);
    assert.equal((await invoke(orgA, companyA, null, true, { erro: true })).rows.length, 0);
    assert.equal((await invoke(orgA, companyA, null, false, { salvo: true })).rows.length, 1);
    await database.query('UPDATE public.companies SET rep_config = NULL WHERE id = $1::uuid', [companyA]);
    assert.equal((await invoke(orgA, companyA, null, false, { erro: true })).rows.length, 0);
    console.log('company rep_config CAS grants, RLS and null semantics validated');
  } finally {
    await database.exec('RESET ROLE; ROLLBACK');
  }
}
