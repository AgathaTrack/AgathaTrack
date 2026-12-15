#!/usr/bin/env bash
# Care-first compact pilot Playwright (#2982): builds default + pilot web, runs both matrices.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export PATH="/opt/flutter/bin:$PATH"
export E2E_BYPASS_ALLOWED="${E2E_BYPASS_ALLOWED:-true}"
export E2E_BYPASS_TOKEN="${E2E_BYPASS_TOKEN:-local-care-first-pilot-e2e}"

echo "==> PostgreSQL"
sudo pg_ctlcluster 16 main start 2>/dev/null || true
APP_ENV="${APP_ENV:-development}" "$ROOT/e2e/scripts/bootstrap-db.sh"

cd "$ROOT/e2e"
npm ci
npx playwright install chromium --with-deps

run_suite() {
  local flag="$1"
  local label="$2"
  echo "==> Flutter web build (${label})"
  if [[ "$flag" == "true" ]]; then
    CARE_FIRST_COMPACT=true RUN_CODEGEN=false "$ROOT/scripts/ci/build-flutter-web.sh"
  else
    CARE_FIRST_COMPACT=false RUN_CODEGEN=false "$ROOT/scripts/ci/build-flutter-web.sh"
  fi

  echo "==> Starting server for ${label}"
  cd "$ROOT/server"
  export PGUSER=user PGPASSWORD=password PGHOST=localhost PGPORT=5432 PGDATABASE=agatha_db E2E=1
  export E2E_BYPASS_ALLOWED E2E_BYPASS_TOKEN
  if fuser 3000/tcp >/dev/null 2>&1; then
    fuser -k 3000/tcp 2>/dev/null || true
    sleep 2
  fi
  node bin/start.js &
  local pid=$!
  sleep 3

  echo "==> Playwright (${label})"
  cd "$ROOT/e2e"
  E2E=1 \
    E2E_BASE_URL="${E2E_BASE_URL:-http://localhost:3000}" \
    E2E_CARE_FIRST_COMPACT="$flag" \
    E2E_BYPASS_ALLOWED="$E2E_BYPASS_ALLOWED" \
    E2E_BYPASS_TOKEN="$E2E_BYPASS_TOKEN" \
    npx playwright test --grep @care-first-pilot || {
      kill "$pid" 2>/dev/null || true
      return 1
    }
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
}

run_suite false "flag-off"
run_suite true "flag-on"

echo "care-first-pilot-e2e: complete"