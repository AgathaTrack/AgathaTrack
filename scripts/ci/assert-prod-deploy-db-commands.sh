#!/usr/bin/env bash
# Assert production deploy paths never invoke bootstrap/seed/reset/raw-SQL tooling,
# and that the production SSH script still runs migrate.js up.
# Text scan: catches mistakes, not deliberate obfuscation. Comments are scanned too.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [[ "${1:-}" == "--root" ]]; then
  ROOT="${2:?--root needs a directory}"
fi
FAIL=0

BANNED='bootstrap-db|bootstrap-legacy-db|uat-reset|uat-refresh-demo|demo-reset|regenerate-canonical|canonical(\.header)?\.sql|seed\.js|seed-migration-ledger|truncate-data|(^|[^[:alnum:]_-])(psql|dropdb|createdb|pg_restore)([^[:alnum:]_-]|$)|DROP[[:space:]]+(SCHEMA|DATABASE|TABLE)|TRUNCATE[[:space:]]'
MIGRATE_UP='^[[:space:]]*node[[:space:]]+scripts/migrate\.js[[:space:]]+up[[:space:]]*$'

fail() {
  echo "assert-prod-deploy-db: FAIL $1" >&2
  FAIL=1
}

check_banned() {
  local rel="$1"
  local file="${ROOT}/${rel}"
  if [[ ! -f "$file" ]]; then
    fail "scanned file is missing: ${rel}"
    return
  fi
  if grep -niE "$BANNED" "$file" >&2; then
    fail "${rel} references a prohibited database operation (lines above)"
  fi
}

require_migrate_up() {
  local rel="$1"
  local file="${ROOT}/${rel}"
  [[ -f "$file" ]] || return 0
  if ! grep -qE "$MIGRATE_UP" "$file"; then
    fail "${rel} does not run 'node scripts/migrate.js up'"
  fi
}

check_banned ".github/workflows/deploy-prod.yml"
check_banned "scripts/ci/uat-ssh-backend-deploy.sh"
check_banned "scripts/ci/prod-ssh-backend-deploy.sh"
check_banned "scripts/ci/prepare-prod-ssh-remote.sh"
check_banned "scripts/ci/assert-node-modules-symlink.lib.sh"

require_migrate_up "scripts/ci/uat-ssh-backend-deploy.sh"
require_migrate_up "scripts/ci/prod-ssh-backend-deploy.sh"

if [[ "$FAIL" -ne 0 ]]; then
  exit 1
fi

echo "assert-prod-deploy-db: OK (no prohibited DB operations; migrate.js up present)"