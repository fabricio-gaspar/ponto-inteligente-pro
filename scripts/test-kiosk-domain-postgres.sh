#!/usr/bin/env bash
# Disposable, network-isolated PostgreSQL 17 only. No existing server is touched.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v docker >/dev/null
scratch="$(mktemp -d "${TMPDIR:-/tmp}/ponto-kiosk-domain.XXXXXXXX")"
container_id=''
cleanup() {
  if [ -n "$container_id" ]; then docker rm -f "$container_id" >/dev/null 2>&1 || true; fi
  rm -rf "$scratch"
}
trap cleanup EXIT
container_id="$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust -v "$PWD:/work:ro" postgres:17-bookworm)"
for attempt in {1..40}; do
  # The image starts a temporary socket-only server during initialization.
  # Wait for the final server on loopback before creating the test database.
  if docker exec "$container_id" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  if [ "$attempt" = 40 ]; then echo 'PostgreSQL descartável não iniciou' >&2; exit 1; fi
  sleep 0.25
done
psql_db() { local db="$1"; shift; docker exec -i "$container_id" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }
docker exec "$container_id" createdb -U postgres kiosk_test
docker exec -e DATABASE_URL='postgresql://postgres@/kiosk_test?host=/var/run/postgresql' "$container_id" bash /work/database/postgresql/install.sh
docker exec "$container_id" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d kiosk_test -f /work/database/postgresql/verify.sql
printf '%s\n' 'Instalação limpa e verify.sql aprovados.'

# Pre-existing invalid labels and cross-column collisions must stop the entire
# migration and preserve both legacy values; each case has its own database.
for case_name in reserved suffix long collision; do
  db="kiosk_preflight_${case_name}"
  docker exec "$container_id" createdb -U postgres "$db"
  psql_db "$db" <<'SQL'
CREATE SCHEMA kiosk_private;
CREATE TABLE public.organizations (id uuid PRIMARY KEY, slug text NOT NULL, domain_slug text, status text NOT NULL DEFAULT 'active');
INSERT INTO public.organizations(id,slug,domain_slug) VALUES
 ('10000000-0000-0000-0000-000000000001','first',NULL),
 ('10000000-0000-0000-0000-000000000002','second',NULL);
SQL
  case "$case_name" in
    reserved) psql_db "$db" -c "UPDATE organizations SET domain_slug='master' WHERE slug='first'" ;;
    suffix) psql_db "$db" -c "UPDATE organizations SET slug='first-quiosque' WHERE slug='first'" ;;
    long) psql_db "$db" -c "UPDATE organizations SET domain_slug=repeat('a',55) WHERE slug='first'" ;;
    collision) psql_db "$db" -c "UPDATE organizations SET domain_slug='second' WHERE slug='first'" ;;
  esac
  if docker exec "$container_id" psql -X -q -v ON_ERROR_STOP=1 --single-transaction -U postgres -d "$db" -f /work/supabase/migrations/20270106000000_kiosk_public_domain_pairing.sql >"$scratch/preflight" 2>&1; then
    echo "Migração aceitou caso legado inválido: $case_name" >&2; exit 1
  fi
  if [ "$case_name" = collision ]; then expected='Colisão de domínio'; else expected='Domínios existentes inválidos ou reservados'; fi
  if ! grep -q "$expected" "$scratch/preflight"; then cat "$scratch/preflight" >&2; exit 1; fi
  psql_db "$db" <<SQL
DO \$\$ BEGIN
 IF (SELECT count(*) FROM organizations) <> 2 OR to_regclass('kiosk_private.organization_domain_names') IS NOT NULL THEN
   RAISE EXCEPTION 'Migração falha modificou dados ou criou objetos';
 END IF;
 IF '$case_name' = 'reserved' AND NOT EXISTS (SELECT FROM organizations WHERE slug='first' AND domain_slug='master') THEN RAISE EXCEPTION 'Valor legado foi alterado'; END IF;
 IF '$case_name' = 'suffix' AND NOT EXISTS (SELECT FROM organizations WHERE slug='first-quiosque') THEN RAISE EXCEPTION 'Valor legado foi alterado'; END IF;
 IF '$case_name' = 'long' AND NOT EXISTS (SELECT FROM organizations WHERE slug='first' AND domain_slug=repeat('a',55)) THEN RAISE EXCEPTION 'Valor legado foi alterado'; END IF;
 IF '$case_name' = 'collision' AND NOT EXISTS (SELECT FROM organizations WHERE slug='first' AND domain_slug='second') THEN RAISE EXCEPTION 'Colisão legada foi alterada'; END IF;
END \$\$;
SQL
done
printf '%s\n' 'Migração falha explicitamente em dados legados inválidos e colisão, sem alterá-los.'

psql_db kiosk_test <<'SQL'
INSERT INTO auth.users(id,email) VALUES ('10000000-0000-4000-8000-000000000001','synthetic@example.test');
INSERT INTO public.organizations(id,nome,slug,status) VALUES
 ('20000000-0000-4000-8000-000000000001','Teste A','race-a','ATIVA'),
 ('20000000-0000-4000-8000-000000000002','Teste B','race-b','ATIVA');
INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','owner');
INSERT INTO public.companies(id,organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo) VALUES
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Teste','CNPJ','00000000000001','Teste','Direção');
SELECT public.create_kiosk_pairing('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Teste',repeat('a',64),'10000000-0000-4000-8000-000000000001');
SQL
# Both sessions take an old REPEATABLE READ snapshot before competing for the
# same identifier across the two columns. Only one can commit.
(psql_db kiosk_test >"$scratch/domain-a" 2>&1 <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM public.organizations;
SELECT pg_sleep(0.3);
UPDATE public.organizations SET domain_slug='race-shared' WHERE slug='race-a';
SELECT pg_sleep(1);
COMMIT;
SQL
) & a=$!
(psql_db kiosk_test >"$scratch/domain-b" 2>&1 <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM public.organizations;
SELECT pg_sleep(0.6);
UPDATE public.organizations SET slug='race-shared' WHERE slug='race-b';
COMMIT;
SQL
) & b=$!
set +e; wait "$a"; status_a=$?; wait "$b"; status_b=$?; set -e
if [ "$status_a" != 0 ] || [ "$status_b" = 0 ]; then cat "$scratch/domain-a" "$scratch/domain-b" >&2; exit 1; fi
if ! grep -Eq 'duplicate key|serialization|duplic' "$scratch/domain-b"; then cat "$scratch/domain-b" >&2; exit 1; fi
psql_db kiosk_test <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM kiosk_private.organization_domain_names WHERE name='race-shared') <> 1 THEN RAISE EXCEPTION 'Colisão concorrente'; END IF;
END $$;
SQL
# Real pairing implementation: concurrent claims for the same code, one succeeds.
(psql_db kiosk_test >"$scratch/pair-a" 2>&1 <<'SQL'
BEGIN;
SELECT public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('b',64),'race-shared');
SELECT pg_sleep(1);
COMMIT;
SQL
) & a=$!
(psql_db kiosk_test >"$scratch/pair-b" 2>&1 <<'SQL'
SELECT pg_sleep(0.2);
SELECT public.claim_kiosk_pairing_for_tenant(repeat('a',64),repeat('c',64),'race-a');
SQL
) & b=$!
set +e; wait "$a"; status_a=$?; wait "$b"; status_b=$?; set -e
if [ "$status_a" != 0 ] || [ "$status_b" = 0 ] || ! grep -q 'Código inválido ou expirado' "$scratch/pair-b"; then cat "$scratch/pair-a" "$scratch/pair-b" >&2; exit 1; fi
psql_db kiosk_test <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM public.kiosk_devices WHERE organization_id='20000000-0000-4000-8000-000000000001') <> 1
 OR NOT EXISTS (SELECT FROM kiosk_private.pairings WHERE code_hash=repeat('a',64) AND consumed_at IS NOT NULL AND device_id IS NOT NULL)
 THEN RAISE EXCEPTION 'Código consumido incorretamente em concorrência'; END IF;
END $$;
SQL
printf '%s\n' 'Concorrência de domínio e de consumo único aprovada em PostgreSQL 17.'

psql_db kiosk_test <<'SQL'
SELECT public.create_numeric_kiosk_pairing(
 '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001',
 'Numérico concorrente', '01234567', '10000000-0000-4000-8000-000000000001');
SQL
(psql_db kiosk_test -At >"$scratch/numeric-a" 2>&1 <<'SQL'
BEGIN;
SELECT public.claim_numeric_kiosk_pairing_for_tenant('01234567',repeat('d',64),'race-a')->>'status';
SELECT pg_sleep(1);
COMMIT;
SQL
) & a=$!
(psql_db kiosk_test -At >"$scratch/numeric-b" 2>&1 <<'SQL'
SELECT pg_sleep(0.2);
SELECT public.claim_numeric_kiosk_pairing_for_tenant('01234567',repeat('e',64),'race-shared')->>'status';
SQL
) & b=$!
set +e; wait "$a"; status_a=$?; wait "$b"; status_b=$?; set -e
if [ "$status_a" != 0 ] || [ "$status_b" != 0 ] || ! grep -qx 'paired' "$scratch/numeric-a" || ! grep -qx 'invalid' "$scratch/numeric-b"; then
  cat "$scratch/numeric-a" "$scratch/numeric-b" >&2; exit 1
fi
psql_db kiosk_test <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM public.kiosk_devices WHERE name='Numérico concorrente') <> 1 THEN
   RAISE EXCEPTION 'Código numérico consumido mais de uma vez';
 END IF;
END $$;
DELETE FROM kiosk_private.numeric_pairing_attempts WHERE organization_id='20000000-0000-4000-8000-000000000001';
SQL

# Concurrent requests across both aliases share one per-organization window.
pids=()
for i in {1..8}; do
  if (( i % 2 )); then slug='race-a'; else slug='race-shared'; fi
  (psql_db kiosk_test -Atc "SELECT public.claim_numeric_kiosk_pairing_for_tenant('00000000',repeat('f',64),'$slug')->>'status'" >"$scratch/attempt-$i" 2>&1) &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
invalid_count=$(grep -l '^invalid$' "$scratch"/attempt-* | wc -l)
limited_count=$(grep -l '^limited$' "$scratch"/attempt-* | wc -l)
if [ "$invalid_count" -ne 5 ] || [ "$limited_count" -ne 3 ]; then
  cat "$scratch"/attempt-* >&2; exit 1
fi
printf '%s\n' 'Código numérico de uso único e limite concorrente aprovados em PostgreSQL 17.'
