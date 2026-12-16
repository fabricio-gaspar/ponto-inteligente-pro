import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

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
    public boolean NOT NULL DEFAULT false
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
  const sql = await readFile(resolve(migrationsDirectory, file), 'utf8');
  try {
    await database.exec(sql);
    console.log(`ok ${file}`);
  } catch (cause) {
    console.error(`failed ${file}`);
    throw cause;
  }
}

const result = await database.sql`
  SELECT count(*)::int AS count
  FROM information_schema.tables
  WHERE table_schema = 'public'
`;
console.log(`${result.rows[0].count} public tables validated`);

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
await database.exec(await readFile(resolve('scripts/test-punch-rules.sql'), 'utf8'));
console.log('biometric proof consumption, idempotency and operation windows validated');
await database.exec(await readFile(resolve('scripts/test-uniface-references.sql'), 'utf8'));
console.log('protected biometric references and confirmed-punch learning validated');
await database.exec(await readFile(resolve('scripts/test-fiscal-evidence.sql'), 'utf8'));
console.log('fiscal evidence, hash chain and scope validated');
await database.exec(await readFile(resolve('scripts/test-journey-days.sql'), 'utf8'));
console.log('journey revisions, tenant scope, AFD invariance, close and reopen validated');
await database.close();
