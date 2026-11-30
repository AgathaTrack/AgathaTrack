#!/usr/bin/env bash
# Boot stack with production CSP (no E2E=1) and run @csp-prod Playwright smoke.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PORT="${PORT:-3000}"
export E2E_BASE_URL="http://localhost:${PORT}"

unset E2E

sudo pg_ctlcluster 16 main start 2>/dev/null || true
APP_ENV=development bash "${ROOT}/e2e/scripts/bootstrap-db.sh"

cd "${ROOT}/flutter_app"
flutter build web --release --no-tree-shake-icons

cd "${ROOT}/server"
PGUSER=user PGPASSWORD=password PGHOST=localhost PGPORT=5432 PGDATABASE=agatha_db \
  node bin/start.js &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT

for i in $(seq 1 40); do
  if curl -sf "http://localhost:${PORT}/backend/health" >/dev/null; then
    break
  fi
  sleep 2
done

cd "${ROOT}/e2e"
npm ci --silent 2>/dev/null || npm install
npx playwright test playwright/tests/security.csp-prod.spec.ts --grep @csp-prod