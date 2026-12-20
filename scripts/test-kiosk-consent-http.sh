#!/usr/bin/env bash
set -euo pipefail

# Entire stack and its credentials are disposable and contain synthetic data only.
task_id="codex-kiosk-http-$$"
task_tmp="$(mktemp -d)"
cleanup() {
  docker rm -f "${task_id}-edge" "${task_id}-proxy" "${task_id}-rest" "${task_id}-db" >/dev/null 2>&1 || true
  docker network rm "$task_id" >/dev/null 2>&1 || true
  rm -f "$task_tmp/nginx.conf"
  rmdir "$task_tmp" 2>/dev/null || true
}
trap cleanup EXIT
docker network create "$task_id" >/dev/null
docker run -d --rm --name "${task_id}-db" --network "$task_id" --network-alias pg -e POSTGRES_HOST_AUTH_METHOD=trust -v "$PWD:/workspace:ro" postgres:17-bookworm >/dev/null
for attempt in {1..30}; do if docker exec "${task_id}-db" pg_isready -U postgres >/dev/null 2>&1; then break; fi; sleep 1; done
docker exec "${task_id}-db" createdb -U postgres ponto_test
docker exec -e DATABASE_URL=postgresql://postgres@127.0.0.1/ponto_test "${task_id}-db" bash /workspace/database/postgresql/install.sh >/dev/null
docker exec -i "${task_id}-db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d ponto_test <<'SQL'
INSERT INTO auth.users(id,email) VALUES ('10000000-0000-4000-8000-000000000001','owner@example.invalid');
INSERT INTO public.organizations(id,nome,slug) VALUES ('20000000-0000-4000-8000-000000000001','Empresa QA','qa');
INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','owner');
INSERT INTO public.organization_subscriptions(organization_id,plan,status,employee_limit) VALUES ('20000000-0000-4000-8000-000000000001','trial','trialing',50);
INSERT INTO public.companies(id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo,organization_id) VALUES ('40000000-0000-4000-8000-000000000001','Empresa QA','CNPJ','00000000000001','QA','QA','20000000-0000-4000-8000-000000000001');
INSERT INTO public.schedules(id,numero,descricao,tipo,empresa_id,config,organization_id) VALUES ('70000000-0000-4000-8000-000000000001','1','Teste','SEMANAL','40000000-0000-4000-8000-000000000001','{}','20000000-0000-4000-8000-000000000001');
INSERT INTO public.employees(id,nome,cpf,matricula,numero_identificador,empresa_id,horario_id,organization_id,ativo,portal_nivel) VALUES ('30000000-0000-4000-8000-000000000001','Funcionário fictício','00000000000','9001','9001','40000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',true,'nenhum');
INSERT INTO public.employee_portal_credentials(employee_id,organization_id,password_hash,must_change_password) VALUES ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',extensions.crypt('senha-sintetica-123',extensions.gen_salt('bf',10)),true);
SQL
task_jwt_secret='synthetic-local-test-secret-for-postgrest-only'
task_jwt_secret="$task_jwt_secret" task_jwt="$(task_jwt_secret="$task_jwt_secret" node --input-type=module -e "import {createHmac} from 'node:crypto'; const e=x=>Buffer.from(JSON.stringify(x)).toString('base64url'); const p=e({alg:'HS256',typ:'JWT'})+'.'+e({role:'service_role',exp:Math.floor(Date.now()/1000)+3600}); process.stdout.write(p+'.'+createHmac('sha256',process.env.task_jwt_secret).update(p).digest('base64url'))")"
docker run -d --rm --name "${task_id}-rest" --network "$task_id" --network-alias rest -e PGRST_DB_URI=postgres://postgres@pg:5432/ponto_test -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$task_jwt_secret" public.ecr.aws/supabase/postgrest:v16.6 >/dev/null
cat > "$task_tmp/nginx.conf" <<'NGINX'
events {}
http { server { listen 8080; location /rest/v1/ { proxy_pass http://rest:3000/; } } }
NGINX
docker run -d --rm --name "${task_id}-proxy" --network "$task_id" --network-alias proxy -v "$task_tmp/nginx.conf:/etc/nginx/nginx.conf:ro" nginx:stable-alpine >/dev/null
docker run -d --rm --name "${task_id}-edge" --network "$task_id" -p 127.0.0.1::9000 -e SUPABASE_URL=http://proxy:8080 -e SUPABASE_SERVICE_ROLE_KEY="$task_jwt" -v "$PWD/supabase/functions:/workspace:ro" public.ecr.aws/supabase/edge-runtime:v1.79.5 start --main-service /workspace/employee-portal >/dev/null
port="$(docker port "${task_id}-edge" 9000/tcp | sed 's/.*://')"
for attempt in {1..40}; do if curl -s -o /dev/null "http://127.0.0.1:$port/"; then break; fi; sleep 1; done
PONTO_TEST_DISPOSABLE=1 PONTO_TEST_HTTP_URL="http://127.0.0.1:$port/" node scripts/test-kiosk-consent-http.mjs
task_result="$(docker exec "${task_id}-db" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d ponto_test -c "SELECT e.facial_enabled AND (SELECT count(*) FROM public.biometric_consents c WHERE c.employee_id=e.id)=1 AND (SELECT count(*) FROM public.audit_logs a WHERE a.entity_id=e.id::text AND a.action='EMPLOYEE_BIOMETRIC_CONSENT_SIGNED')=1 AND (SELECT count(*) FROM public.employee_portal_sessions s WHERE s.employee_id=e.id AND s.session_scope='kiosk_biometric' AND s.revoked_at IS NOT NULL)=1 FROM public.employees e WHERE e.id='30000000-0000-4000-8000-000000000001';")"
if [ "$task_result" != 't' ]; then printf 'Falha na verificação da auditoria sintética.\n' >&2; exit 1; fi
printf 'Dados sintéticos e auditoria conferidos.\n'
