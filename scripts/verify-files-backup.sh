#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 3 ]]; then
  echo "Uso: $0 arquivos.tar.gz arquivos.tar.gz.sha256 imagem-postgres-local" >&2
  exit 2
fi
archive="$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")"
[[ -f "$archive" && -f "$2" && "$archive" != *,* ]] || { echo "Entrada inválida." >&2; exit 2; }
expected=$(awk 'NR == 1 {print $1}' "$2")
if command -v sha256sum >/dev/null; then
  actual=$(sha256sum "$archive" | awk '{print $1}')
else
  actual=$(shasum -a 256 "$archive" | awk '{print $1}')
fi
[[ "$expected" =~ ^[[:xdigit:]]{64}$ && "$actual" == "$expected" ]] || { echo "Checksum inválido." >&2; exit 1; }
docker run --rm -i --pull=never --network none --read-only --memory 2g --cpus 1 \
  --tmpfs /tmp:rw,size=2g,mode=1777 --mount "type=bind,source=$archive,target=/backup.tar.gz,readonly" \
  --entrypoint bash "$3" -s <<'CONTAINER'
set -euo pipefail
tar -tzf /backup.tar.gz >/tmp/list
while IFS= read -r name; do
  case "$name" in /*|../*|*/../*|*/..) echo "Caminho inválido no arquivo." >&2; exit 1;; esac
done </tmp/list
mkdir /tmp/restore
tar -xzf /backup.tar.gz -C /tmp/restore
for item in .env docker-compose.yml docker-compose.ponto.yml volumes/api volumes/functions volumes/storage; do
  [[ -e "/tmp/restore/$item" ]] || { echo "Componente esperado ausente." >&2; exit 1; }
done
count=0
while IFS= read -r name; do
  if [[ -L "/tmp/restore/$name" ]]; then
    echo "Link simbólico exige revisão específica." >&2
    exit 1
  fi
  if [[ -f "/tmp/restore/$name" ]]; then
    original=$(tar -xOzf /backup.tar.gz "$name" | sha256sum)
    restored=$(sha256sum "/tmp/restore/$name" | awk '{print $1}')
    [[ "${original%% *}" == "$restored" ]] || { echo "Conteúdo divergente." >&2; exit 1; }
    count=$((count + 1))
  fi
done </tmp/list
echo "Restauração de arquivos validada: $count arquivos."
CONTAINER
