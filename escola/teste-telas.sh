#!/bin/bash
# Abre a escola de verdade (telas + banco descartável) e testa no computador e no celular. Uso: bash escola/teste-telas.sh [pasta dos prints]
set -e
B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); export D=$(mktemp -d); export AQUI=$(cd "$(dirname "$0")" && pwd); export PRINTS=${1:-$D}
cp "$AQUI/banco.sql" "$D"; EU=""; [ "$(id -u)" = 0 ] && { chown -R postgres "$D"; EU="runuser -u postgres --"; }
trap 'cd /; $EU $B/pg_ctl -D $D/d -m immediate stop >/dev/null; rm -rf $D' EXIT
cd "$D"; $EU $B/initdb -D d -E UTF8 --locale=C >/dev/null; $EU $B/pg_ctl -D d -o "-k $D -h ''" -l log -w start >/dev/null
cd "$AQUI"; node teste-telas.js
