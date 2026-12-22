#!/bin/bash
set -euo pipefail
directory=/root/ponto-sistema-wfd-backups
read -r action name extra <<< "${SSH_ORIGINAL_COMMAND:-}"
[[ -z "${extra:-}" ]] || exit 1
if [[ "$action" == list && -z "${name:-}" ]]; then
  find "$directory" -maxdepth 1 -type f -name 'ponto_lovable-????????T??????Z.dump' -printf '%f\n' | sort | tail -1
  exit
fi
[[ "${name:-}" =~ ^(ponto_lovable-[0-9]{8}T[0-9]{6}Z\.dump|ponto_(arquivos-config|operacao)-[0-9]{8}T[0-9]{6}Z\.tar\.gz)$ ]] || exit 1
file="$directory/$name"
[[ -f "$file" && ! -L "$file" && -f "$file.sha256" ]] || exit 1
sha256sum --check --status "$file.sha256"
case "$action" in
  checksum) sha256sum "$file" | cut -d' ' -f1 ;;
  stream) cat -- "$file" ;;
  *) exit 1 ;;
esac
