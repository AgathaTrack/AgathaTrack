# shellcheck shell=bash
# Pass record for the changed-files pre-push gate, so the same head SHA is not validated twice.
# Sourced by pre-push-changed.sh (writes) and universal_babysit.sh (reads).
#
# A record is written only for a clean tracked tree and only for the SHA the run started on. It
# stores the merge-base the run diffed against; a reader trusts it only if that still matches.
# Any new commit gives a new SHA, so it never matches an old record.
#
# Env:
#   PREPUSH_PASS_DIR — override the record directory (default: <git common dir>/prepush-pass)

prepush_pass_dir() {
  if [[ -n "${PREPUSH_PASS_DIR:-}" ]]; then
    printf '%s\n' "$PREPUSH_PASS_DIR"
    return
  fi
  local git_common
  git_common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
  [[ -n "$git_common" ]] || git_common="$(pwd)/.git"
  printf '%s\n' "${git_common}/prepush-pass"
}

# Tracked tree clean: no unstaged or staged changes (untracked files are not gate input).
prepush_tree_clean() {
  git diff --quiet 2>/dev/null && git diff --cached --quiet 2>/dev/null
}

# Current merge-base with origin/main (no fetch: callers fetch first, as the gate and babysit sync do).
prepush_pass_merge_base() {
  git merge-base HEAD origin/main 2>/dev/null
}

# Record a pass: prepush_pass_record <validated sha> <merge-base used by the run>.
# No-op (exit 1) when the tree is dirty or HEAD moved off the validated SHA during the run.
prepush_pass_record() {
  local validated="${1:?validated sha required}" merge_base="${2:?merge-base required}"
  prepush_tree_clean || return 1
  local sha dir
  sha="$(git rev-parse HEAD)" || return 1
  [[ "$sha" == "$validated" ]] || return 1
  dir="$(prepush_pass_dir)"
  mkdir -p "$dir" || return 1
  printf 'merge_base=%s\npassed_at=%s\n' "$merge_base" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"${dir}/${sha}"
}

# Exit 0 when HEAD has a recorded pass, the tree is still clean, and the merge-base (the gate's
# scope) still matches the one the run used.
prepush_pass_valid() {
  prepush_tree_clean || return 1
  local sha file merge_base recorded
  sha="$(git rev-parse HEAD 2>/dev/null)" || return 1
  file="$(prepush_pass_dir)/${sha}"
  [[ -f "$file" ]] || return 1
  merge_base="$(prepush_pass_merge_base)" || return 1
  [[ -n "$merge_base" ]] || return 1
  recorded="$(sed -n 's/^merge_base=//p' "$file")"
  [[ "$recorded" == "$merge_base" ]]
}
