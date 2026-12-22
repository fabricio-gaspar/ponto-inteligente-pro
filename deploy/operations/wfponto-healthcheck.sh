#!/bin/bash
set -u
targets="${WF_PONTO_HEALTH_TARGETS:-/etc/wfponto/health-targets}"
if [[ ! -r "$targets" ]]; then
  echo "Lista de endereços indisponível." >&2
  exit 1
fi
failed=0
checked=0
while IFS= read -r target || [[ -n "$target" ]]; do
  [[ -z "$target" || "$target" == "#"* ]] && continue
  if [[ ! "$target" =~ ^https://[a-zA-Z0-9.-]+/?$ ]]; then
    echo "Endereço inválido na lista." >&2
    failed=1
    continue
  fi
  checked=$((checked + 1))
  if status=$(curl --silent --show-error --proto '=https' --max-time 20 --output /dev/null --write-out '%{http_code}' "$target"); then
    if [[ "$status" =~ ^2[0-9][0-9]$ ]]; then
      echo "$target OK ($status)"
    else
      echo "$target FALHOU ($status)" >&2
      failed=1
    fi
  else
    echo "$target FALHOU (conexão ou TLS)" >&2
    failed=1
  fi
done < "$targets"
if [[ "$checked" -eq 0 ]]; then
  echo "Nenhum endereço verificado." >&2
  exit 1
fi
exit "$failed"
