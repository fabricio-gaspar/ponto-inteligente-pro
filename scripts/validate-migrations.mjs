import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { testRepConfigCas } from './test-rep-config-cas.mjs';

await import('./test-employee-history-migration.mjs');

const database = new PGlite({ extensions: { pgcrypto } });

await database.exec(`
  CREATE ROLE authenticated;
  CREATE ROLE anon;
  CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
  );
  CREATE TABLE auth.sessions (id uuid PRIMARY KEY, not_after timestamptz);
  CREATE FUNCTION auth.uid()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (
    id text PRIMARY KEY,
    name text NOT NULL,
    public boolean NOT NULL DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  CREATE TABLE storage.objects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id text NOT NULL REFERENCES storage.buckets(id),
    name text NOT NULL,
    owner uuid
  );
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION storage.foldername(path text)
  RETURNS text[]
  LANGUAGE sql
  IMMUTABLE
  AS $$ SELECT string_to_array(path, '/') $$;
`);

const migrationsDirectory = resolve('supabase/migrations');
const files = (await readdir(migrationsDirectory))
  .filter((file) => file.endsWith('.sql'))
  .sort();

for (const file of files) {
  if (file === '20270112000000_numeric_kiosk_pairing.sql') {
    // The legacy PGlite fixture installs pgcrypto in public; production and the
    // clean installer place it in extensions. Keep the migration qualified.
    await database.exec(`
      CREATE SCHEMA IF NOT EXISTS extensions;
      CREATE FUNCTION extensions.crypt(text,text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$ SELECT public.crypt($1,$2) $$;
      CREATE FUNCTION extensions.gen_salt(text,integer) RETURNS text LANGUAGE sql VOLATILE STRICT AS $$ SELECT public.gen_salt($1,$2) $$;
      CREATE FUNCTION extensions.gen_random_bytes(integer) RETURNS bytea LANGUAGE sql VOLATILE STRICT AS $$ SELECT public.gen_random_bytes($1) $$;
    `);
  }
  const sql = await readFile(resolve(migrationsDirectory, file), 'utf8');
  try {
    await database.exec(sql);
    console.log(`ok ${file}`);
  } catch (cause) {
    console.error(`failed ${file}`);
    throw cause;
  }
}

// Live baseline functions/policies not represented by legacy archive files.
await database.exec(`
CREATE FUNCTION public.initialize_organization(text,text,text,text) RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Not exercised by this test fixture'; END $$;
CREATE FUNCTION public.shares_organization_with(p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid()=p_user_id OR public.is_platform_administrator() OR EXISTS(SELECT 1 FROM public.organization_memberships mine JOIN public.organization_memberships theirs ON theirs.organization_id=mine.organization_id WHERE mine.user_id=auth.uid() AND mine.ativo AND theirs.user_id=p_user_id AND theirs.ativo) $$;
DROP POLICY "Anyone can view roles" ON public.user_roles;
DROP POLICY "Admins can manage roles" ON public.user_roles;
CREATE POLICY user_roles_select_self ON public.user_roles FOR SELECT TO authenticated USING(user_id=auth.uid() OR public.is_platform_administrator());
`);
// Reproduce the existing live baseline: older manual policy repairs preceded
// the first Drizzle migration. This fixture is not a new application migration.
await database.exec(`DO $$ DECLARE policy_record record; BEGIN
 FOR policy_record IN SELECT tablename,policyname FROM pg_policies
 WHERE schemaname='public' AND roles && array['public','anon']::name[]
 AND concat(qual,' ',with_check) ~ '(can_manage_organization|is_organization_member|is_platform_administrator|shares_organization_with|get_user_role|has_role)\\('
 LOOP EXECUTE format('ALTER POLICY %I ON public.%I TO authenticated',policy_record.policyname,policy_record.tablename); END LOOP;
END $$;`);
// Reproduce live policy names before replaying migrations that amend them.
await database.exec(`DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='employees' AND policyname='employees_select') THEN
  DROP POLICY IF EXISTS employees_tenant_select ON public.employees;
  CREATE POLICY employees_select ON public.employees FOR SELECT TO authenticated USING(public.is_organization_member(organization_id));
 END IF;
END $$;`);
// The live pre-Drizzle table retained legacy uppercase punch sources. Recreate
// that baseline before the migration that adds the current lowercase sources.
await database.exec(`DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.punches'::regclass AND conname='punches_source_check') THEN
  ALTER TABLE public.punches ADD CONSTRAINT punches_source_check
  CHECK (source = ANY (ARRAY['KIOSK','WEB','MOBILE','OFFLINE_SYNC','API']));
 END IF;
END $$;`);
const drizzleDirectory = resolve('drizzle/migrations');
for (const file of (await readdir(drizzleDirectory)).filter(file => file.endsWith('.sql')).sort()) {
  // The atomic-punch migration is already represented by the newer Supabase
  // implementation replayed above. Replaying the older Drizzle copy would
  // overwrite it and add a column that already exists in this combined fixture.
  if (file === '0003_atomic_verified_punch_and_operation_window.sql') {
    console.log(`covered by newer Supabase migration: ${file}`);
    continue;
  }
  await database.exec(await readFile(resolve(drizzleDirectory, file), 'utf8'));
  console.log(`ok drizzle ${file}`);
}

// Drizzle 0006 predates the administrative authorization migration. Replay
// its actual employee guard, not a test copy, after the older Drizzle functions.
const biometricMigration = await readFile(resolve('supabase/migrations/20270101000000_biometric_administrative_authorization.sql'), 'utf8');
const biometricGuardMatches = [...biometricMigration.matchAll(/CREATE OR REPLACE FUNCTION public\.guard_employee_biometric_enable\(\) RETURNS trigger[\s\S]*?END \$\$;/g)];
assert.equal(biometricGuardMatches.length, 1, 'Expected exactly one biometric employee guard in the migration');
await database.exec(biometricGuardMatches[0][0]);

// Drizzle 0006 predates the merged fiscal policy; restore the newer guard.
await database.exec(await readFile(resolve('supabase/migrations/20261217103000_reconcile_period_reopening.sql'), 'utf8'));

const result = await database.sql`
  SELECT count(*)::int AS count
  FROM information_schema.tables
  WHERE table_schema = 'public'
`;
console.log(`${result.rows[0].count} public tables validated`);

await database.exec(`CREATE TEMP TABLE credit_policy_test (LIKE public.attendance_occurrences INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
for (const [policy, minutes, accepted] of [['none', 0, true], ['full', 0, true], ['partial', 90, true], ['none', 10, false], ['partial', 0, false], ['partial', 1441, false], ['other', 0, false]]) {
  let inserted = true;
  try {
    await database.sql`INSERT INTO credit_policy_test (organization_id, employee_id, occurrence_type, starts_on, ends_on, minutes_credit, reason, status, evidence)
      VALUES ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'justification', '2026-12-01', '2026-12-01', ${minutes}, 'Teste', 'pending', ${JSON.stringify({creditPolicy: policy})}::jsonb)`;
  } catch { inserted = false; }
  assert.equal(inserted, accepted, `Política de abono inválida: ${policy}/${minutes}`);
}
console.log('attendance credit choices validated');

const userA = '10000000-0000-4000-8000-000000000001';
const userB = '10000000-0000-4000-8000-000000000002';
const orgA = '20000000-0000-4000-8000-000000000001';
const orgB = '20000000-0000-4000-8000-000000000002';

await database.exec(`
  INSERT INTO auth.users (id, email) VALUES
    ('${userA}', 'tenant-a@example.test'),
    ('${userB}', 'tenant-b@example.test');
  INSERT INTO public.organizations (id, nome, slug) VALUES
    ('${orgA}', 'Tenant A', 'tenant-a'),
    ('${orgB}', 'Tenant B', 'tenant-b');
  INSERT INTO public.organization_memberships
    (organization_id, user_id, role)
  VALUES
    ('${orgA}', '${userA}', 'owner'),
    ('${orgB}', '${userB}', 'owner');
  INSERT INTO public.companies (
    nome, tipo_documento, cnpj, responsavel_nome, responsavel_cargo,
    organization_id
  ) VALUES
    ('Empresa A', 'CNPJ', '00000000000001', 'Responsável A', 'Direção', '${orgA}'),
    ('Empresa B', 'CNPJ', '00000000000002', 'Responsável B', 'Direção', '${orgB}');

  GRANT USAGE ON SCHEMA public, auth TO authenticated;
  GRANT SELECT ON public.organizations, public.organization_memberships
    TO authenticated;
  GRANT SELECT, INSERT ON public.companies TO authenticated;
  SET ROLE authenticated;
  SELECT set_config('request.jwt.claim.sub', '${userA}', false);
`);

const isolatedCompanies = await database.sql`
  SELECT nome
  FROM public.companies
  WHERE organization_id IN (${orgA}::uuid, ${orgB}::uuid)
  ORDER BY nome
`;
assert.deepEqual(
  isolatedCompanies.rows.map(({ nome }) => nome),
  ['Empresa A'],
  'RLS permitiu leitura cruzada entre organizações',
);

let crossTenantInsertBlocked = false;
try {
  await database.sql`
    INSERT INTO public.companies (
      nome, tipo_documento, cnpj, responsavel_nome, responsavel_cargo,
      organization_id
    ) VALUES (
      'Empresa invasora', 'CNPJ', '00000000000003',
      'Responsável', 'Direção', ${orgB}::uuid
    )
  `;
} catch {
  crossTenantInsertBlocked = true;
}
assert.equal(
  crossTenantInsertBlocked,
  true,
  'RLS permitiu escrita em outra organização',
);

await database.exec('RESET ROLE');
await testRepConfigCas(database, { orgA, orgB, userA });
const protectedTables = await database.sql`
  SELECT relname, relrowsecurity
  FROM pg_class
  WHERE relnamespace = 'public'::regnamespace
    AND relname IN (
      'punches', 'audit_logs', 'document_receipts',
      'biometric_sessions', 'period_closures'
    )
`;
assert.equal(
  protectedTables.rows.length,
  5,
  'Uma tabela de evidência crítica não foi criada',
);
assert.equal(
  protectedTables.rows.every(({ relrowsecurity }) => relrowsecurity),
  true,
  'RLS não está ativo em todas as tabelas de evidência crítica',
);

const destructiveEvidencePolicies = await database.sql`
  SELECT tablename, policyname
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN (
      'punches', 'audit_logs', 'document_receipts',
      'biometric_sessions', 'period_closures'
    )
    AND cmd = 'DELETE'
`;
assert.equal(
  destructiveEvidencePolicies.rows.length,
  0,
  'Foi encontrada política de exclusão em evidência imutável',
);
console.log('tenant RLS read/write isolation validated');
console.log('critical evidence RLS and immutability validated');
const grants = await database.sql`SELECT
  has_table_privilege('authenticated', 'public.assinaturas', 'INSERT') AS sign,
  has_table_privilege('authenticated', 'public.biometric_consents', 'INSERT') AS consent,
  has_table_privilege('authenticated', 'public.organization_subscriptions', 'UPDATE') AS plan`;
assert.deepEqual(grants.rows[0], { sign: false, consent: false, plan: false });
const roleLeak = await database.sql`SELECT public.get_user_role(${userB}::uuid) AS role`;
assert.equal(roleLeak.rows[0].role, null, 'Other-organization role leaked');
const storage = await database.sql`SELECT count(*)::int AS count FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND cmd='SELECT'`;
assert.equal(storage.rows[0].count, 0, 'Reusable signed URLs remain available');
await database.exec(`CREATE TEMP TABLE approval_test (LIKE public.attendance_occurrences INCLUDING DEFAULTS);
CREATE TRIGGER approval_test BEFORE INSERT OR UPDATE ON approval_test FOR EACH ROW EXECUTE FUNCTION public.prevent_self_occurrence_approval();`);
const employeeId = '30000000-0000-4000-8000-000000000001';
await assert.rejects(database.exec(`INSERT INTO approval_test (organization_id,employee_id,occurrence_type,starts_on,ends_on,reason,status,requested_by) VALUES ('${orgA}','${employeeId}','justification','2026-12-01','2026-12-01','Request','approved','${userA}')`), /Outro gestor/);
await database.exec(`INSERT INTO approval_test (organization_id,employee_id,occurrence_type,starts_on,ends_on,reason,status,requested_by) VALUES ('${orgA}','${employeeId}','justification','2026-12-01','2026-12-01','Request','approved','${userB}')`);
const approved = await database.sql`SELECT decided_by FROM approval_test`;
assert.equal(approved.rows[0].decided_by, userA);
const operatorId = '10000000-0000-4000-8000-000000000003';
await database.exec(`INSERT INTO auth.users(id,email) VALUES('${operatorId}','operator@example.test'); INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES('${orgA}','${operatorId}','operator'); SELECT set_config('request.jwt.claim.sub','${operatorId}',false);`);
const hiddenRole = await database.sql`SELECT public.get_user_role(${userA}::uuid) AS role`;
assert.equal(hiddenRole.rows[0].role, null, 'Operator can look up manager role');
const selfRole = await database.sql`SELECT public.get_user_role(${operatorId}::uuid) AS role`;
assert.equal(selfRole.rows[0].role, 'operador', 'Own role must remain visible');
await database.exec(`SELECT set_config('request.jwt.claim.sub','${userA}',false)`);
const managementRole = await database.sql`SELECT public.get_user_role(${operatorId}::uuid) AS role`;
assert.equal(managementRole.rows[0].role, 'operador', 'Management must see role in own organization');
console.log('personal signatures, paid-plan writes, private role lookup, file access and independent approval validated');
await database.exec(`INSERT INTO public.organization_subscriptions(organization_id,plan,status,employee_limit)
 VALUES('${orgA}','trial','trialing',50),('${orgB}','trial','trialing',50) ON CONFLICT(organization_id) DO NOTHING;`);
await database.exec(await readFile(resolve('scripts/test-punch-rules.sql'), 'utf8'));
console.log('atomic biometric consumption, idempotency and operation windows validated');
// Changes are atomic and every closed state survives repeated reactivations.
await database.exec(`BEGIN;
 UPDATE public.employees SET ativo=false, data_demissao='2026-01-10', motivo_demissao='Primeiro desligamento' WHERE matricula='QA-1';
 UPDATE public.employees SET ativo=true, data_demissao=NULL, motivo_demissao=NULL WHERE matricula='QA-1';
 UPDATE public.employees SET ativo=false, data_demissao='2026-05-20', motivo_demissao='Segundo desligamento' WHERE matricula='QA-1';
 UPDATE public.employees SET ativo=true, data_demissao=NULL, motivo_demissao=NULL WHERE matricula='QA-1';`);
const historyStates = await database.sql`SELECT data_demissao::text, motivo_demissao FROM public.employee_employment_history WHERE employee_id=(SELECT id FROM public.employees WHERE matricula='QA-1') AND data_demissao IS NOT NULL`;
assert.deepEqual(historyStates.rows.map(row => row.motivo_demissao).sort(), ['Primeiro desligamento','Segundo desligamento']);
await database.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${userB}',false);`);
const foreignHistory = await database.query('SELECT id FROM public.employee_employment_history WHERE organization_id=$1::uuid',[orgA]);
assert.equal(foreignHistory.rows.length,0,'Another tenant can read employment history');
const historyGrants = await database.sql`SELECT has_table_privilege('authenticated','public.employee_employment_history','INSERT') AS insert, has_table_privilege('authenticated','public.employee_employment_history','UPDATE') AS update, has_table_privilege('authenticated','public.employee_employment_history','DELETE') AS delete`;
assert.deepEqual(historyGrants.rows[0], { insert: false, update: false, delete: false });
await database.exec(`SELECT set_config('request.jwt.claim.sub','${operatorId}',false);`);
assert.equal((await database.sql`SELECT id FROM public.employee_employment_history`).rows.length,0,'Operator can read employment history');
await database.exec(`SELECT set_config('request.jwt.claim.sub','${userA}',false);`);
assert.ok((await database.sql`SELECT id FROM public.employee_employment_history WHERE organization_id=${orgA}::uuid`).rows.length >= 4);
await database.exec('RESET ROLE; ROLLBACK');
assert.equal((await database.sql`SELECT id FROM public.employee_employment_history WHERE motivo_demissao IN ('Primeiro desligamento','Segundo desligamento')`).rows.length,0,'History must roll back with employee changes');
console.log('employment history, repeated reactivation, atomicity and tenant isolation validated');

// A real tenant owner must neither discover another tenant's name nor read or
// mutate its personnel, schedule, attendance, biometric or private-file data.
await database.exec(`GRANT SELECT ON public.organizations,public.employees,public.schedules,public.punches,public.biometric_sessions TO authenticated;
 GRANT UPDATE ON public.employees TO authenticated; GRANT USAGE ON SCHEMA storage TO authenticated; GRANT INSERT ON storage.objects TO authenticated;
 SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${userB}',false);`);
for (const [table,column] of [['organizations','id'],['employees','organization_id'],['schedules','organization_id'],['punches','organization_id'],['biometric_sessions','organization_id']]) {
 const result=await database.query(`SELECT count(*)::int AS count FROM public.${table} WHERE ${column}=$1::uuid`,[orgA]);
 assert.equal(result.rows[0].count,0,`Tenant B can read ${table} from tenant A`);
}
const crossUpdate=await database.query("UPDATE public.employees SET nome='Alteração indevida' WHERE organization_id=$1::uuid RETURNING id",[orgA]);
assert.equal(crossUpdate.rows.length,0,'Tenant B can update tenant A employees');
await assert.rejects(database.query("SELECT public.client_subscription('summary',$1::uuid,'{}'::jsonb)",[orgA]),/não autorizado/);
await assert.rejects(database.query("INSERT INTO storage.objects(bucket_id,name) VALUES('employee-documents',$1)",[`${orgA}/teste-privado`]),/row-level security|permission denied/);
await database.exec(`SELECT set_config('request.jwt.claim.sub','${userA}',false)`);
assert.ok((await database.query('SELECT count(*)::int AS count FROM public.employees WHERE organization_id=$1::uuid',[orgA])).rows[0].count>0,'Tenant A lost its own employee access');
await database.exec('RESET ROLE');
console.log('cross-tenant names, records, writes, API and storage isolation validated');
// All fixture writes below target the disposable database only.
await database.exec(`UPDATE public.organization_subscriptions SET employee_limit=1 WHERE organization_id='${orgA}'`);
await assert.rejects(database.exec(`INSERT INTO public.employees(nome,cpf,matricula,empresa_id,horario_id,organization_id)
 SELECT 'Over quota','00000000001','OVER',empresa_id,id,organization_id FROM public.schedules WHERE numero='QA'`), /Limite de funcionários/);
await database.exec(`UPDATE public.organization_subscriptions SET employee_limit=50 WHERE organization_id='${orgA}';
 GRANT SELECT ON public.employees TO authenticated; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${operatorId}',false);`);
const operatorEmployees = await database.sql`SELECT id FROM public.employees`;
assert.equal(operatorEmployees.rows.length, 0, 'Operator can read full employee records');
await database.exec(`SELECT set_config('request.jwt.claim.sub','${userA}',false)`);
const managerEmployees = await database.sql`SELECT id FROM public.employees`;
assert.ok(managerEmployees.rows.length > 0, 'Management lost own organization employee access');
await database.exec('RESET ROLE');
console.log('employee capacity and minimal employee access validated');
await database.exec(`UPDATE public.employees SET email='tenant-a@example.test' WHERE matricula='QA-1';
 SELECT set_config('request.jwt.claim.sub','${userA}',false);`);
for (const table of ['timecard_edits','employee_leaves','abonos']) {
 const employeeColumn = table === 'abonos' ? 'funcionario_id' : 'employee_id';
 await database.exec(`CREATE TEMP TABLE qa_${table}(employee_id uuid,funcionario_id uuid,organization_id uuid);
 CREATE TRIGGER qa_${table} BEFORE INSERT OR UPDATE OR DELETE ON qa_${table}
 FOR EACH ROW EXECUTE FUNCTION public.guard_independent_time_adjustment();`);
 await assert.rejects(database.exec(`INSERT INTO qa_${table}(${employeeColumn},organization_id)
 SELECT id,organization_id FROM public.employees WHERE matricula='QA-1'`), /Outro gestor/);
 await database.exec(`SELECT set_config('request.jwt.claim.sub','${userB}',false);
 INSERT INTO qa_${table}(${employeeColumn},organization_id)
 SELECT id,organization_id FROM public.employees WHERE matricula='QA-1';
 SELECT set_config('request.jwt.claim.sub','${userA}',false);`);
}
console.log('independent timecard, leave and absence-credit editing validated');

await database.exec(await readFile(resolve('scripts/test-uniface-references.sql'), 'utf8'));
await database.exec(await readFile(resolve('scripts/test-fiscal-evidence.sql'), 'utf8'));
await database.exec(await readFile(resolve('scripts/test-journey-days.sql'), 'utf8'));
console.log('biometric references, fiscal evidence and journey revisions validated');
await database.exec(await readFile(resolve('scripts/test-kiosk-domains.sql'), 'utf8'));
console.log('kiosk domain names, collisions and boundaries validated');
await database.exec(await readFile(resolve('scripts/test-kiosk-pairing.sql'), 'utf8'));
console.log('one-use device pairing and atomic terminal punches validated');
await database.exec(await readFile(resolve('scripts/test-numeric-kiosk-pairing.sql'), 'utf8'));
console.log('numeric kiosk pairing, tenant scope and attempt limits validated');
// Calendar generation uses future dates, respects company scope and manual removal.
await database.exec(`BEGIN;
 UPDATE public.companies SET pais='Brasil', estado='SP', cidade='São Roque' WHERE organization_id='${orgA}';
 UPDATE public.companies SET pais='Outro país' WHERE organization_id='${orgB}';
 INSERT INTO public.holidays(organization_id, data, descricao)
 VALUES ('${orgA}', make_date(extract(year from now() AT TIME ZONE 'America/Sao_Paulo')::int + 1, 5, 1), 'Feriado manual');
 INSERT INTO public.period_closures(organization_id,company_id,starts_on,ends_on,status,snapshot,snapshot_hash,rules_snapshot,closed_by)
 SELECT '${orgA}', id, make_date(extract(year from now() AT TIME ZONE 'America/Sao_Paulo')::int + 1, 1, 1),
   make_date(extract(year from now() AT TIME ZONE 'America/Sao_Paulo')::int + 1, 1, 31), 'closed', '{}', 'teste', '{}', '${userA}'
 FROM public.companies WHERE organization_id='${orgA}' LIMIT 1;`);
const access = await database.sql`SELECT has_function_privilege('authenticated','public.sync_fixed_holidays()','EXECUTE') AS authenticated, has_function_privilege('service_role','public.sync_fixed_holidays()','EXECUTE') AS worker`;
assert.deepEqual(access.rows[0], { authenticated: false, worker: true });
const firstCalendar = await database.sql`SELECT public.sync_fixed_holidays() AS result`;
assert.ok(firstCalendar.rows[0].result.created > 0);
const generated = await database.query(`SELECT h.id,h.data::text,h.descricao FROM public.holidays h JOIN holiday_private.generated_dates g ON g.holiday_id=h.id WHERE h.organization_id=$1::uuid`, [orgA]);
assert.ok(generated.rows.some(row => row.data.endsWith('-07-09')));
assert.ok(generated.rows.some(row => row.data.endsWith('-08-16')));
const nextCalendarYear = (await database.sql`SELECT (extract(year from now() AT TIME ZONE 'America/Sao_Paulo')::int + 1)::text AS year`).rows[0].year;
if (nextCalendarYear === '2027') {
  assert.ok(generated.rows.some(row => row.data === '2027-03-26' && row.descricao === 'Sexta-feira Santa'));
  assert.ok(generated.rows.some(row => row.data === '2027-05-27' && row.descricao === 'Corpus Christi'));
}
assert.equal(generated.rows.filter(row => row.data === `${nextCalendarYear}-05-01`).length, 0, 'Duplicate manual holiday');
assert.equal(generated.rows.filter(row => row.data === `${nextCalendarYear}-01-01`).length, 0, 'Generated holiday in closed period');
assert.equal((await database.query('SELECT count(*)::int AS n FROM public.holidays WHERE organization_id=$1::uuid', [orgB])).rows[0].n, 0);
assert.equal((await database.sql`SELECT public.sync_fixed_holidays() AS result`).rows[0].result.created, 0);
const target = generated.rows.find(row => row.data.endsWith('-12-25'));
assert.ok(target);
await database.query('DELETE FROM public.holidays WHERE id=$1::uuid', [target.id]);
assert.equal((await database.sql`SELECT public.sync_fixed_holidays() AS result`).rows[0].result.created, 0);
assert.equal((await database.query('SELECT count(*)::int AS n FROM public.holidays WHERE id=$1::uuid', [target.id])).rows[0].n, 0);
await database.exec('ROLLBACK');
console.log('future holiday generation, company scope, idempotency and manual removal validated');
// The login reservation is private and enforces a bounded attempt window.
const loginHash = 'a'.repeat(64);
for (let i = 0; i < 5; i++) {
  const result = await database.query('SELECT public.reserve_portal_login_attempt($1) AS id', [loginHash]);
  assert.ok(result.rows[0].id);
}
const exhausted = await database.query('SELECT public.reserve_portal_login_attempt($1) AS id', [loginHash]);
assert.equal(exhausted.rows[0].id, null);
const reservationGrants = await database.query("SELECT has_function_privilege('anon','public.reserve_portal_login_attempt(text)','EXECUTE') AS anon, has_function_privilege('authenticated','public.reserve_portal_login_attempt(text)','EXECUTE') AS authenticated, has_function_privilege('service_role','public.reserve_portal_login_attempt(text)','EXECUTE') AS service");
assert.deepEqual(reservationGrants.rows[0], { anon: false, authenticated: false, service: true });
console.log('private portal login reservation and attempt limit validated');

const documentBucket = await database.query("SELECT file_size_limit::text AS size, allowed_mime_types FROM storage.buckets WHERE id='employee-documents'");
assert.equal(documentBucket.rows[0].size, '20971520');
assert.ok(documentBucket.rows[0].allowed_mime_types.includes('application/pdf'));
assert.ok(!documentBucket.rows[0].allowed_mime_types.includes('text/html'));
console.log('private document upload limits validated');

await database.exec('BEGIN');
const biometricProofFixtures = await database.sql`SELECT
  to_regclass('public.aws_face_enrollments') IS NOT NULL AS aws,
  to_regprocedure('public.store_uniface_face_reference(uuid,uuid,text,text,text,uuid,text,uuid)') IS NOT NULL AS uniface`;
assert.deepEqual(biometricProofFixtures.rows[0], { aws: true, uniface: true }, 'Full biometric proof fixtures are required');
await database.exec(await readFile(resolve('scripts/test-transactional-biometric-consent.sql'), 'utf8'));
await database.exec('ROLLBACK');
console.log('transactional biometric consent and revocation validated');

// Password reset authorization is enforced by the actual database function.
await database.exec('BEGIN; RESET ROLE');
const owner = '30000000-0000-4000-8000-000000000001';
const sales = '30000000-0000-4000-8000-000000000002';
const ordinary = '30000000-0000-4000-8000-000000000003';
const resetOrg = '30000000-0000-4000-8000-000000000004';
await database.query("INSERT INTO auth.users(id,email) VALUES ($1,'owner-reset@example.test'),($2,'sales-reset@example.test'),($3,'ordinary-reset@example.test')",[owner,sales,ordinary]);
await database.query("INSERT INTO master_private.staff(user_id,display_name,role) VALUES ($1,'Owner Reset','owner'),($2,'Sales Reset','sales')",[owner,sales]);
await database.query("INSERT INTO public.organizations(id,nome,slug) VALUES ($1,'Reset Test','reset-test')",[resetOrg]);
const setResetUser = async id => database.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);
const manager = '30000000-0000-4000-8000-000000000011';
const operator = '30000000-0000-4000-8000-000000000012';
const admin = '30000000-0000-4000-8000-000000000013';
await database.query("INSERT INTO auth.users(id,email) VALUES ($1,'manager@example.test'),($2,'reset-operator@example.test'),($3,'admin@example.test')", [manager,operator,admin]);
await database.query("INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES ($1,$2,'manager'),($1,$3,'operator'),($1,$4,'admin'),($1,$5,'owner')", [resetOrg,manager,operator,admin,owner]);
await database.exec('SET ROLE authenticated');
const deniedPassword = async (promise, pattern) => { await database.exec('SAVEPOINT reset_denied'); await assert.rejects(promise(), pattern); await database.exec('ROLLBACK TO SAVEPOINT reset_denied'); };
const preparePassword = (org, email) => database.query('SELECT public.master_customer_password_prepare($1::uuid,$2,$3) AS target',[org,email,'Solicitação de suporte']);
await setResetUser(owner);
assert.equal((await preparePassword(resetOrg,'MANAGER@example.test')).rows[0].target,manager);
assert.equal((await preparePassword(resetOrg,'admin@example.test')).rows[0].target,admin);
await deniedPassword(() => preparePassword(resetOrg,'reset-operator@example.test'),/não encontrado/);
await deniedPassword(() => preparePassword(resetOrg,'owner-reset@example.test'),/acesso Master/);
await setResetUser(sales);
await deniedPassword(() => preparePassword(resetOrg,'manager@example.test'),/Permissão insuficiente/);
await setResetUser(ordinary);
await deniedPassword(() => preparePassword(resetOrg,'manager@example.test'),/não autorizado/);
await setResetUser(owner);
await deniedPassword(() => preparePassword('00000000-0000-0000-0000-000000000000','manager@example.test'),/não encontrado/);
await database.exec('RESET ROLE');
await database.query("UPDATE public.organization_memberships SET ativo=false WHERE organization_id=$1 AND user_id=$2",[resetOrg,manager]);
await database.exec('SET ROLE authenticated');
await deniedPassword(() => preparePassword(resetOrg,'manager@example.test'),/não encontrado/);
await database.exec('RESET ROLE');
await database.query("UPDATE public.organization_memberships SET ativo=true WHERE organization_id=$1 AND user_id=$2",[resetOrg,manager]);
const otherOrg=(await database.query("INSERT INTO public.organizations(nome,slug) VALUES ('Outra organização','outra-organizacao-reset') RETURNING id")).rows[0].id;
await database.query("INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES ($1,$2,'manager')",[otherOrg,manager]);
await database.exec('SET ROLE authenticated');
await deniedPassword(() => preparePassword(resetOrg,'manager@example.test'),/outras organizações/);
await database.exec('RESET ROLE');
const resetGrants=(await database.query("SELECT has_function_privilege('anon','public.master_customer_password_prepare(uuid,text,text)','EXECUTE') AS anon, has_function_privilege('authenticated','public.master_customer_password_audit_result(uuid,uuid,uuid,boolean)','EXECUTE') AS audit_auth, has_function_privilege('service_role','public.master_customer_password_audit_result(uuid,uuid,uuid,boolean)','EXECUTE') AS audit_service")).rows[0];
assert.deepEqual(resetGrants,{anon:false,audit_auth:false,audit_service:true});
const events=(await database.query("SELECT action,after_data FROM master_private.audit_events WHERE action='customer.password_reset_requested' AND organization_id=$1",[resetOrg])).rows;
assert.equal(events.length,2);
assert.ok(events.every(event => JSON.stringify(event).includes('Solicitação de suporte')));
await database.exec('ROLLBACK');
console.log('customer manager password authorization validated');

// Verify metered scheduled invoices use a snapshot and preserve it after changes.
await database.exec('BEGIN; RESET ROLE');
const usageOwner='10000000-0000-0000-0000-000000000091';
const usageOrg='20000000-0000-0000-0000-000000000091';
const usagePlan='30000000-0000-0000-0000-000000000091';
const usageVersion='40000000-0000-0000-0000-000000000091';
await database.query("INSERT INTO auth.users(id,email) VALUES ($1,'usage@example.test')",[usageOwner]);
await database.query("INSERT INTO master_private.staff(user_id,display_name,role) VALUES ($1,'Usage','owner')",[usageOwner]);
await database.query("INSERT INTO public.organizations(id,nome,slug) VALUES ($1,'Usage','usage-test')",[usageOrg]);
await database.query("INSERT INTO master_private.plans(id,code,name,created_by) VALUES ($1,'usage-test','Usage',$2)",[usagePlan,usageOwner]);
await database.query("INSERT INTO master_private.plan_versions(id,plan_id,version,monthly_cents,created_by) VALUES ($1,$2,1,1000,$3)",[usageVersion,usagePlan,usageOwner]);
await database.query("INSERT INTO public.organization_subscriptions(organization_id,plan,status) VALUES ($1,'pro','active')",[usageOrg]);
await database.query("INSERT INTO master_private.subscription_terms(organization_id,plan_version_id,monthly_cents,starts_on,created_by) VALUES ($1,$2,1000,'2026-01-01',$3)",[usageOrg,usageVersion,usageOwner]);
await database.query("INSERT INTO master_private.plan_unit_prices(version_id,unit_cents,configured_by) VALUES ($1,699,$2)",[usageVersion,usageOwner]);
await database.query("UPDATE master_private.employee_capacity SET active_count=3 WHERE organization_id=$1",[usageOrg]);
await database.query("INSERT INTO master_private.billing_schedules(organization_id,enabled,next_due,billing_day,updated_by) VALUES ($1,true,(date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo')-interval '1 day')::date,extract(day FROM (now() AT TIME ZONE 'America/Sao_Paulo'))::integer,$2)",[usageOrg,usageOwner]);
await database.query("SELECT master_private.run_billing_automation()");
const usageInvoice=(await database.query("SELECT quantity,unit_cents FROM master_private.usage_invoices WHERE organization_id=$1",[usageOrg])).rows[0];
assert.equal(Number(usageInvoice.quantity),3);assert.equal(usageInvoice.unit_cents,699);
await database.query("UPDATE master_private.employee_capacity SET active_count=2 WHERE organization_id=$1",[usageOrg]);
const savedUsage=(await database.query("SELECT quantity FROM master_private.usage_invoices WHERE organization_id=$1",[usageOrg])).rows[0];
assert.equal(Number(savedUsage.quantity),3);
await database.query("INSERT INTO master_private.global_user_rates(effective_on,unit_cents,created_by) VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date,799,$1)",[usageOwner]);
await database.query("INSERT INTO master_private.global_user_enrollments(organization_id,effective_on,enrolled_by) VALUES ($1,(now() AT TIME ZONE 'America/Sao_Paulo')::date,$2)",[usageOrg,usageOwner]);
const central=(await database.query("SELECT master_private.user_rate($1,(now() AT TIME ZONE 'America/Sao_Paulo')::date) AS rate",[usageOrg])).rows[0];
assert.equal(central.rate,799);
await database.query("UPDATE master_private.billing_schedules SET next_due=(now() AT TIME ZONE 'America/Sao_Paulo')::date,lead_days=0 WHERE organization_id=$1",[usageOrg]);
await database.query("SELECT master_private.run_billing_automation()");
const second=(await database.query("SELECT quantity,unit_cents FROM master_private.usage_invoices WHERE organization_id=$1 ORDER BY cycle_month DESC LIMIT 1",[usageOrg])).rows[0];
assert.equal(Number(second.quantity),2);assert.equal(second.unit_cents,799);
await database.exec('ROLLBACK');
console.log('metered billing and central tariff snapshots validated');

await (await import('./test-single-plan.mjs')).testSinglePlan(database);

await database.close();
