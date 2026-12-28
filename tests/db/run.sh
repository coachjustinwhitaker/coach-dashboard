#!/bin/sh
# Tries the game plan rules on a throwaway database on this machine. Needs PostgreSQL installed. Never touches Supabase.
set -e
cd "$(dirname "$0")"; BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chmod 755 "$D"
as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
trap 'as "$BIN/pg_ctl -D $D/db -m immediate stop" >/dev/null 2>&1; rm -rf "$D"' EXIT
as "$BIN/initdb -D $D/db -A trust" >/dev/null
as "$BIN/pg_ctl -D $D/db -o \"-k $D -h ''\" -w start" >/dev/null
psql -q -h "$D" -U postgres -f game_plan.sql
echo "Game plan rules: all good"
