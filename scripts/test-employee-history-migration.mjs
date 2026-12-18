import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    CREATE FUNCTION public.can_manage_organization(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE TABLE public.employees (
      id uuid PRIMARY KEY, organization_id uuid NOT NULL, empresa_id uuid NOT NULL,
      matricula text NOT NULL, data_admissao date, data_demissao date,
      motivo_demissao text, ativo boolean NOT NULL, UNIQUE (organization_id,id)
    );
    INSERT INTO public.employees VALUES
      ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','A','2020-01-01','2024-01-01','Encerrado',false),
      ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','B',NULL,NULL,NULL,false);
  `);
  await db.exec(await readFile('supabase/migrations/20261218000000_employee_employment_history.sql', 'utf8'));
  const baseline = await db.sql`SELECT matricula, motivo_demissao, ativo, source FROM public.employee_employment_history ORDER BY matricula`;
  assert.deepEqual(baseline.rows, [
    { matricula: 'A', motivo_demissao: 'Encerrado', ativo: false, source: 'baseline' },
    { matricula: 'B', motivo_demissao: null, ativo: false, source: 'baseline' },
  ]);
  await db.exec(`UPDATE public.employees SET ativo=true, data_demissao=NULL, motivo_demissao=NULL WHERE matricula='A'`);
  const preserved = await db.sql`SELECT motivo_demissao FROM public.employee_employment_history WHERE matricula='A' AND motivo_demissao='Encerrado'`;
  assert.equal(preserved.rows.length, 1);
  await assert.rejects(db.exec(`UPDATE public.employees SET data_demissao='2025-01-01' WHERE matricula='A'`), /ativo não pode/);
  await assert.rejects(db.exec(`UPDATE public.employees SET ativo=false, data_demissao='2019-01-01' WHERE matricula='A'`), /não pode anteceder/);
  console.log('existing employee history backfill and status validation validated');
} finally {
  await db.close();
}
