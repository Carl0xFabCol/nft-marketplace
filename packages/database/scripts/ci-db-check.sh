#!/usr/bin/env bash
# Builds the schema from supabase/migrations on a throwaway supabase/postgres
# container, checks the catalog fingerprint, then runs the pgTAP suites with
# plain psql (no Supabase CLI stack needed).
#
# Usage (from the repository root, Docker running):
#   packages/database/scripts/ci-db-check.sh
# Env: PG_IMAGE (default below), PG_PORT (default 54329).
set -euo pipefail

IMAGE="${PG_IMAGE:-supabase/postgres:17.11.0.002}"
PORT="${PG_PORT:-54329}"
NAME="ci-db-check-$$"
export PGPASSWORD=postgres
URL="postgresql://postgres@127.0.0.1:${PORT}/postgres"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres -p "${PORT}:5432" "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  if psql "$URL" -X -qAt -c "select 1" >/dev/null 2>&1; then break; fi
  sleep 2
done
# The image restarts postgres once after init; wait until it is stable.
sleep 5
psql "$URL" -X -qAt -c "select 1" >/dev/null

echo "== Applying migrations"
for f in "$ROOT"/supabase/migrations/*.sql; do
  psql "$URL" -X -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null
  echo "applied $(basename "$f")"
done

echo "== Catalog fingerprint"
psql "$URL" -X -At -F " | " -v ON_ERROR_STOP=1 \
  -f "$ROOT/packages/database/scripts/rehearsal/catalog_fingerprint.sql" > /tmp/ci-fingerprint.txt
if ! diff -u "$ROOT/packages/database/scripts/rehearsal/catalog_fingerprint.after_phase3b.txt" /tmp/ci-fingerprint.txt; then
  echo "Catalog fingerprint differs (see diff above)" >&2
  exit 1
fi

echo "== pgTAP"
psql "$URL" -X -q -c "create extension if not exists pgtap" >/dev/null
failed=0
for t in "$ROOT"/packages/database/tests/*.sql; do
  out="$(psql "$URL" -X -q -f "$t" 2>&1)"
  ok=$(grep -cE '^\s*ok [0-9]+' <<<"$out" || true)
  bad=$(grep -cE 'not ok [0-9]+|ERROR' <<<"$out" || true)
  echo "$(basename "$t"): ${ok} ok, ${bad} failed"
  if [ "$bad" -ne 0 ] || [ "$ok" -eq 0 ]; then
    grep -E -A4 'not ok [0-9]+|ERROR' <<<"$out" | head -40
    failed=1
  fi
done
exit "$failed"
