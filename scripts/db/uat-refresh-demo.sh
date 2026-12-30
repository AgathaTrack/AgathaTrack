#!/usr/bin/env bash
# Refresh UAT/demo data without dropping the database.
# Truncates application tables, then loads the rich demo dataset.
#
# Use on UAT server (APP_ENV=uat) or local non-prod when schema already exists.
# For a full local wipe including schema, use scripts/db/uat-reset.sh instead.
#
# Usage:
#   APP_ENV=uat scripts/db/uat-refresh-demo.sh
#   APP_ENV=development scripts/db/uat-refresh-demo.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

ROOT="$ROOT" bash "${ROOT}/scripts/db/lib/require-non-prod.sh" uat-refresh-demo

source "${ROOT}/scripts/db/lib/connection-target.sh"
use_connection_target uat-refresh-demo

echo "==> Truncate application data (preserve schema + migrations)"
node "${ROOT}/server/db/seeds/truncate-data.js"

echo "==> Seed rich demo dataset"
cd "${ROOT}/server"
node scripts/seed.js --scenario=all

echo "uat-refresh-demo: done — see docs/e2e/uat-demo-data.md"