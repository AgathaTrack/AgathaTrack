#!/usr/bin/env bash
# Checkout-free PR lifecycle classification via gh api (GH-03).
# Usage: classify-pr-via-gh.sh --pr <n> [--event-sha <sha>]
# Writes GitHub Actions outputs: outcome, reason, lifecycle_skip, pr_number, head_sha
set -euo pipefail

PR=""
EVENT_SHA=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pr) PR="$2"; shift 2 ;;
    --event-sha) EVENT_SHA="$2"; shift 2 ;;
    *) echo "unknown arg: $1" >&2; exit 2 ;;
  esac
done

if ! [[ "$PR" =~ ^[0-9]+$ ]]; then
  echo "outcome=api_error" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "reason=missing_pr_number" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "lifecycle_skip=false" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  exit 1
fi

if [[ -z "${GH_TOKEN:-}" && -z "${GITHUB_TOKEN:-}" ]]; then
  echo "outcome=api_error" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "reason=missing_token" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "lifecycle_skip=false" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  exit 1
fi

export GH_TOKEN="${GH_TOKEN:-$GITHUB_TOKEN}"

if ! pull="$(gh api "repos/${GITHUB_REPOSITORY}/pulls/${PR}" 2>&1)"; then
  echo "outcome=api_error" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "reason=github_api_error" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "lifecycle_skip=false" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  echo "pr_number=${PR}" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  exit 1
fi

state="$(jq -r .state <<<"$pull")"
merged_at="$(jq -r .merged_at <<<"$pull")"
head_sha="$(jq -r .head.sha <<<"$pull")"

write_out() {
  local outcome="$1" reason="$2" skip="$3"
  {
    echo "outcome=${outcome}"
    echo "reason=${reason}"
    echo "lifecycle_skip=${skip}"
    echo "pr_number=${PR}"
    echo "head_sha=${head_sha}"
  } >> "${GITHUB_OUTPUT:-/dev/stdout}"
}

if [[ "$merged_at" != "null" ]]; then
  write_out "skip_merged" "pr_merged" "true"
  exit 0
fi
if [[ "$state" != "open" ]]; then
  write_out "skip_closed" "pr_closed" "true"
  exit 0
fi
if [[ -n "$EVENT_SHA" && "$EVENT_SHA" != "$head_sha" ]]; then
  write_out "skip_superseded" "head_sha_superseded" "true"
  exit 0
fi
write_out "proceed" "pr_open" "false"
exit 0