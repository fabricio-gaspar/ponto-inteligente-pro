import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
const owner = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const operator = '10000000-0000-0000-0000-000000000003';
const orgA = '20000000-0000-0000-0000-000000000001';
const orgB = '20000000-0000-0000-0000-000000000002';
const inactive = '20000000-0000-0000-0000-000000000003';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE SCHEMA period_closure_private;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, timezone text NOT NULL, status text NOT NULL);
    CREATE TABLE public.organization_memberships(organization_id uuid NOT NULL, user_id uuid NOT NULL, role text NOT NULL, ativo boolean NOT NULL DEFAULT true);
    CREATE TABLE public.audit_logs(organization_id uuid, action text, entity_type text, entity_id text, user_id uuid, details jsonb);
    CREATE TABLE public.extra_config(organization_id uuid, config jsonb);
    CREATE TABLE public.schedules(organization_id uuid, horas_extras_config jsonb);
    CREATE TABLE period_closure_private.source_revisions(organization_id uuid PRIMARY KEY, revision integer NOT NULL DEFAULT 0);
    CREATE FUNCTION public.is_platform_administrator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.is_organization_member(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
      SELECT EXISTS(SELECT FROM public.organization_memberships WHERE organization_id=target AND user_id=auth.uid() AND ativo)
    $$;
    CREATE FUNCTION period_closure_private.bump_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
    BEGIN
      INSERT INTO period_closure_private.source_revisions(organization_id,revision) VALUES (NEW.organization_id,1)
      ON CONFLICT (organization_id) DO UPDATE SET revision=period_closure_private.source_revisions.revision+1;
      RETURN NEW;
    END $$;
    INSERT INTO auth.users VALUES ('${owner}'),('${other}'),('${operator}');
    INSERT INTO public.organizations VALUES ('${orgA}','America/Sao_Paulo','ATIVA'),('${orgB}','America/Sao_Paulo','active'),('${inactive}','America/Sao_Paulo','suspended');
    INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES
      ('${orgA}','${owner}','owner'),('${orgB}','${other}','owner'),
      ('${orgA}','${operator}','operator'),('${inactive}','${owner}','owner');
    INSERT INTO public.extra_config VALUES ('${orgA}', '{"UTIL":[{"coluna":"ex70"}]}');
    INSERT INTO public.schedules VALUES ('${orgA}', '{"tipos_dia":{"dias_uteis":{"faixas":[{"acima_de":0,"coluna":100}]}}}');
  `);
  const migration = await readFile('supabase/migrations/20270111000000_overtime_rule_versions.sql', 'utf8');
  await db.exec(migration);
});
afterAll(async () => { await db.close(); });

async function asUser(user: string) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user]);
  await db.exec('SET ROLE authenticated');
}

async function save(target: string, revision: number, days = 2, weekday = 100) {
  return db.query(`SELECT public.schedule_overtime_rule_version($1, (now() AT TIME ZONE 'America/Sao_Paulo')::date + $2::integer, $3, 70, 100, 100, 100, $4)`, [target, days, weekday, revision]);
}

describe.sequential('persistência e autorização das regras de extras', () => {
  it('impede edição direta e exige uma organização ativa e perfil autorizado', async () => {
    const privileges = await db.query<{ can_insert: boolean; can_update: boolean; can_delete: boolean; anon_rpc: boolean }>(`
      SELECT has_table_privilege('authenticated','public.overtime_rule_versions','INSERT') can_insert,
      has_table_privilege('authenticated','public.overtime_rule_versions','UPDATE') can_update,
      has_table_privilege('authenticated','public.overtime_rule_versions','DELETE') can_delete,
      has_function_privilege('anon','public.schedule_overtime_rule_version(uuid,date,integer,integer,integer,integer,integer,integer)','EXECUTE') anon_rpc
    `);
    expect(privileges.rows[0]).toEqual({ can_insert: false, can_update: false, can_delete: false, anon_rpc: false });
    await asUser(operator);
    await expect(save(orgA, 0)).rejects.toThrow(/permissão/i);
    await asUser(owner);
    await expect(save(orgB, 0)).rejects.toThrow(/permissão/i);
    await expect(save(inactive, 0)).rejects.toThrow(/inativa/i);
    await expect(save(orgA, 0, 0)).rejects.toThrow(/vigência/i);
    await expect(save(orgA, 0, 2, 120)).rejects.toThrow(/percentuais/i);
  });

  it('registra versão e auditoria atomicamente, detecta conflito e não altera dados legados', async () => {
    await asUser(owner);
    await save(orgA, 0);
    await save(orgA, 1);
    await expect(save(orgA, 1, 3)).rejects.toThrow(/outra pessoa/i);
    const visible = await db.query<{ revision: number }>('SELECT revision FROM public.overtime_rule_versions ORDER BY revision');
    expect(visible.rows.map((row) => row.revision)).toEqual([1, 2]);
    await db.exec('RESET ROLE');
    const audit = await db.query<{ action: string; user_id: string; revision: number }>(`SELECT action,user_id,(details->>'revision')::int revision FROM public.audit_logs ORDER BY revision`);
    expect(audit.rows).toEqual([
      { action: 'OVERTIME_RULE_VERSION_CREATED', user_id: owner, revision: 1 },
      { action: 'OVERTIME_RULE_VERSION_CREATED', user_id: owner, revision: 2 },
    ]);
    const source = await db.query<{ revision: number }>('SELECT revision FROM period_closure_private.source_revisions WHERE organization_id=$1', [orgA]);
    expect(source.rows[0].revision).toBe(2);
    const legacy = await db.query<{ config: object; schedule: object }>('SELECT config, horas_extras_config AS schedule FROM public.extra_config CROSS JOIN public.schedules');
    expect(legacy.rows[0]).toEqual({
      config: { UTIL: [{ coluna: 'ex70' }] },
      schedule: { tipos_dia: { dias_uteis: { faixas: [{ acima_de: 0, coluna: 100 }] } } },
    });
  });

  it('não expõe regras de outro tenant', async () => {
    await asUser(other);
    const visible = await db.query('SELECT * FROM public.overtime_rule_versions');
    expect(visible.rows).toHaveLength(0);
    await expect(save(orgA, 2)).rejects.toThrow(/permissão/i);
  });
});
