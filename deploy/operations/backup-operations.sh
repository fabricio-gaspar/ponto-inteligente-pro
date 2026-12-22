#!/bin/sh
set -eu
umask 077
stamp=${1:?Informe a identificação do backup}
case "$stamp" in
  ????????T??????Z) ;;
  *) exit 1 ;;
esac
case "$stamp" in *[!0-9TZ]*) exit 1 ;; esac
destination=/root/ponto-sistema-wfd-backups
archive="$destination/ponto_operacao-$stamp.tar.gz"
temporary="$destination/.ponto_operacao-$stamp.pending"
work=$(mktemp -d)
inventory="$work/docker-images.txt"
trap 'rm -f "$temporary" "$inventory"; rmdir "$work"' EXIT HUP INT TERM
test ! -e "$archive"
release=$(readlink -f /var/www/wfponto/current)
case "$release" in /var/www/wfponto/releases/*) ;; *) exit 1 ;; esac
test -f "$release/dist/index.html"
docker ps --format '{{.Names}} {{.Image}}' | grep -E '^(ponto-supabase-|ponto-wfd-uniface-)' > "$inventory"
test -s "$inventory"
tar -C / -czf "$temporary" \
  etc/nginx/conf.d/wfponto.conf etc/wfponto \
  etc/systemd/system/wfponto-health.service etc/systemd/system/wfponto-health.timer \
  etc/systemd/system/ponto-wfd-backup.service etc/systemd/system/ponto-wfd-backup.timer \
  etc/systemd/system/ponto-master-jobs.service etc/systemd/system/ponto-master-jobs.timer \
  etc/systemd/system/ponto-asaas-worker.service etc/systemd/system/ponto-asaas-worker.timer \
  usr/local/sbin/wfponto-healthcheck usr/local/sbin/wfponto-status \
  usr/local/libexec/wfdigital-ponto/run-master-workers.py \
  usr/local/libexec/wfdigital-ponto/wfponto-offsite-read \
  opt/ponto-sistema-wfd/bin/backup-database opt/ponto-sistema-wfd/bin/backup-operations \
  etc/wfdigital/ponto-master-jobs.env \
  etc/letsencrypt/live/wfponto-wildcard etc/letsencrypt/archive/wfponto-wildcard \
  etc/letsencrypt/renewal/wfponto-wildcard.conf etc/letsencrypt/credentials/wfponto-cloudflare.ini \
  etc/letsencrypt/live/ponto.wfdigital.com.br etc/letsencrypt/archive/ponto.wfdigital.com.br \
  etc/letsencrypt/renewal/ponto.wfdigital.com.br.conf etc/letsencrypt/renewal-hooks/deploy/ponto-wfdigital \
  var/www/wfponto/current "${release#/}" -C "$work" docker-images.txt
tar -tzf "$temporary" > /dev/null
mv "$temporary" "$archive"
sha256sum "$archive" > "$archive.sha256"
echo "Backup operacional criado: $stamp"
