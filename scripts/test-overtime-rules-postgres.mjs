// Uses a new network-isolated PostgreSQL container and synthetic data only.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const root = process.cwd();
let container;
function docker(args, options = {}) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options }).trim();
}
function sql(statement) {
  return docker(['exec', '-i', '-w', '/work/database/postgresql', container, 'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'ponto_test'], { input: statement });
}
function session(statement) {
  const process = spawn('docker', ['exec', '-i', container, 'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'ponto_test']);
  let output = '', error = '';
  process.stdout.on('data', (chunk) => { output += chunk; });
  process.stderr.on('data', (chunk) => { error += chunk; });
  const done = new Promise((resolve, reject) => {
    process.on('error', reject);
    process.on('close', (code) => resolve({ code, output, error }));
  });
  process.stdin.end(statement);
  return { done, output: () => output };
}

const org = '20000000-0000-4000-8000-000000000001';
const otherOrg = '20000000-0000-4000-8000-000000000002';
const user = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const company = '30000000-0000-4000-8000-000000000001';

try {
  container = docker(['run', '-d', '--rm', '--network', 'none', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-v', `${root}:/work:ro`, 'postgres:17-bookworm']);
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
      ready = true;
      break;
    } catch { await delay(250); }
  }
  if (!ready) throw new Error('PostgreSQL descartável não iniciou.');
  docker(['exec', container, 'createdb', '-U', 'postgres', 'ponto_test']);
  docker(['exec', '-e', 'DATABASE_URL=postgresql://postgres@/ponto_test?host=/var/run/postgresql', container, 'bash', '/work/database/postgresql/install.sh']);
  docker(['exec', container, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'ponto_test', '-f', '/work/database/postgresql/verify.sql']);
  sql(`
    INSERT INTO auth.users(id,email) VALUES ('${user}','overtime-a@example.test'),('${other}','overtime-b@example.test');
    INSERT INTO public.organizations(id,nome,slug,status) VALUES
      ('${org}','Teste A','overtime-a','ATIVA'),('${otherOrg}','Teste B','overtime-b','ATIVA');
    INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES
      ('${org}','${user}','owner'),('${otherOrg}','${other}','owner');
    INSERT INTO public.companies(id,organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo)
      VALUES ('${company}','${org}','Teste','CNPJ','00000000000001','Teste','Direção');
    INSERT INTO public.extra_config(organization_id,empresa_id,config) VALUES ('${org}','${company}','{"UTIL":[{"coluna":"ex70"}]}');
  `);
  const before = sql(`SELECT public.closure_evidence_revision('${org}');`);
  const call = `SELECT public.schedule_overtime_rule_version('${org}',(now() AT TIME ZONE 'America/Sao_Paulo')::date+5,100,70,100,100,100,0);`;
  const first = session(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${user}',true); ${call}
\\echo RULE_HELD
SELECT pg_sleep(2); COMMIT;`);
  for (let attempt = 0; attempt < 40 && !first.output().includes('RULE_HELD'); attempt++) await delay(100);
  if (!first.output().includes('RULE_HELD')) throw new Error('A primeira transação não alcançou o bloqueio esperado.');
  const second = session(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${user}',true); ${call} COMMIT;`);
  const [a, b] = await Promise.all([first.done, second.done]);
  assert.equal(a.code, 0, a.error);
  assert.notEqual(b.code, 0, 'Duas alterações com a mesma revisão foram aceitas.');
  assert.match(b.error, /outra pessoa/);
  const counts = sql(`SELECT (SELECT count(*) FROM public.overtime_rule_versions WHERE organization_id='${org}') || ',' ||
    (SELECT count(*) FROM public.audit_logs WHERE organization_id='${org}' AND action='OVERTIME_RULE_VERSION_CREATED');`);
  assert.equal(counts, '1,1');
  assert.notEqual(sql(`SELECT public.closure_evidence_revision('${org}');`), before);
  sql(`
    DO $$ BEGIN
      BEGIN
        PERFORM public.close_period_secure('${org}','${company}','2020-01-01','2020-01-31',
          jsonb_build_object('version',3,'journeyDays','[]'::jsonb,'sourceEvidenceRevision','${before}'),'sintetico','{}','${user}');
        RAISE EXCEPTION 'Fechamento aceitou evidência desatualizada';
      EXCEPTION WHEN serialization_failure THEN NULL;
      END;
    END $$;
    SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${other}',false);
    DO $$ BEGIN
      IF (SELECT count(*) FROM public.overtime_rule_versions) <> 0 THEN RAISE EXCEPTION 'Leitura entre organizações'; END IF;
      BEGIN
        PERFORM public.schedule_overtime_rule_version('${org}',(now() AT TIME ZONE 'America/Sao_Paulo')::date+6,50,70,100,100,100,1);
        RAISE EXCEPTION 'Escrita entre organizações';
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    END $$;
    RESET ROLE;
    DO $$ BEGIN
      IF (SELECT config FROM public.extra_config WHERE organization_id='${org}') <> '{"UTIL":[{"coluna":"ex70"}]}'::jsonb
      THEN RAISE EXCEPTION 'Configuração legada modificada'; END IF;
    END $$;
  `);
  console.log('PostgreSQL 17 descartável: instalação base, migração, concorrência, auditoria, isolamento e revisão de fechamento aprovados.');
} finally {
  if (container) {
    try { docker(['stop', '--time', '1', container]); } catch { /* The container has already exited. */ }
  }
}
