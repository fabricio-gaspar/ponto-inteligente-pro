#!/bin/bash
set -u
failed=0
echo "=== Serviços e timers ==="
for unit in wfponto-health.service ponto-wfd-backup.service ponto-master-jobs.service ponto-asaas-worker.service; do
  result=$(systemctl show "$unit" -p Result --value 2>/dev/null) || result=indisponivel
  status=$(systemctl show "$unit" -p ExecMainStatus --value 2>/dev/null) || status=indisponivel
  echo "$unit resultado=$result saída=$status"
  [[ "$result" == success && "$status" == 0 ]] || failed=1
done
for timer in wfponto-health.timer ponto-wfd-backup.timer ponto-master-jobs.timer ponto-asaas-worker.timer; do
  state=$(systemctl is-active "$timer" 2>/dev/null) || true
  echo "$timer $state"
  [[ "$state" == active ]] || failed=1
done
echo "=== Contêineres ==="
for container in ponto-supabase-db ponto-supabase-auth ponto-supabase-functions ponto-supabase-storage ponto-supabase-gateway ponto-wfd-uniface-1; do
  state=$(docker inspect --format '{{.State.Status}}' "$container" 2>/dev/null) || state=indisponivel
  echo "$container $state"
  [[ "$state" == running ]] || failed=1
done
echo "=== Backup ==="
backup=$(find /root/ponto-sistema-wfd-backups -maxdepth 1 -type f -name 'ponto_lovable-????????T??????Z.dump' -print 2>/dev/null | sort | tail -1)
if [[ -z "$backup" || ! -f "$backup.sha256" ]]; then
  echo "Backup recente ou checksum indisponível."
  failed=1
else
  age=$(( $(date +%s) - $(stat -c %Y "$backup") ))
  if [[ "$age" -ge 0 && "$age" -le 129600 ]] && sha256sum --check --status "$backup.sha256"; then
    echo "Backup de banco com checksum válido, idade $((age / 3600))h."
  else
    echo "Backup de banco vencido ou checksum inválido."
    failed=1
  fi
fi
echo "=== HTTPS ==="
if ! /usr/local/sbin/wfponto-healthcheck; then failed=1; fi
exit "$failed"
