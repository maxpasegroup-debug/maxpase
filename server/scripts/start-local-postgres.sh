#!/bin/sh
set -eu
umask 077
bin=${NICEJOBS_PG_BIN:-"$PWD/.local/pg-tools/bin"}
if [ ! -x "$bin/pg_ctl" ] && command -v pg_ctl >/dev/null; then bin=$(dirname "$(command -v pg_ctl)"); fi
root=${NICEJOBS_PG_ROOT:-"$PWD/.local/postgres"}
port=${NICEJOBS_PG_PORT:-55433}
mkdir -p "$root"
# The frontend and API can start together. Release the lock when this script exits.
if command -v flock >/dev/null; then
  exec 9>"$root/start.lock"
  flock -x 9
fi
if [ ! -s "$root/data/PG_VERSION" ]; then
  [ -x "$bin/initdb" ] || { echo "Set NICEJOBS_PG_BIN to your PostgreSQL binary directory." >&2; exit 1; }
  if [ ! -s "$root/password" ]; then openssl rand -hex 32 > "$root/password"; fi
  "$bin/initdb" -D "$root/data" -U nicejobs -A scram-sha-256 --pwfile="$root/password" --locale=C --encoding=UTF8 >/dev/null
fi
if ! "$bin/pg_ctl" -D "$root/data" status >/dev/null; then
  "$bin/pg_ctl" -D "$root/data" -o "-h 127.0.0.1 -p $port -k '$root'" -l "$root/postgres.log" -w start 9>&-
fi
NICEJOBS_PG_ROOT="$root" NICEJOBS_PG_PORT="$port" node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
const root=process.env.NICEJOBS_PG_ROOT;
const password=readFileSync(root+'/password','utf8').trim();
const url=new URL('postgresql://nicejobs@127.0.0.1:'+process.env.NICEJOBS_PG_PORT+'/postgres');
url.password=password;
const db=new pg.Client({connectionString:url.href});
await db.connect();
try {
  if (!(await db.query("SELECT 1 FROM pg_database WHERE datname='nicejobs'")).rowCount) await db.query('CREATE DATABASE nicejobs');
} finally { await db.end(); }
url.pathname='/nicejobs';
writeFileSync(root+'/connection.env','NICEJOBS_POSTGRES_URL='+url.href+'\n',{mode:0o600});
console.log('PostgreSQL is ready. Local connection settings: '+root+'/connection.env');
JS
