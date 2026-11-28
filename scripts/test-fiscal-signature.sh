#!/bin/sh
# Test-only CA and ephemeral signing identity. Never access production credentials.
set -eu
script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 1 -subj /CN=QA-CA 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -keyout signer.key -out signer.csr -subj /CN=QA-REP 2>/dev/null
openssl x509 -req -in signer.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out signer.pem -days 1 2>/dev/null
printf 'TESTE\r\n' > arquivo.txt
sh "$script_dir/assinar-fiscal.sh" arquivo.txt signer.pem signer.key ca.pem ca.pem
test -s arquivo.txt.p7s
printf 'alterado\r\n' > arquivo.txt
if openssl cms -verify -binary -cades -inform DER -in arquivo.txt.p7s -content arquivo.txt -CAfile ca.pem -out /dev/null 2>/dev/null; then
  echo 'Verificação aceitou bytes alterados.' >&2; exit 1
fi
