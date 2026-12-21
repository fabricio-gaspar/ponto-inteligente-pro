#!/usr/bin/env bash
# Uses only a new disposable network, PostgreSQL, PostgREST and synthetic credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
suffix="$(date +%s)-$$"
network="ponto-rep-rpc-$suffix"
db="ponto-rep-rpc-db-$suffix"
api="ponto-rep-rpc-api-$suffix"
project="$PWD"
cleanup() {
  docker rm -f "$api" "$db" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker network create "$network" >/dev/null
docker run -d --name "$db" --network "$network" --network-alias db -e POSTGRES_PASSWORD=synthetic-only postgres:17-bookworm >/dev/null
for i in $(seq 1 30); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  if [ "$i" = 30 ]; then printf "PostgreSQL descartável não iniciou.\n" >&2; exit 1; fi
  sleep 1
done
docker run --rm --network "$network" -v "$project:/repo:ro" -w /repo \
  -e DATABASE_URL='postgresql://postgres:synthetic-only@db:5432/postgres' postgres:17-bookworm \
  bash database/postgresql/install.sh
docker run --rm --network "$network" -v "$project:/repo:ro" -w /repo \
  -e PGPASSWORD=synthetic-only postgres:17-bookworm \
  psql -h db -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 -f database/postgresql/verify.sql
docker exec -i "$db" psql -U postgres -v ON_ERROR_STOP=1 -q <<'SQL'
INSERT INTO auth.users (id,email) VALUES
 ('10000000-0000-4000-8000-000000000011','owner-a@example.test'),
 ('10000000-0000-4000-8000-000000000012','owner-b@example.test'),
 ('10000000-0000-4000-8000-000000000013','operator@example.test');
INSERT INTO public.organizations (id,nome,slug) VALUES
 ('20000000-0000-4000-8000-000000000011','Teste A','rpc-teste-a'),
 ('20000000-0000-4000-8000-000000000012','Teste B','rpc-teste-b');
INSERT INTO public.organization_memberships (organization_id,user_id,role) VALUES
 ('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000011','owner'),
 ('20000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000012','owner'),
 ('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000013','operator');
INSERT INTO public.companies (id,organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo,rep_config) VALUES
 ('30000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000011','UI A','CNPJ','00000000000011','Teste','Direção','{"externa":{"texto":"matriz & filial"},"livenessMinConfidence":37,"faceMatchThreshold":42}'),
 ('30000000-0000-4000-8000-000000000012','20000000-0000-4000-8000-000000000012','Empresa B','CNPJ','00000000000012','Teste','Direção','{"versao":1}'),
 ('30000000-0000-4000-8000-000000000013','20000000-0000-4000-8000-000000000011','Empresa C','CNPJ','00000000000013','Teste','Direção','{"versao":1}'),
 ('30000000-0000-4000-8000-000000000014','20000000-0000-4000-8000-000000000011','SQL Null','CNPJ','00000000000014','Teste','Direção',NULL),
 ('30000000-0000-4000-8000-000000000015','20000000-0000-4000-8000-000000000011','JSON Null','CNPJ','00000000000015','Teste','Direção','null'::jsonb),
 ('30000000-0000-4000-8000-000000000016','20000000-0000-4000-8000-000000000011','Grande','CNPJ','00000000000016','Teste','Direção',jsonb_build_object('localizacao',jsonb_build_object('latitude',-23.5,'longitude',-46.6),'externa',repeat('x',20000)));
CREATE TABLE public.ponto_rep_test_marker (token text PRIMARY KEY);
GRANT SELECT ON public.ponto_rep_test_marker TO authenticated;
SQL
docker exec "$db" psql -U postgres -v ON_ERROR_STOP=1 -q -c "INSERT INTO public.ponto_rep_test_marker VALUES ('$suffix')"
test_secret='local-only-synthetic-jwt-secret-0123456789-abcdefghijklmnopqrstuvwxyz'
docker run -d --name "$api" --network "$network" -p 127.0.0.1::3000 \
  -e PGRST_DB_URI='postgres://postgres:synthetic-only@db:5432/postgres' \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_SCHEMAS=public -e PGRST_JWT_SECRET="$test_secret" \
  public.ecr.aws/supabase/postgrest:v16.6 >/dev/null
port="$(docker port "$api" 3000/tcp | sed 's/.*://')"
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$port/" >/dev/null 2>&1; then break; fi
  if [ "$i" = 30 ]; then printf "PostgREST descartável não iniciou.\n" >&2; exit 1; fi
  sleep 1
done
make_token() {
  node --input-type=module - "$1" "$2" "$test_secret" <<'NODE'
import { createHmac } from 'node:crypto';
const [role, sub, secret] = process.argv.slice(2);
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const payload = `${b64({alg:'HS256',typ:'JWT'})}.${b64({role,sub,exp:Math.floor(Date.now()/1000)+600})}`;
process.stdout.write(`${payload}.${createHmac('sha256',secret).update(payload).digest('base64url')}`);
NODE
}
token_a="$(make_token authenticated 10000000-0000-4000-8000-000000000011)"
token_b="$(make_token authenticated 10000000-0000-4000-8000-000000000012)"
token_operator="$(make_token authenticated 10000000-0000-4000-8000-000000000013)"
token_service="$(make_token service_role 10000000-0000-4000-8000-000000000011)"
PONTO_REP_DISPOSABLE_URL="http://127.0.0.1:$port" PONTO_REP_DISPOSABLE_MARKER="$suffix" \
PONTO_REP_DISPOSABLE_TOKEN="$token_a" PONTO_REP_DISPOSABLE_OTHER_TOKEN="$token_b" \
PONTO_REP_DISPOSABLE_OPERATOR_TOKEN="$token_operator" PONTO_REP_DISPOSABLE_SERVICE_TOKEN="$token_service" \
./node_modules/.bin/vitest run src/test/rep-config-save.test.tsx --maxWorkers=2
