#!/usr/bin/env bash
# Decide whether HTTP smoke may run from deploy job outputs (no UAT environment vars).
# See docs/pipelines/promotion-contract.md — UAT deploy proof row.
set -euo pipefail

PRE_SMOKE_OK="${PRE_SMOKE_OK:-}"
DEPLOY_VERIFICATION="${DEPLOY_VERIFICATION:-unverified}"
SSH_PROOFS_OK="${SSH_PROOFS_OK:-}"

if [[ "${PRE_SMOKE_OK}" != "true" ]]; then
  echo "::error::Smoke blocked — deploy did not produce SSH proofs (pre_smoke_ok='${PRE_SMOKE_OK}', deploy_verification=${DEPLOY_VERIFICATION}, ssh_proofs_ok=${SSH_PROOFS_OK})."
  echo "::error::Check UAT backend deploy via SSH logs for UAT_SSH_DEPLOY_BEGIN/END and invariant OK lines."
  exit 1
fi

if [[ "${SSH_PROOFS_OK}" == "skipped" ]]; then
  echo "::warning title=UNVERIFIED UAT deploy::SSH deploy proofs were not enforced (ssh_proofs_ok=skipped, deploy_verification=${DEPLOY_VERIFICATION}). HTTP smoke does not prove SSH invariants."
  echo "Proceeding to HTTP smoke without SSH proof verification."
  exit 0
fi

echo "Deploy proofs verified (deploy_verification=${DEPLOY_VERIFICATION}, ssh_proofs_ok=${SSH_PROOFS_OK}) — proceeding to HTTP smoke."
exit 0