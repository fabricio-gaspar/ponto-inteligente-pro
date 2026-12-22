#!/usr/bin/env bash
set -euo pipefail

# Executa somente em um contêiner descartável, sem rede ou volumes de produção.
if [[ $# -ne 4 ]]; then
  echo "Uso: $0 backup.dump backup.dump.sha256 imagem-local roles.sql" >&2
  exit 2
fi
backup="$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")"
checksum="$2"
image="$3"
roles_file="$4"
[[ -f "$backup" && -f "$checksum" && -f "$roles_file" ]] || { echo "Arquivo ausente." >&2; exit 2; }
[[ "$backup" != *,* ]] || { echo "Caminho do backup não pode conter vírgula." >&2; exit 2; }
expected="$(awk 'NR == 1 { print $1 }' "$checksum")"
if command -v sha256sum >/dev/null; then
  actual="$(sha256sum "$backup" | awk '{print $1}')"
else
  actual="$(shasum -a 256 "$backup" | awk '{print $1}')"
fi
[[ "$expected" =~ ^[[:xdigit:]]{64}$ && "$actual" == "$expected" ]] || { echo "Checksum inválido." >&2; exit 1; }
docker image inspect "$image" >/dev/null
roles="$(cat "$roles_file")"
[[ -n "$roles" ]] || { echo "Arquivo de papéis vazio." >&2; exit 2; }

docker run --rm -i --pull=never --network none --read-only --memory 2g --cpus 1 \
  --tmpfs /tmp:rw,size=2g,mode=1777 \
  --mount "type=bind,source=$backup,target=/restore.dump,readonly" \
  -e "RESTORE_ROLES=$roles" --entrypoint bash "$image" -s <<'CONTAINER'
set -euo pipefail
export PGHOST=/tmp PGPORT=5432 PGUSER=postgres
gosu postgres initdb -D /tmp/pg --auth=trust --no-locale --encoding=UTF8 >/tmp/init.log 2>&1
gosu postgres pg_ctl -D /tmp/pg -l /tmp/server.log -o "-c listen_addresses='' -c unix_socket_directories=/tmp" -w start >/dev/null 2>&1
trap 'gosu postgres pg_ctl -D /tmp/pg -m fast -w stop >/dev/null 2>&1 || true' EXIT
if ! printf '%s\n' "$RESTORE_ROLES" | psql -Xq -v ON_ERROR_STOP=1 -d postgres >/tmp/roles.log 2>&1; then
  echo "Falha ao preparar papéis no ambiente descartável." >&2
  exit 1
fi
if ! pg_restore --exit-on-error --dbname=postgres /restore.dump >/tmp/restore.log 2>&1; then
  echo "Falha na restauração. O conteúdo do log foi descartado com o contêiner." >&2
  exit 1
fi
psql -XAt -v ON_ERROR_STOP=1 -d postgres -c "
  SELECT 'tabelas='||count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema');
  SELECT 'rls_public='||count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity;
  SELECT 'politicas='||count(*) FROM pg_policies;
  SELECT 'funcoes_public='||count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public';
"
echo "Restauração concluída no ambiente descartável."
CONTAINER
