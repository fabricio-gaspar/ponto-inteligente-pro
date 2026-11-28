#!/bin/sh
# OpenSSL 3. Supply the issuing CA chain and trusted roots as PEM files.
set -eu
if [ "$#" -ne 5 ]; then
  echo 'Uso: sh scripts/assinar-fiscal.sh arquivo.txt certificado.pem chave.pem intermediarias.pem raizes.pem' >&2
  exit 2
fi
arquivo=$1
destino=$arquivo.p7s
test ! -e "$destino" || { echo 'A assinatura de destino já existe.' >&2; exit 1; }
assinatura=$(mktemp "$destino.XXXXXX")
trap 'rm -f "$assinatura"' EXIT
openssl cms -sign -binary -cades -nosmimecap -md sha256 -outform DER \
  -in "$arquivo" -signer "$2" -inkey "$3" -certfile "$4" -out "$assinatura"
openssl cms -verify -binary -cades -inform DER -in "$assinatura" -content "$arquivo" \
  -CAfile "$5" -no-CApath -no-CAstore -purpose any -out /dev/null
ln "$assinatura" "$destino"
