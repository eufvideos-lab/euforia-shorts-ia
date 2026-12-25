#!/bin/bash
# Testa banco.sql num Postgres descartável. Uso: bash teste-banco.sh
set -e
B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); AQUI=$(cd "$(dirname "$0")" && pwd)
cp "$AQUI/banco.sql" "$AQUI/teste-banco.sql" "$D"; EU=""; [ "$(id -u)" = 0 ] && { chown -R postgres "$D"; EU="runuser -u postgres --"; }
cd "$D"; trap '$EU $B/pg_ctl -D $D/d -m immediate stop >/dev/null; rm -rf $D' EXIT
$EU $B/initdb -D d -E UTF8 --locale=C >/dev/null; $EU $B/pg_ctl -D d -o "-k $D -h ''" -l log -w start >/dev/null
for f in banco.sql banco.sql teste-banco.sql; do $EU $B/psql -h "$D" -U postgres -qtA -v ON_ERROR_STOP=1 -f $f; done
