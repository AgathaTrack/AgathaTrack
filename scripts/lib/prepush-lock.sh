# Shared exclusive lock for local pre-push scripts.
# Sourced by pre-push.sh and pre-push-changed.sh (including --full delegate).
#
# Env:
#   PREPUSH_LOCK_WAIT_SEC — max seconds to wait (default 0 = fail fast if busy)
#   PREPUSH_LOCK_DIR      — override lock directory (default: repo .git/prepush.lock.d)

prepush_lock_dir() {
  if [[ -n "${PREPUSH_LOCK_DIR:-}" ]]; then
    printf '%s\n' "$PREPUSH_LOCK_DIR"
    return
  fi
  local root git_common
  root="${PREPUSH_REPO_ROOT:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
  git_common="$(git -C "$root" rev-parse --git-common-dir 2>/dev/null || true)"
  if [[ -z "$git_common" ]]; then
    git_common="${root}/.git"
  elif [[ "$git_common" != /* ]]; then
    git_common="${root}/${git_common}"
  fi
  printf '%s\n' "${git_common}/prepush.lock.d"
}

prepush_lock_paths() {
  local dir
  dir="$(prepush_lock_dir)"
  printf '%s\n' "${dir}/flock" "${dir}/pid"
}

prepush_running_pid() {
  local pid_file
  pid_file="$(prepush_lock_paths | sed -n '2p')"
  [[ -f "$pid_file" ]] || return 1
  local pid
  pid="$(<"$pid_file")"
  [[ -n "$pid" ]] || return 1
  if kill -0 "$pid" 2>/dev/null; then
    printf '%s\n' "$pid"
    return 0
  fi
  return 1
}

# Call once at script start (after cd to repo root).
prepush_acquire_lock() {
  local flock_file pid_file dir wait_sec
  wait_sec="${PREPUSH_LOCK_WAIT_SEC:-0}"
  dir="$(prepush_lock_dir)"
  mkdir -p "$dir"
  mapfile -t _prepush_lock_files < <(prepush_lock_paths)
  flock_file="${_prepush_lock_files[0]}"
  pid_file="${_prepush_lock_files[1]}"

  exec 9>"$flock_file"
  if [[ "$wait_sec" -gt 0 ]]; then
    if ! flock -w "$wait_sec" 9; then
      local other
      other="$(prepush_running_pid || true)"
      echo "::error::pre-push lock busy after ${wait_sec}s${other:+ (other PID ${other})}. Do not stack ./scripts/pre-push.sh and ./scripts/pre-push-changed.sh." >&2
      exit 2
    fi
  elif ! flock -n 9; then
    local other
    other="$(prepush_running_pid || true)"
    echo "::error::Another pre-push is already running${other:+ (PID ${other})}. Wait for it to finish or stop the duplicate — stacking runs wastes CPU and can produce false pass signals when piped to tail." >&2
    exit 2
  fi

  echo "$$" >"$pid_file"
  export PREPUSH_LOCK_HELD=1
}

prepush_release_lock() {
  [[ "${PREPUSH_LOCK_HELD:-}" == 1 ]] || return 0
  local pid_file
  pid_file="$(prepush_lock_paths | sed -n '2p')"
  rm -f "$pid_file"
}