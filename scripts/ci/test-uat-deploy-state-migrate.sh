#!/usr/bin/env bash
# Integration check: migrate_* fields survive uat_nm_assert post state truncation + finalize.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=assert-node-modules-symlink.lib.sh
source "${ROOT}/scripts/ci/assert-node-modules-symlink.lib.sh"

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
export HOME="$tmpdir"
mkdir -p "${HOME}/uat.agathatrack.com/backend/tmp"
UAT_DEPLOY_STATE_FILE="$(uat_nm_state_file)"
export UAT_DEPLOY_STATE_FILE

export UAT_APP_DIR="${HOME}/uat.agathatrack.com/backend"
export PASSENGER_HTACCESS_OK=true

NM_TARGET="${HOME}/nodevenv/uat.agathatrack.com/backend/22/lib/node_modules"
mkdir -p "${NM_TARGET}"
ln -sfn "${NM_TARGET}" "${UAT_APP_DIR}/node_modules"

# Regression: migrate lines appended before post are wiped by uat_nm_write_state (>) in post assert.
echo "migrate_status_collected=false" >>"${UAT_DEPLOY_STATE_FILE}"

uat_nm_assert post 1 0

migrate_status_collected=true
migrate_pending_count=0
MIGRATE_AUTO_APPLIED=false
{
  echo "migrate_status_collected=${migrate_status_collected}"
  echo "migrate_pending_count=${migrate_pending_count}"
  echo "migrate_auto_applied=${MIGRATE_AUTO_APPLIED}"
} >>"${UAT_DEPLOY_STATE_FILE}"

touch "${HOME}/uat.agathatrack.com/backend/tmp/restart.txt"
uat_nm_finalize_deploy_proofs

grep -q '^migrate_status_collected=true$' "${UAT_DEPLOY_STATE_FILE}"
grep -q '^migrate_pending_count=0$' "${UAT_DEPLOY_STATE_FILE}"
grep -q '^node_modules_kind=symlink$' "${UAT_DEPLOY_STATE_FILE}"
grep -q '^ssh_deploy_end=true$' "${UAT_DEPLOY_STATE_FILE}"
! grep -q 'migrate_status_collected=false' "${UAT_DEPLOY_STATE_FILE}"
echo "migrate state integration OK"