#!/usr/bin/env bash
# Proactive base sync for /babysit and /babysit-plus.
# Fetch origin/<base> and rebase when the branch is behind — do not wait for CI to fail.
#
# Usage:
#   ./scripts/babysit_sync_base.sh                    # rebase onto origin/main if behind
#   ./scripts/babysit_sync_base.sh --pr <url|num>   # use PR base branch (via gh)
#   ./scripts/babysit_sync_base.sh --base main      # explicit base (default: main)
#   ./scripts/babysit_sync_base.sh --check          # exit 1 if behind, 0 if up to date
#   ./scripts/babysit_sync_base.sh --no-rebase      # report only, never rebase
#   ./scripts/babysit_sync_base.sh --push           # force-with-lease push after rebase
#
# With --pr, the script first checks out the PR head branch (fast-forwarding it to origin when it is behind),
# then checks, rebases and pushes that branch. It never rebases or pushes whichever branch happens to be checked out.
#
# Exit codes: 0 up to date (or rebase ok), 1 behind (--check / --no-rebase), 2 usage or precondition failure
#             (dirty tree, wrong branch), 3 rebase conflict (left in progress for a person), 4 transient
#             infrastructure failure (gh/git fetch or push failed; the caller may retry).
# Every failure also prints `babysit_sync_base: failure_class=<class>` on stderr so callers can branch on it:
#   dirty_tree | wrong_branch | rebase_conflict | transient
# Nothing here aborts a conflicted rebase or discards changes; a person resolves those (GH-04a).
set -euo pipefail

# Operate on the checkout the caller is in (git toplevel of cwd), not the checkout that holds this script.
# Before this, a run from another worktree compared the script's own checkout and reported a false "behind".
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

fail() {
  local class="$1" code="$2"
  shift 2
  echo "babysit_sync_base: $*" >&2
  echo "babysit_sync_base: failure_class=$class" >&2
  exit "$code"
}

BASE="main"
REBASE=true
PUSH=false
CHECK_ONLY=false
PR=""

usage() {
  cat <<'EOF'
Usage: ./scripts/babysit_sync_base.sh [options]

Options:
  --base <branch>   Base branch on origin (default: main)
  --pr <url|num>    Derive base from PR via gh (overrides --base)
  --check           Exit 1 when behind; do not rebase
  --no-rebase       Print status only; do not rebase
  --push            git push --force-with-lease after a successful rebase
  -h, --help        Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --base)
      BASE="${2:?--base requires a branch name}"
      shift 2
      ;;
    --pr)
      PR="${2:?--pr requires a PR URL or number}"
      shift 2
      ;;
    --check)
      CHECK_ONLY=true
      REBASE=false
      shift
      ;;
    --no-rebase)
      REBASE=false
      shift
      ;;
    --push)
      PUSH=true
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "babysit_sync_base: unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

HEAD_BRANCH="$(git branch --show-current)"
if [[ -n "$PR" ]]; then
  if ! command -v gh >/dev/null 2>&1; then
    echo "babysit_sync_base: gh is required for --pr" >&2
    exit 2
  fi
  # REST only: `gh pr view` runs on GraphQL, which Claude Code cloud sessions refuse. A foreign PR URL
  # reads its own repository; a number reads the checkout ({owner}/{repo} is resolved by gh).
  PR_NUMBER="$(printf '%s' "$PR" | sed -nE 's#^([0-9]+)$#\1#p; s#.*/pull/([0-9]+).*#\1#p' | head -n 1)"
  PR_REPO="$(printf '%s' "$PR" | sed -nE 's#.*github\.com/([^/]+/[^/]+)/pull/.*#\1#p' | head -n 1)"
  [[ -n "$PR_REPO" ]] || PR_REPO='{owner}/{repo}'
  if [[ -z "$PR_NUMBER" ]] || ! PR_META="$(gh api "repos/$PR_REPO/pulls/$PR_NUMBER" --jq '[.base.ref, .head.ref] | @tsv')"; then
    fail transient 4 "pull request lookup failed for $PR (REST repos/.../pulls)"
  fi
  IFS=$'\t' read -r BASE HEAD_BRANCH <<<"$PR_META"
fi

# Switch to the PR head so every later step (compare, rebase, push) acts on the PR's branch.
# Refuses rather than guessing: a dirty tree, or a local branch with commits origin does not have.
# Classify a remote branch before fetching: an absent ref is permanent (wrong_branch); a failed
# ls-remote (network, auth, API) is transient. Without this split, a missing branch fails the
# fetch and is retried as if the remote were down.
require_remote_branch() {
  local branch="$1" rc=0
  git ls-remote --exit-code --heads origin "$branch" >/dev/null 2>&1 || rc=$?
  case "$rc" in
    0) return 0 ;;
    2) fail wrong_branch 2 "origin/$branch does not exist on the remote" ;;
    *) fail transient 4 "could not query origin for $branch (ls-remote exit $rc)" ;;
  esac
}

checkout_pr_head() {
  local head="$1"
  local current
  current="$(git branch --show-current)"
  if [[ -n "$(git status --porcelain)" ]]; then
    if [[ "$current" == "$head" ]]; then
      fail dirty_tree 2 "working tree not clean — cannot sync PR head $head"
    else
      fail dirty_tree 2 "working tree not clean — cannot switch from ${current:-detached HEAD} to PR head $head"
    fi
  fi
  require_remote_branch "$head"
  if ! git fetch origin "$head" --quiet; then
    fail transient 4 "fetch of origin/$head failed"
  fi
  if ! git rev-parse --verify "origin/$head" >/dev/null 2>&1; then
    fail wrong_branch 2 "origin/$head not found after fetch"
  fi
  if [[ "$current" != "$head" ]]; then
    if git rev-parse --verify --quiet "refs/heads/$head" >/dev/null; then
      git checkout --quiet "$head"
    else
      git checkout --quiet -b "$head" --track "origin/$head"
    fi
  fi
  if [[ "$(git rev-parse HEAD)" == "$(git rev-parse "origin/$head")" ]]; then
    return 0
  fi
  if git merge-base --is-ancestor HEAD "origin/$head"; then
    git merge --ff-only --quiet "origin/$head"
    return 0
  fi
  fail wrong_branch 2 "local $head has commits that origin/$head does not (or has diverged) — push or reconcile before syncing"
}

if [[ -n "$PR" ]]; then
  checkout_pr_head "$HEAD_BRANCH"
  echo "babysit_sync_base: PR head $HEAD_BRANCH checked out"
fi

is_integration_head() {
  [[ "$1" =~ ^cursor/.+-integration- ]]
}

REMOTE_BASE="origin/$BASE"
require_remote_branch "$BASE"
if ! git fetch origin "$BASE" --quiet; then
  fail transient 4 "fetch of origin/$BASE failed"
fi

if ! git rev-parse --verify "$REMOTE_BASE" >/dev/null 2>&1; then
  fail wrong_branch 2 "$REMOTE_BASE not found after fetch"
fi

BEHIND="$(git rev-list --count HEAD.."$REMOTE_BASE")"
AHEAD="$(git rev-list --count "$REMOTE_BASE"..HEAD)"

if [[ "$BEHIND" -eq 0 ]]; then
  echo "babysit_sync_base: up to date with $REMOTE_BASE ($AHEAD commit(s) ahead)"
  exit 0
fi

echo "babysit_sync_base: behind $REMOTE_BASE by $BEHIND commit(s) ($AHEAD ahead)"

if [[ "$CHECK_ONLY" == true ]] || [[ "$REBASE" == false ]]; then
  exit 1
fi

if is_integration_head "$HEAD_BRANCH"; then
  echo "babysit_sync_base: integration head $HEAD_BRANCH — skip rebase onto $REMOTE_BASE"
  exit 0
fi

if [[ -n "$(git status --porcelain)" ]]; then
  fail dirty_tree 2 "working tree not clean — commit or stash changes before rebase"
fi

if ! git rebase "$REMOTE_BASE"; then
  # REBASE_HEAD exists only while a rebase is stopped (conflict). Anything else is an unexpected Git failure.
  if git rev-parse -q --verify REBASE_HEAD >/dev/null 2>&1; then
    fail rebase_conflict 3 "rebase conflict — resolve manually, then git rebase --continue (not aborted)"
  fi
  fail unexpected 1 "git rebase failed without a conflict"
fi

echo "babysit_sync_base: rebased onto $REMOTE_BASE"

if [[ "$PUSH" == true ]]; then
  BRANCH="$(git branch --show-current)"
  if [[ -z "$BRANCH" ]]; then
    echo "babysit_sync_base: detached HEAD — cannot --push" >&2
    exit 2
  fi
  if [[ "$BRANCH" != "$HEAD_BRANCH" ]]; then
    echo "babysit_sync_base: checked out $BRANCH, expected $HEAD_BRANCH — refusing to push" >&2
    exit 2
  fi
  if ! git push --force-with-lease origin "HEAD:refs/heads/$HEAD_BRANCH"; then
    # A rejected lease usually means someone pushed while we rebased; the caller may re-sync.
    fail transient 4 "push of $HEAD_BRANCH failed"
  fi
  echo "babysit_sync_base: pushed $HEAD_BRANCH"
fi

exit 0
