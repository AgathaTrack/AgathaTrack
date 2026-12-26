#!/usr/bin/env bash
# Resolve the commit a green Pre-UAT E2E run actually tested.
#
# The Pre-UAT gate uploads an artifact named pre-uat-tested-<sha>. The run's head_sha is
# only the push that triggered it: a queued run tests origin/main HEAD at start, which can
# be newer. So there is no head_sha fallback: without the artifact this fails closed.
#
# Environment (required):
#   PRE_UAT_RUN_ID, GITHUB_REPOSITORY, GITHUB_TOKEN
#
# Outputs to GITHUB_OUTPUT:
#   commit_sha
set -euo pipefail

PRE_UAT_RUN_ID="${PRE_UAT_RUN_ID:?PRE_UAT_RUN_ID is required}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"
: "${GITHUB_TOKEN:?GITHUB_TOKEN is required}"

# A re-run can leave one artifact per attempt: the newest one wins.
artifact="$(gh api "repos/${GITHUB_REPOSITORY}/actions/runs/${PRE_UAT_RUN_ID}/artifacts?per_page=100" \
  --jq '[.artifacts[] | select(.name | startswith("pre-uat-tested-"))] | sort_by(.created_at) | last | .name // empty')"
commit_sha="${artifact#pre-uat-tested-}"

if [[ ! "$commit_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "::error::Pre-UAT run ${PRE_UAT_RUN_ID} has no pre-uat-tested-<sha> artifact. Re-run Pre-UAT E2E, or dispatch promote-uat with commit_sha and pr_number." >&2
  exit 1
fi

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'commit_sha=%s\n' "$commit_sha" >>"$GITHUB_OUTPUT"
fi
echo "Promote target commit: ${commit_sha} (tested by Pre-UAT run ${PRE_UAT_RUN_ID})"
