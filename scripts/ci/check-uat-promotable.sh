#!/usr/bin/env bash
# May this green commit be promoted to UAT? main may have moved on since the test run.
#   - it must still be on origin/main (else commit_not_on_main)
#   - no uat-* tag may already sit on a later commit (else older_than_uat_tag),
#     so a late or re-run Pre-UAT can never roll UAT back.
#
# Needs a full-history checkout (fetch-depth: 0).
#
# Environment (required):
#   TESTED_SHA
#
# Outputs to GITHUB_OUTPUT:
#   promotion_status (ok|blocked), promotion_block_reason
set -euo pipefail

TESTED_SHA="${TESTED_SHA:?TESTED_SHA is required}"

finish() {
  local status="$1" reason="$2"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf 'promotion_status=%s\npromotion_block_reason=%s\n' "$status" "$reason" >>"$GITHUB_OUTPUT"
  fi
  printf 'promotion_status=%s\npromotion_block_reason=%s\n' "$status" "$reason"
  exit 0
}

git fetch --quiet origin \
  '+refs/heads/main:refs/remotes/origin/main' '+refs/tags/uat-*:refs/tags/uat-*'

if [[ "$(git rev-parse --is-shallow-repository)" == "true" ]]; then
  echo "::error::check-uat-promotable needs full history (fetch-depth: 0)." >&2
  exit 1
fi

if ! git cat-file -e "${TESTED_SHA}^{commit}" 2>/dev/null ||
  ! git merge-base --is-ancestor "$TESTED_SHA" refs/remotes/origin/main; then
  echo "::warning::Not promoting: ${TESTED_SHA:0:7} is not on main."
  finish blocked commit_not_on_main
fi

tags="$(git for-each-ref --contains "$TESTED_SHA" --format='%(refname:short)' 'refs/tags/uat-*')"
while IFS= read -r tag; do
  [[ -n "$tag" ]] || continue
  if [[ "$(git rev-parse "refs/tags/${tag}^{commit}")" != "$TESTED_SHA" ]]; then
    echo "::notice::Not promoting: ${tag} already covers ${TESTED_SHA:0:7} and is newer."
    finish blocked older_than_uat_tag
  fi
done <<<"$tags"

behind="$(git rev-list --count "${TESTED_SHA}..refs/remotes/origin/main")"
echo "::notice::Promoting ${TESTED_SHA:0:7} (${behind} commit(s) behind main)."
finish ok ""
