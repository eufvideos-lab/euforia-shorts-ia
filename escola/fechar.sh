#!/bin/bash
# Cifra escola/aulas/escola.json em escola/aulas.pgp, para o servidor baixar sem expor as aulas (o repositório é público).
# A chave fica só no fluxo "Escola | Atualizar banco e aulas (V1)" do n8n. Uso: CHAVE=... bash escola/fechar.sh
set -e
cd "$(dirname "$0")"
gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --cipher-algo AES256 --symmetric --armor -o aulas.pgp aulas/escola.json 3<<<"$CHAVE"
