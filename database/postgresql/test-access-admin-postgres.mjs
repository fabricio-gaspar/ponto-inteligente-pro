// Runs only against a new network-isolated PostgreSQL container and synthetic data.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
let container;
function docker(args, options = {}) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options }).trim();
}
function sql(statement) {
  return docker(['exec', '-i', container, 'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'access_test'], { input: statement });
}
function masterSql(statement) {
  return docker(['exec', '-i', container, 'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'access_master_test'], { input: statement });
}
function session(name) {
  const child = spawn('docker', ['exec', '-i', '-e', `PGAPPNAME=${name}`, container,
    'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'access_test']);
  let output = '', error = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { error += chunk; });
  const done = new Promise((resolveDone, reject) => {
    child.on('error', reject);
    child.on('close', code => resolveDone({ code, output, error }));
  });
  child.stdin.write("\\set VERBOSITY verbose\nSET lock_timeout = '10s';\n");
  return { child, done, output: () => output };
}
async function waitUntil(predicate, description) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (predicate()) return;
    await delay(100);
  }
  throw new Error(`Não foi observado: ${description}`);
}
async function blockedTransaction(firstSql, secondSql, expectedError) {
  const first = session('access-test-first');
  let second;
  try {
    first.child.stdin.write(`BEGIN; SET LOCAL ROLE service_role; ${firstSql}\n\\echo ACCESS_LOCK_HELD\n`);
    await waitUntil(() => first.output().includes('ACCESS_LOCK_HELD'), 'a primeira transação mantendo o bloqueio');
    second = session('access-test-second');
    second.child.stdin.end(`BEGIN; SET LOCAL ROLE service_role; ${secondSql}\nCOMMIT;\n`);
    await waitUntil(() => sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='access-test-second' AND wait_event_type='Lock';") === '1', 'a segunda transação aguardando bloqueio');
    first.child.stdin.end('COMMIT;\n');
    const [a, b] = await Promise.all([first.done, second.done]);
    assert.equal(a.code, 0, a.error);
    assert.notEqual(b.code, 0, 'A segunda transação foi aceita indevidamente.');
    assert.match(b.error, new RegExp(expectedError));
  } finally {
    if (!first.child.stdin.destroyed) first.child.stdin.destroy();
    if (second && !second.child.stdin.destroyed) second.child.stdin.destroy();
  }
}

const ownerA = '10000000-0000-4000-8000-000000000011';
const ownerB = '10000000-0000-4000-8000-000000000012';
const platform = '10000000-0000-4000-8000-000000000013';
const admin = '10000000-0000-4000-8000-000000000014';
const orgs = [
  '20000000-0000-4000-8000-000000000011',
  '20000000-0000-4000-8000-000000000012',
  '20000000-0000-4000-8000-000000000013',
  '20000000-0000-4000-8000-000000000014',
  '20000000-0000-4000-8000-000000000015',
];
const call = (org, actor, target, action) =>
  `SELECT public.manage_organization_member('${org}', '${actor}', '${target}', '${action}', ${action === 'change-role' ? "'operator'" : 'NULL'});`;

try {
  container = docker(['run', '-d', '--rm', '--network', 'none', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-v', `${root}:/work:ro`, 'postgres:17-bookworm']);
  await waitUntil(() => {
    try { docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']); return true; }
    catch { return false; }
  }, 'inicialização do PostgreSQL descartável');
  docker(['exec', container, 'createdb', '-U', 'postgres', 'access_test']);
  docker(['exec', '-e', 'DATABASE_URL=postgresql://postgres@/access_test?host=/var/run/postgresql', container, 'bash', '/work/database/postgresql/install.sh']);
  docker(['exec', container, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'access_test', '-f', '/work/database/postgresql/verify.sql']);
  sql(`
    INSERT INTO auth.users(id,email) VALUES
      ('${ownerA}','owner-a@example.test'),('${ownerB}','owner-b@example.test'),
      ('${platform}','platform@example.test'),('${admin}','admin@example.test');
    INSERT INTO public.platform_administrators(user_id) VALUES ('${platform}');
    INSERT INTO public.organizations(id,nome,slug) VALUES
      ${orgs.map((id, i) => `('${id}','Teste ${i}','access-test-${i}')`).join(',')};
    INSERT INTO public.organization_memberships(organization_id,user_id,role)
      SELECT o.id, u.id, 'owner'::public.organization_role
      FROM public.organizations o CROSS JOIN auth.users u
      WHERE o.id IN (${orgs.map(id => `'${id}'`).join(',')}) AND u.id IN ('${ownerA}','${ownerB}');
    INSERT INTO public.organization_memberships(organization_id,user_id,role)
      VALUES ('${orgs[3]}','${admin}','admin'),('${orgs[4]}','${admin}','admin');
  `);

  const scenarios = [
    ['change-role', 'change-role'], ['deactivate', 'deactivate'], ['change-role', 'deactivate'],
  ];
  for (const [index, [firstAction, secondAction]] of scenarios.entries()) {
    const org = orgs[index];
    await blockedTransaction(call(org, platform, ownerA, firstAction), call(org, platform, ownerB, secondAction), 'P4105');
    const result = sql(`SELECT
      (SELECT count(*) FROM public.organization_memberships WHERE organization_id='${org}' AND ativo AND role='owner') || ',' ||
      (SELECT count(*) FROM public.organization_memberships WHERE organization_id='${org}' AND user_id='${ownerB}' AND ativo AND role='owner') || ',' ||
      (SELECT count(*) FROM public.audit_logs WHERE organization_id='${org}' AND action IN ('ORGANIZATION_ROLE_CHANGED','ORGANIZATION_USER_DEACTIVATED'));`);
    assert.equal(result, '1,1,1', `Estado ou auditoria incorreta em ${firstAction}/${secondAction}`);
  }

  // Snapshot isolation cannot safely re-read the owner count after waiting.
  for (const isolation of ['REPEATABLE READ', 'SERIALIZABLE']) {
    const rejected = session('access-test-isolation');
    rejected.child.stdin.end(`BEGIN ISOLATION LEVEL ${isolation}; SET LOCAL ROLE service_role; ${call(orgs[3], platform, ownerB, 'deactivate')} COMMIT;\n`);
    const result = await rejected.done;
    assert.notEqual(result.code, 0, `${isolation} foi aceito.`);
    assert.match(result.error, /P4106/);
  }

  // Simulate the organization-first customer hold: a request that already
  // authenticated must recheck its membership after the hold commits.
  await blockedTransaction(
    `SELECT id FROM public.organizations WHERE id='${orgs[3]}' FOR UPDATE;
     UPDATE public.organization_memberships SET ativo=false WHERE organization_id='${orgs[3]}' AND ativo;`,
    call(orgs[3], admin, ownerB, 'deactivate'), 'P4101',
  );
  assert.equal(sql(`SELECT count(*) FROM public.organization_memberships WHERE organization_id='${orgs[3]}' AND ativo;`), '0');

  // A membership update outside this RPC need not acquire the organization
  // lock; the RPC must still wait for and recheck the actor's row.
  await blockedTransaction(
    `UPDATE public.organization_memberships SET ativo=false WHERE organization_id='${orgs[4]}' AND user_id='${admin}';`,
    call(orgs[4], admin, ownerB, 'deactivate'), 'P4101',
  );
  assert.equal(sql(`SELECT count(*) FROM public.organization_memberships WHERE organization_id='${orgs[4]}' AND ativo AND role='owner';`), '2');

  // Platform authorization is also locked and rechecked if revoked separately.
  await blockedTransaction(
    `DELETE FROM public.platform_administrators WHERE user_id='${platform}';`,
    call(orgs[4], platform, ownerB, 'deactivate'), 'P4101',
  );
  assert.equal(sql(`SELECT count(*) FROM public.organization_memberships WHERE organization_id='${orgs[4]}' AND ativo AND role='owner';`), '2');

  // The clean installer omits the Master schema. Replay the actual historical
  // migrations in a second empty database to exercise the existing workflows.
  docker(['exec', container, 'createdb', '-U', 'postgres', 'access_master_test']);
  masterSql(`
    CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
    CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
    CREATE TABLE auth.users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY, not_after timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL REFERENCES storage.buckets(id), name text NOT NULL, owner uuid);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(path text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(path, '/') $$;
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
  `);
  const migrations = readdirSync(resolve(root, 'supabase/migrations'))
    .filter(name => /^[\w-]+\.sql$/.test(name)).sort();
  masterSql(migrations.map(name => `BEGIN;\n\\i /work/supabase/migrations/${name}\nCOMMIT;`).join('\n'));
  masterSql(`
    INSERT INTO auth.users(id,email) VALUES
      ('${ownerA}','master-owner@example.test'),('${ownerB}','master-tenant@example.test');
    INSERT INTO master_private.staff(user_id,display_name,role) VALUES ('${ownerA}','Administrador teste','owner');
    INSERT INTO public.organizations(id,nome,slug) VALUES
      ('${orgs[0]}','Bloqueio teste','master-access-block'),('${orgs[1]}','Arquivo teste','master-access-archive');
    INSERT INTO public.organization_subscriptions(organization_id,plan,status,employee_limit) VALUES
      ('${orgs[0]}','trial','trialing',50),('${orgs[1]}','trial','trialing',50);
    INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES
      ('${orgs[0]}','${ownerB}','owner'),('${orgs[1]}','${ownerB}','owner');
  `);
  const masterActor = `SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${ownerA}',false);`;
  masterSql(`${masterActor} SELECT public.master_customer_portfolio('block','${orgs[0]}','Bloqueio de teste'); RESET ROLE;`);
  assert.equal(masterSql(`SELECT status || ',' || (SELECT count(*) FROM public.organization_memberships WHERE organization_id='${orgs[0]}' AND ativo) FROM public.organizations WHERE id='${orgs[0]}';`), 'suspended,0');
  masterSql(`${masterActor} SELECT public.master_customer_portfolio('release','${orgs[0]}','Liberação de teste'); RESET ROLE;`);
  assert.equal(masterSql(`SELECT status || ',' || (SELECT count(*) FROM public.organization_memberships WHERE organization_id='${orgs[0]}' AND ativo AND role='owner') FROM public.organizations WHERE id='${orgs[0]}';`), 'active,1');
  masterSql(`${masterActor} SELECT public.master_saas('customers.archive', jsonb_build_object('organization_id','${orgs[1]}','reason','Arquivamento de teste')); RESET ROLE;`);
  assert.equal(masterSql(`SELECT status || ',' || (SELECT count(*) FROM public.organization_memberships WHERE organization_id='${orgs[1]}' AND ativo) || ',' || (SELECT count(*) FROM master_private.archived_organizations WHERE organization_id='${orgs[1]}') FROM public.organizations WHERE id='${orgs[1]}';`), 'suspended,0,1');
  console.log('PostgreSQL 17 descartável: instalação, autorização, isolamento, auditoria atômica, concorrência e fluxos reais de bloqueio/liberação/arquivamento validados.');
} finally {
  if (container) {
    try { docker(['stop', '--time', '1', container]); } catch { /* Already stopped. */ }
  }
}
