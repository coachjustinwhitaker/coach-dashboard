#!/bin/sh
# Tries the database rules (all of them, or the file you name) on a throwaway database on this machine. Needs PostgreSQL installed. Never touches Supabase.
set -e
cd "$(dirname "$0")"; BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chmod 755 "$D"
as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
trap 'as "$BIN/pg_ctl -D $D/db -m immediate stop" >/dev/null 2>&1; rm -rf "$D"' EXIT
as "$BIN/initdb -D $D/db -A trust" >/dev/null
as "$BIN/pg_ctl -D $D/db -o \"-k $D -h ''\" -w start" >/dev/null
for f in ${1:-game_plan.sql error_reports.sql}; do psql -q -h "$D" -U postgres -c "create database t_${f%.sql}"; psql -q -h "$D" -U postgres -d "t_${f%.sql}" -f "$f"; done
echo "Database rules: all good"
