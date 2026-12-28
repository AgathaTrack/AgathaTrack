#!/usr/bin/env bash
# Decide whether "CI full audit (main)" runs: once MERGE_THRESHOLD merges have landed since the
# last audited commit, or when no audit ran in the last STALE_DAYS days.
#
# Keeps no state: the last audit is read from the workflow's own run history. A workflow_run job
# may not write the Actions cache, so a saved counter restarts from zero on every run (#3253).
# Needs full git history (fetch-depth: 0). A failed lookup fails the job; nothing is lost, the
# next merge counts from the same commit.
set -euo pipefail

MERGE_THRESHOLD="${CI_FULL_AUDIT_MERGE_THRESHOLD:-12}"
STALE_DAYS="${CI_FULL_AUDIT_STALE_DAYS:-7}"
WORKFLOW_FILE="ci-full-audit.yml"
# A run that skipped the audit also concludes "success"; only this job proves the audit ran.
GATE_JOB="Full audit passed"

: "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}"
repo="repos/${GITHUB_REPOSITORY}"
since="$(jq -nr --argjson days "$STALE_DAYS" 'now - $days * 86400 | floor | todate')"

runs=""
for status in success failure; do
  page="$(gh api -X GET --paginate "$repo/actions/workflows/$WORKFLOW_FILE/runs" \
    -f branch=main -f "status=$status" -f "created=>=$since" -F per_page=100 \
    --jq '.workflow_runs[] | "\(.created_at) \(.id) \(.head_sha)"')"
  runs+="$page"$'\n'
done

last_sha=""
while read -r _ run_id sha; do
  [[ -n "$run_id" ]] || continue
  gate="$(gh api "$repo/actions/runs/$run_id/jobs?per_page=100" \
    --jq ".jobs[] | select(.name == \"$GATE_JOB\") | .conclusion")"
  if [[ "$gate" == success || "$gate" == failure ]]; then
    last_sha="$sha"
    break
  fi
done < <(sort -r <<<"$runs")

should_run=false
reason=""
merge_count="unknown"
if [[ -z "$last_sha" ]]; then
  should_run=true
  reason="stale_${STALE_DAYS}d"
else
  # First-parent: a PR landed as a merge commit counts once, not once per commit it brought in.
  merge_count="$(git rev-list --count --first-parent "$last_sha..$GITHUB_SHA")"
  if ((merge_count >= MERGE_THRESHOLD)); then
    should_run=true
    reason="merge_threshold_${MERGE_THRESHOLD}"
  fi
fi

printf '%s\n' "merge_count=$merge_count" "should_run=$should_run" "reason=$reason" |
  tee -a "${GITHUB_OUTPUT:-/dev/null}"
if [[ "$should_run" != true ]]; then
  echo "::notice::CI full audit skipped: $merge_count merges since the audit of ${last_sha:0:7}. Next at $MERGE_THRESHOLD merges or $STALE_DAYS days."
fi
