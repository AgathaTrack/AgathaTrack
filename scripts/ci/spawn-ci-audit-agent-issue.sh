#!/usr/bin/env bash
# Alert on a CI full-audit failure: open one ci-audit issue for triage, or comment on the open one.
set -euo pipefail

SHA="${AUDIT_SHA:-${GITHUB_SHA:-unknown}}"
RUN_URL="${AUDIT_RUN_URL:-}"
SUMMARY="${AUDIT_SUMMARY:-CI full audit failed on main}"

title="ci-audit: full suite failed on main@${SHA:0:7}"
body="$(cat <<EOF
## CI full audit failure (non-blocking advisory)

**Commit:** \`${SHA}\`
**Workflow run:** ${RUN_URL:-n/a}

${SUMMARY}

### Agent task

1. Check out \`${SHA}\` on branch \`cursor/ci-audit-fix-${SHA:0:7}-b697\`
2. Reproduce failing gate(s) locally with \`./scripts/pre-push.sh\`
3. Open PR to \`main\` with minimal fix — do **not** weaken gates

<!-- ci-audit-agent -->
EOF
)"

# --force updates an existing label instead of failing, so this works however many labels the repo has.
gh label create ci-audit --force --color B60205 \
  --description "CI full audit failure — triage manually or via pipeline v2"

# One open issue per red spell: later failures comment on it. If the lookup fails, open a new issue
# anyway, because a duplicate alert is better than a missing one.
existing="$(gh issue list --state open --label ci-audit --limit 1 --json number --jq '.[0].number // empty')" || {
  echo "::warning::Could not look up open ci-audit issues; opening a new one."
  existing=""
}
if [[ -n "$existing" ]]; then
  gh issue comment "$existing" --body "Still failing on \`${SHA}\`. ${SUMMARY} Run: ${RUN_URL:-n/a}"
  echo "Commented on open issue ${existing}"
  exit 0
fi

gh issue create --title "$title" --body "$body" --label ci-audit
