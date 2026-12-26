#!/usr/bin/env bash
# Resolve deploy-uat trigger context (workflow_run from promote-uat, workflow_dispatch).
#
# GitHub does not fire tag-push workflows for refs created with the default
# GITHUB_TOKEN (see promotion-contract.md). workflow_run from promote-uat is the
# primary auto-deploy path after merge to main.
#
# Environment:
#   EVENT_NAME — github.event_name
#   WORKFLOW_RUN_ID, WORKFLOW_RUN_CONCLUSION — workflow_run
#   DISPATCH_REF — workflow_dispatch inputs.deploy_ref
#   GITHUB_REF_NAME — github.ref_name (tag push)
#   GITHUB_REPOSITORY, GITHUB_TOKEN
#
# Outputs to GITHUB_OUTPUT:
#   proceed (true|false), deploy_ref, trigger_source, promote_run_id
set -euo pipefail

EVENT_NAME="${EVENT_NAME:?EVENT_NAME is required}"

emit_output() {
  local key="$1"
  local value="$2"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf '%s=%s\n' "$key" "$value" >>"$GITHUB_OUTPUT"
  fi
  printf '%s=%s\n' "$key" "$value"
}

skip() {
  local reason="${1:-skipped}"
  emit_output proceed false
  emit_output skip_reason "$reason"
  echo "::notice::deploy-uat skipped (${reason})"
  exit 0
}

# The tag this promote run created, from its manifest artifact name. Never look it up by the
# run's head_sha: that is main's HEAD when promote ran, not the promoted commit.
find_uat_tag_for_promote_run() {
  local run_id="$1" artifact
  : "${GITHUB_TOKEN:?GITHUB_TOKEN is required}"
  artifact="$(gh api "repos/${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}/actions/runs/${run_id}/artifacts?per_page=100" \
    --jq '[.artifacts[] | select(.name | startswith("promotion-manifest-uat-"))] | sort_by(.created_at) | last | .name // empty')"
  printf '%s' "${artifact#promotion-manifest-}"
}

case "$EVENT_NAME" in
  workflow_dispatch)
    DEPLOY_REF="${DISPATCH_REF:?DISPATCH_REF is required for workflow_dispatch}"
    bash "$(cd "$(dirname "$0")/../.." && pwd)/scripts/ci/assert-uat-tag.sh" "$DEPLOY_REF"
    emit_output proceed true
    emit_output deploy_ref "$DEPLOY_REF"
    emit_output trigger_source workflow_dispatch
    emit_output promote_run_id ""
    ;;

  workflow_run)
    if [[ "${WORKFLOW_RUN_CONCLUSION:-}" != "success" ]]; then
      skip "promote_uat_not_success"
    fi

    PROMOTE_RUN_ID="${WORKFLOW_RUN_ID:?WORKFLOW_RUN_ID is required for workflow_run}"
    PROMOTE_BLOCK_REASON="$(node "$(cd "$(dirname "$0")" && pwd)/check-promote-run-tag-skipped.js" "$PROMOTE_RUN_ID" 2>/dev/null || true)"
    if [[ -n "$PROMOTE_BLOCK_REASON" ]]; then
      skip "$PROMOTE_BLOCK_REASON"
    fi

    # The tag job ran, so a missing tag is a real fault: fail instead of skipping quietly.
    DEPLOY_REF="$(find_uat_tag_for_promote_run "$PROMOTE_RUN_ID")"
    if [[ -z "$DEPLOY_REF" ]]; then
      echo "::error::Promote run ${PROMOTE_RUN_ID} has no promotion-manifest artifact, so its UAT tag is unknown. Dispatch deploy-uat with the tag." >&2
      exit 1
    fi
    bash "$(cd "$(dirname "$0")/../.." && pwd)/scripts/ci/assert-uat-tag.sh" "$DEPLOY_REF"

    emit_output proceed true
    emit_output deploy_ref "$DEPLOY_REF"
    emit_output trigger_source workflow_run
    emit_output promote_run_id "$PROMOTE_RUN_ID"
    ;;

  *)
    echo "::error::Unsupported EVENT_NAME: ${EVENT_NAME}" >&2
    exit 1
    ;;
esac
