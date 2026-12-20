# shellcheck shell=bash
# Pass record for the changed-files pre-push gate, so the same head SHA is not validated twice.
# Sourced by pre-push-changed.sh (writes) and universal_babysit.sh (reads).
#
# A record is written only for a clean tracked tree: then the gate's input (diff vs merge-base) is
# fully determined by HEAD. Any new commit gives a new SHA, so it never matches an old record.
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

# Record a pass for HEAD. No-op (exit 1) when the tree is dirty.
prepush_pass_record() {
  prepush_tree_clean || return 1
  local sha dir
  sha="$(git rev-parse HEAD)" || return 1
  dir="$(prepush_pass_dir)"
  mkdir -p "$dir" || return 1
  printf 'passed_at=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"${dir}/${sha}"
}

# Exit 0 when HEAD has a recorded pass and the tree is still clean.
prepush_pass_valid() {
  prepush_tree_clean || return 1
  local sha
  sha="$(git rev-parse HEAD 2>/dev/null)" || return 1
  [[ -f "$(prepush_pass_dir)/${sha}" ]]
}
