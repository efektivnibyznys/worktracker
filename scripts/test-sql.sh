#!/usr/bin/env bash
# Runs every database test in one disposable PostgreSQL 17 container.
set -euo pipefail
cd "$(dirname "$0")/.."

container="worktracker-sql-test-$$-$RANDOM"
logs="$(mktemp -d)"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$logs"
}
trap cleanup EXIT

# The data directory lives in memory, so no volume is left behind.
docker run --rm --detach --name "$container" --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=test-only postgres:17 >/dev/null
for _ in $(seq 1 60); do
  docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break
  sleep 0.5
done
docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null

run() { # database, file, extra psql arguments
  local database="$1" file="$2"
  shift 2
  docker exec -i "$container" psql -h 127.0.0.1 -U postgres -d "$database" -At -q -v ON_ERROR_STOP=1 "$@" < "$file"
}
migration() { run "$1" "supabase/migrations/$2.sql"; }
digest() { run "$1" tests/sql/production_row_digest.sql; }

# Each test file gets its own copy of the database, so files can run at the same time.
run_tests() { # template, files...
  local template="$1" failed=0 pids=() names=()
  shift
  for name in "$@"; do
    docker exec "$container" createdb -h 127.0.0.1 -U postgres -T "$template" "${template}_${name}"
  done
  for name in "$@"; do
    run "${template}_${name}" "tests/sql/${name}.sql" >"$logs/${template}_${name}" 2>&1 &
    pids+=($!)
    names+=("$name")
  done
  for index in "${!pids[@]}"; do
    if wait "${pids[$index]}"; then
      echo "ok $template ${names[$index]}"
    else
      echo "FAILED $template ${names[$index]}"
      cat "$logs/${template}_${names[$index]}"
      failed=1
    fi
  done
  return "$failed"
}

docker exec "$container" createdb -h 127.0.0.1 -U postgres previous
run previous tests/sql/bootstrap.sql
run previous supabase-setup.sql
migration previous 002_billing
migration previous 20260121191744_add_client_address_ico
migration previous 20260204_add_projects
run previous tests/sql/storage_bootstrap.sql
migration previous 20260322_add_logo_upload
run previous tests/sql/migration_preservation_before.sql
migration previous 20260928_secure_invoices
migration previous 20260928_secure_logos
migration previous 20261002_clean_invoice_descriptions
run previous tests/sql/migration_preservation_after.sql
run_tests previous invoice_security invoice_descriptions storage_security

docker exec "$container" createdb -h 127.0.0.1 -U postgres -T previous current
run current tests/sql/legacy_invoices_before.sql -v with_fixture=1
before="$(digest current)"
migration current 20261224_add_activities
migration current 20261224_add_activities
run current tests/sql/legacy_invoices_after.sql
if [ "$before" != "$(digest current)" ]; then
  echo 'FAILED: the activity migration changed existing rows'
  exit 1
fi
if [ "$(docker exec "$container" psql -h 127.0.0.1 -U postgres -d current -At -c \
  'SELECT count(*) FROM public.entries WHERE activity_id IS NOT NULL OR fixed_price IS NOT NULL OR quantity IS NOT NULL')" != 0 ]; then
  echo 'FAILED: an existing entry received activity data'
  exit 1
fi
echo 'ok existing rows unchanged'
migration current 20261224_invoice_year_and_no_vat
migration current 20261224_invoice_year_and_no_vat
if [ "$before" != "$(digest current)" ]; then
  echo 'FAILED: the invoice migration changed existing rows'
  exit 1
fi
run_tests current activities invoice_security invoice_descriptions invoice_non_vat storage_security
echo 'All database tests passed.'
