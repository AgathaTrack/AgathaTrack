#!/usr/bin/env bash
# Fixtures for scripts/ci/assert-prod-deploy-db-commands.sh (#3312).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ASSERT="${ROOT}/scripts/ci/assert-prod-deploy-db-commands.sh"
PROD="scripts/ci/prod-ssh-backend-deploy.sh"
SCANNED=(
  .github/workflows/deploy-prod.yml
  scripts/ci/uat-ssh-backend-deploy.sh
  "$PROD"
  scripts/ci/prepare-prod-ssh-remote.sh
  scripts/ci/assert-node-modules-symlink.lib.sh
)
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAILED=0

reset_tree() {
  rm -rf "${TMP:?}/tree"
  local f
  for f in "${SCANNED[@]}"; do
    mkdir -p "$TMP/tree/$(dirname "$f")"
    cp "$ROOT/$f" "$TMP/tree/$f"
  done
}

# expect <exit code> <required output text> <case name>
expect() {
  local want="$1" text="$2" name="$3" got=0
  bash "$ASSERT" --root "$TMP/tree" >"$TMP/out" 2>&1 || got=$?
  if [[ "$got" -eq "$want" ]] && grep -qF -- "$text" "$TMP/out"; then
    echo "ok - $name"
  else
    echo "not ok - $name (exit $got, wanted $want)" >&2
    cat "$TMP/out" >&2
    FAILED=1
  fi
}

reset_tree
expect 0 "OK" "real deploy files with migrate.js up are accepted"

BANNED_COMMANDS=(
  './e2e/scripts/bootstrap-db.sh'
  'bash scripts/db/bootstrap-legacy-db.sh'
  'bash scripts/db/uat-reset.sh'
  'bash scripts/db/uat-refresh-demo.sh'
  'bash scripts/ci/uat-ssh-demo-reset.sh'
  'bash scripts/db/regenerate-canonical.sh'
  'node scripts/seed.js --scenario=all'
  'node scripts/seed-migration-ledger.js'
  'node db/seeds/truncate-data.js'
  'psql -f db/schema/canonical.sql'
  'psql -c "SELECT 1"'
  '/usr/bin/psql -c "SELECT 1"'
  'dropdb agatha_db'
  'createdb agatha_db'
  'pg_restore -d agatha_db dump'
  'run_sql "drop schema public cascade"'
  'run_sql "TRUNCATE pets"'
)
for command in "${BANNED_COMMANDS[@]}"; do
  reset_tree
  printf '%s\n' "$command" >>"$TMP/tree/$PROD"
  expect 1 "$PROD references a prohibited" "rejected in prod SSH script: $command"
done

for file in "${SCANNED[@]}"; do
  reset_tree
  printf '%s\n' 'node scripts/seed.js' >>"$TMP/tree/$file"
  expect 1 "$file references a prohibited" "scanned: $file"

  reset_tree
  rm "$TMP/tree/$file"
  expect 1 "scanned file is missing: $file" "missing file fails: $file"
done

for replacement in '' '# node scripts/migrate.js up' 'echo "node scripts/migrate.js up"' 'node scripts/migrate.js status'; do
  reset_tree
  grep -vE '^[[:space:]]*node scripts/migrate\.js up' "$ROOT/$PROD" >"$TMP/tree/$PROD"
  printf '%s\n' "$replacement" >>"$TMP/tree/$PROD"
  expect 1 "$PROD does not run" "migration not run, replaced by: '${replacement}'"
done

# The scan list must match what the workflow really uploads and runs.
expect_contains() {
  if grep -qF -- "$2" "$ROOT/$1"; then
    echo "ok - $1 contains $2"
  else
    echo "not ok - $1 no longer contains $2; update the scan list" >&2
    FAILED=1
  fi
}
expect_contains .github/workflows/deploy-prod.yml 'bash scripts/ci/prepare-prod-ssh-remote.sh'
expect_contains .github/workflows/deploy-prod.yml 'script_path: .ci-prod-ssh-remote.sh'
expect_contains scripts/ci/prepare-prod-ssh-remote.sh 'scripts/ci/prod-ssh-backend-deploy.sh'
expect_contains scripts/ci/prepare-prod-ssh-remote.sh 'scripts/ci/assert-node-modules-symlink.lib.sh'

exit "$FAILED"