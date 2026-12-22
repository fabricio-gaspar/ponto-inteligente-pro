#!/bin/sh
set -eu
umask 077
destination=/root/ponto-sistema-wfd-backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
database="$destination/ponto_lovable-$stamp.dump"
files="$destination/ponto_arquivos-config-$stamp.tar.gz"
database_tmp="$destination/.ponto_lovable-$stamp.pending"
files_tmp="$destination/.ponto_arquivos-config-$stamp.pending"
test ! -e "$database"
test ! -e "$files"
trap 'rm -f "$database_tmp" "$files_tmp"' EXIT HUP INT TERM
docker exec ponto-supabase-db pg_dump -U supabase_admin -d ponto_lovable --format=custom > "$database_tmp"
test -s "$database_tmp"
docker exec -i ponto-supabase-db pg_restore --list < "$database_tmp" > /dev/null
tar -C /opt/ponto-sistema-wfd -czf "$files_tmp" .env docker-compose.yml docker-compose.ponto.yml volumes/api volumes/functions volumes/storage
tar -tzf "$files_tmp" > /dev/null
/opt/ponto-sistema-wfd/bin/backup-operations "$stamp"
mv "$database_tmp" "$database"
mv "$files_tmp" "$files"
sha256sum "$database" > "$database.sha256"
sha256sum "$files" > "$files.sha256"
echo "Backup de banco, arquivos e configuracao criado: $stamp"
