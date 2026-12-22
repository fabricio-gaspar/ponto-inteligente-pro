#!/bin/bash
set -euo pipefail
# Instalação inicial controlada. Aborta se o host já tiver outra configuração.
[[ "${1:-}" == "--install" && "$(id -u)" == 0 ]] || { echo "Uso: sudo $0 --install" >&2; exit 2; }
source_dir="$(cd "$(dirname "$0")" && pwd -P)"
health=/usr/local/sbin/wfponto-healthcheck
status=/usr/local/sbin/wfponto-status
targets=/etc/wfponto/health-targets
[[ -f "$health" && ! -e "$status" && ! -e "$targets" ]] || { echo "Estado do host diferente do esperado." >&2; exit 1; }
[[ "$(sha256sum "$health" | awk '{print $1}')" == 7f9213cc11dabb12db263a0bec93834d0c4c4f40490fe62180f65997db3d8bd8 ]] || {
  echo "Monitoramento existente mudou. Revisão necessária." >&2; exit 1;
}
bash -n "$source_dir/wfponto-healthcheck.sh"
bash -n "$source_dir/wfponto-status.sh"
WF_PONTO_HEALTH_TARGETS="$source_dir/health-targets.example" bash "$source_dir/wfponto-healthcheck.sh"
backup=$(mktemp -d /opt/ponto-sistema-wfd/deployments/monitoramento-XXXXXXXX)
chmod 700 "$backup"
cp -p "$health" "$backup/wfponto-healthcheck.before"
rollback=0
replace_health() {
  local temporary
  temporary=$(mktemp /usr/local/sbin/.wfponto-healthcheck.XXXXXX)
  install -m 0755 "$1" "$temporary"
  mv -f "$temporary" "$health"
}
restore() {
  if [[ "$rollback" == 1 ]]; then
    replace_health "$backup/wfponto-healthcheck.before"
    rm -f "$status" "$targets"
    echo "Monitoramento anterior restaurado." >&2
  fi
}
trap restore EXIT
rollback=1
mkdir -p /etc/wfponto
install -m 0644 "$source_dir/health-targets.example" "$targets"
install -m 0755 "$source_dir/wfponto-status.sh" "$status"
replace_health "$source_dir/wfponto-healthcheck.sh"
systemctl start wfponto-health.service
"$status"
rollback=0
echo "Monitoramento instalado. Cópia anterior em $backup"
