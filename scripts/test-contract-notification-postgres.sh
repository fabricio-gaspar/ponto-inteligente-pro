#!/usr/bin/env bash
set -euo pipefail
container="codex-contract-notify-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -v "$PWD:/workspace:ro" postgres:17-bookworm >/dev/null
for attempt in {1..30}; do if docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then break; fi; sleep 1; done
docker exec "$container" createdb -U postgres contract_test
docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d contract_test <<'SQL'
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA master_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE public.organizations(id uuid PRIMARY KEY);
CREATE TABLE public.organization_memberships(organization_id uuid,user_id uuid,ativo boolean,role text);
CREATE TABLE master_private.contracts(id uuid PRIMARY KEY,organization_id uuid);
CREATE TABLE master_private.contract_versions(id uuid PRIMARY KEY,contract_id uuid,status text);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001','synthetic@example.invalid',now());
INSERT INTO public.organizations VALUES ('10000000-0000-0000-0000-000000000001');
INSERT INTO public.organization_memberships VALUES ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',true,'admin');
INSERT INTO master_private.contracts VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
INSERT INTO master_private.contract_versions VALUES ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','offered');
SQL
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d contract_test -f /workspace/supabase/migrations/20270102000000_contract_notification_queue.sql -f /workspace/supabase/migrations/20270103000000_contract_notification_smtp.sql
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d contract_test -c "SELECT master_private.enqueue_contract_notification('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001');" >/dev/null
docker exec "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d contract_test -c "BEGIN; SELECT id FROM master_private.contract_notification_queue FOR UPDATE; SELECT pg_sleep(5); COMMIT;" >/dev/null &
lock_pid=$!
locked=false
for attempt in {1..30}; do
  waiting="$(docker exec "$container" psql -XqAt -U postgres -d contract_test -c "SELECT count(*) FROM pg_stat_activity WHERE datname='contract_test' AND wait_event='PgSleep';")"
  if [ "$waiting" = '1' ]; then locked=true; break; fi
  sleep 0.1
done
if [ "$locked" != true ]; then printf 'Não foi possível confirmar o bloqueio concorrente.\n' >&2; exit 1; fi
result="$(docker exec "$container" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d contract_test -c "SELECT public.contract_notification_claim()->>'empty';")"
if [ "$result" != true ]; then printf 'Reserva concorrente não respeitou o bloqueio.\n' >&2; exit 1; fi
wait "$lock_pid"
result="$(docker exec "$container" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d contract_test -c "SELECT (public.contract_notification_claim()->>'id') IS NOT NULL;")"
if [ "$result" != t ]; then printf 'Reserva após liberação falhou.\n' >&2; exit 1; fi
printf 'PostgreSQL 17: reserva concorrente e recuperação validadas com dados sintéticos.\n'
