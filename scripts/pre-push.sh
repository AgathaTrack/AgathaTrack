#!/usr/bin/env bash
# Full pre-push verification: staged, resumable, one shared lock per repository.
# Stage bodies, prerequisites and the stage list live in scripts/lib/prepush-stage-defs.sh.
#
#   ./scripts/pre-push.sh                      run every stage: a FULL-SUITE run
#   ./scripts/pre-push.sh --resume            skip stages that passed on this HEAD and tree
#   ./scripts/pre-push.sh --stage NAME        run one stage: a SINGLE-STAGE result, never full-suite
#   ./scripts/pre-push.sh --resume --dry-run  print run/skip per stage; no lock, no writes
#   ./scripts/pre-push.sh --list-stages       print the stage names
#   ./scripts/pre-push.sh --status            report the last run (RUNNING, ORPHAN, DIED, ...)
#   ./scripts/pre-push.sh --state-dir         print this worktree's state directory
#
# Env: PREPUSH_STAGE_TIMEOUT  seconds per stage (default 1800); the stage's process group is ended when exceeded.
#      PREPUSH_STATE_DIR      overrides the state directory (tests).
# Exit: 0 pass · 2 usage or lock busy · 3 prerequisite or stage-list failure · 4 stages passed but the tree changed · 124 stage timeout · else the stage's code.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
PREPUSH_REPO_ROOT="$ROOT"
# shellcheck disable=SC1091
source "$ROOT/scripts/lib/prepush-lock.sh"
# shellcheck disable=SC1091
source "$ROOT/scripts/flutter-sdk.sh"
# shellcheck disable=SC1091
source "$ROOT/scripts/lib/prepush-stage-defs.sh"

MODE=run
STAGE_ARG=""
RESUME=false
DRY_RUN=false
CHILD_STAGE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --list-stages) MODE=list; shift ;;
    --status) MODE=status; shift ;;
    --state-dir) MODE=statedir; shift ;;
    --print-fingerprint) MODE=fingerprint; shift ;;
    --stage) STAGE_ARG="${2:?--stage requires a stage name}"; shift 2 ;;
    --resume) RESUME=true; shift ;;
    --dry-run) DRY_RUN=true; shift ;;
    --run-stage) CHILD_STAGE="${2:?--run-stage requires a stage name}"; shift 2 ;;
    *) echo "pre-push: unknown argument: $1" >&2; exit 2 ;;
  esac
done

# ---------------------------------------------------------------- portable helpers
sha256_short() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum | cut -c1-16; else shasum -a 256 | cut -c1-16; fi
}

# write_atomic PATH — stdin to PATH via a temp file in the same directory, then rename.
write_atomic() {
  local path="$1" tmp
  mkdir -p "$(dirname "$path")"
  tmp="$(mktemp "${path}.XXXXXX")"
  if cat >"$tmp"; then mv -f "$tmp" "$path"; else rm -f "$tmp"; return 1; fi
}

# Per-worktree state: a linked worktree gets its own last-run and markers. The lock stays shared.
state_dir() {
  if [[ -n "${PREPUSH_STATE_DIR:-}" ]]; then
    printf '%s\n' "$PREPUSH_STATE_DIR"
  else
    printf '%s/prepush-state\n' "$(git rev-parse --path-format=absolute --absolute-git-dir)"
  fi
}

# Start time of a process; empty when the pid does not exist.
proc_start() { ps -o lstart= -p "$1" 2>/dev/null | sed 's/^ *//;s/ *$//' || true; }

# Succeeds only when pid is alive, not a zombie, and still the process recorded (guards against PID reuse).
proc_is_live() {
  local pid="$1" want="$2" st
  [[ -n "$pid" ]] || return 1
  st="$(ps -o stat= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
  [[ -n "$st" && "$st" != Z* ]] || return 1
  [[ -z "$want" || "$(proc_start "$pid")" == "$want" ]]
}

# Succeeds when any non-zombie process still belongs to process group $1.
group_has_live_members() {
  [[ -n "${1:-}" ]] || return 1
  ps -eo pgid=,stat= 2>/dev/null | awk -v g="$1" '$1 == g && $2 !~ /^Z/ { found = 1 } END { exit found ? 0 : 1 }'
}

# Ends a process group: SIGTERM, up to 10 s grace, then SIGKILL.
terminate_group() {
  local pgid="$1" i
  [[ -n "$pgid" ]] || return 0
  group_has_live_members "$pgid" || return 0
  kill -TERM -- "-$pgid" 2>/dev/null || true
  for i in 1 2 3 4 5 6 7 8 9 10; do
    group_has_live_members "$pgid" || return 0
    sleep 1
  done
  kill -KILL -- "-$pgid" 2>/dev/null || true
}

# Succeeds when another process holds the lock. The probe takes and releases it on a private descriptor.
lock_is_held() {
  local f
  f="$(prepush_lock_paths | sed -n '1p')"
  [[ -f "$f" ]] || return 1
  if ( exec 8<>"$f"; flock -n 8 ) 2>/dev/null; then return 1; fi
  return 0
}

# ---------------------------------------------------------------- tree fingerprint
# A marker counts only while this value is unchanged. It covers HEAD, the staged and unstaged diff,
# untracked file contents and the environment that changes what a stage validates.
tree_fingerprint() {
  {
    git rev-parse HEAD
    git diff HEAD --no-color --binary
    git ls-files --others --exclude-standard | sort | while IFS= read -r f; do
      printf 'untracked %s\n' "$f"
      if [[ -f "$f" ]]; then cat -- "$f"; fi
    done
    printf 'env node=%s uname=%s flutter=%s\n' "$(node -v 2>/dev/null || echo none)" "$(uname -sm)" "${AGATHA_FLUTTER_VERSION:-unset}"
    # Changes what the server stage validates (schema drift check), so a marker must not carry across it.
    printf 'env schema_check=%s\n' "${PREPUSH_SCHEMA_CHECK:-0}"
    printf 'env PGHOST=%s PGPORT=%s PGDATABASE=%s PGUSER=%s\n' \
      "$(pg_setting PGHOST localhost)" "$(pg_setting PGPORT 5432)" "$(pg_setting PGDATABASE agatha_db)" "$(pg_setting PGUSER user)"
    if [[ -f server/.env ]]; then cat server/.env; fi
  } | sha256_short
}

# ---------------------------------------------------------------- run record
RUNNER_START="$(proc_start "$$")"
SHA=""
RUN_FP=""
RUN_SUITE="single"
RUN_STATUS=""
RUN_STAGE=""
RUN_CODE=""
STAGE_PGID=""
STAGE_START=""

# record STATUS [STAGE] [CODE] — rewrites last-run atomically.
record() {
  RUN_STATUS="$1"
  RUN_STAGE="${2:-$RUN_STAGE}"
  RUN_CODE="${3:-}"
  write_atomic "$(state_dir)/last-run" <<REC
runner_pid=$$
runner_start=$RUNNER_START
sha=$SHA
fp=$RUN_FP
suite=$RUN_SUITE
status=$RUN_STATUS
stage=$RUN_STAGE
stage_pgid=$STAGE_PGID
stage_start=$STAGE_START
code=$RUN_CODE
updated=$(date -u +%FT%TZ)
REC
}

marker_path() { printf '%s/%s/%s.pass\n' "$(state_dir)" "$SHA" "${1//:/__}"; }

# marker_is_valid PATH FP — the marker exists and records exactly this fingerprint.
marker_is_valid() { [[ -f "$1" ]] && grep -qx "fp=$2" "$1"; }

# ---------------------------------------------------------------- status
field() { sed -n "s/^$1=//p" "$2" | tail -n 1; }

show_status() {
  local f status runner_pid runner_start stage pgid sha fullf
  f="$(state_dir)/last-run"
  if [[ ! -f "$f" ]]; then
    echo "pre-push: no run recorded in $(state_dir)"
    return 0
  fi
  status="$(field status "$f")"
  runner_pid="$(field runner_pid "$f")"
  runner_start="$(field runner_start "$f")"
  stage="$(field stage "$f")"
  pgid="$(field stage_pgid "$f")"
  sha="$(field sha "$f")"
  cat "$f"
  if lock_is_held; then echo "lock: held"; else echo "lock: free"; fi
  case "$status" in
    passed | failed | exited)
      echo "RESULT: last run ${status} (stage ${stage})"
      ;;
    *)
      if proc_is_live "$runner_pid" "$runner_start"; then
        echo "RUNNING: runner pid ${runner_pid}, stage ${stage}"
      elif group_has_live_members "$pgid"; then
        echo "ORPHAN: runner ${runner_pid} is gone, but stage '${stage}' still runs in process group ${pgid} and holds the lock. Wait for it, or stop it: kill -TERM -- -${pgid}"
      else
        echo "DIED: runner ${runner_pid} is gone, no stage is running and no exit was recorded (last stage: ${stage}). Resume with: ./scripts/pre-push.sh --resume"
      fi
      ;;
  esac
  fullf="$(state_dir)/${sha}/full-suite.pass"
  if [[ -n "$sha" && -f "$fullf" ]]; then
    echo "full-suite: passed on ${sha} for tree fingerprint $(sed -n 's/^fp=//p' "$fullf")"
  fi
}

# ---------------------------------------------------------------- stage process
# run_stage_group NAME BUDGET — runs one stage in its own process group, bounded by BUDGET seconds.
# Returns the stage's exit code (124 on timeout). Leftover members of the group are ended before returning.
run_stage_group() {
  local name="$1" budget="$2" pid deadline rc=0 w=0
  set -m
  bash "$ROOT/scripts/pre-push.sh" --run-stage "$name" </dev/null &
  pid=$!
  set +m
  STAGE_PGID="$pid"
  STAGE_START="$(date -u +%FT%TZ)"
  record running "$name"
  deadline=$((SECONDS + budget))
  while kill -0 "$pid" 2>/dev/null; do
    if ((SECONDS >= deadline)); then
      echo "::error::pre-push stage '${name}' exceeded ${budget}s; ending its process group ${pid}" >&2
      terminate_group "$pid"
      rc=124
      break
    fi
    sleep 1
  done
  wait "$pid" 2>/dev/null || w=$?
  if ((rc == 0)); then rc=$w; fi
  if group_has_live_members "$pid"; then
    echo "::warning::stage '${name}' left processes behind; ending process group ${pid}" >&2
    terminate_group "$pid"
  fi
  STAGE_PGID=""
  return "$rc"
}

# ---------------------------------------------------------------- signals and exit
on_signal() {
  echo "::error::pre-push interrupted (${1}); ending the stage process group ${STAGE_PGID:-none}" >&2
  terminate_group "$STAGE_PGID"
  case "$1" in INT) exit 130 ;; TERM) exit 143 ;; *) exit 129 ;; esac
}

on_exit() {
  local rc=$?
  if [[ "$RUN_STATUS" == preflight || "$RUN_STATUS" == running ]]; then
    record exited "$RUN_STAGE" "$rc"
  fi
  prepush_release_lock
  exit "$rc"
}

# ---------------------------------------------------------------- child: one stage
if [[ -n "$CHILD_STAGE" ]]; then
  # The runner holds the lock on fd 9. The stage inherits fd 9, so the lock stays held while any stage process lives.
  if ! { : >&9; } 2>/dev/null; then
    echo "pre-push: --run-stage is internal (use ./scripts/pre-push.sh --stage NAME)" >&2
    exit 2
  fi
  run_stage_body "$CHILD_STAGE"
  exit $?
fi

# ---------------------------------------------------------------- read-only modes
case "$MODE" in
  list)
    ALL_STAGES="$(list_stages)" || exit 3
    printf '%s\n' "$ALL_STAGES"
    exit 0
    ;;
  status) show_status; exit 0 ;;
  statedir) state_dir; exit 0 ;;
  fingerprint) SHA="$(git rev-parse HEAD)"; tree_fingerprint; exit 0 ;;
esac

# ---------------------------------------------------------------- stage selection (fails closed)
ALL_STAGES="$(list_stages)" || exit 3
mapfile -t ALL <<<"$ALL_STAGES"
if [[ -n "$STAGE_ARG" ]]; then
  found=false
  for s in "${ALL[@]}"; do [[ "$s" == "$STAGE_ARG" ]] && found=true; done
  if ! $found; then
    echo "pre-push: unknown stage: $STAGE_ARG (see --list-stages)" >&2
    exit 2
  fi
  STAGES=("$STAGE_ARG")
  RUN_SUITE="single"
else
  STAGES=("${ALL[@]}")
  RUN_SUITE="full"
fi

SHA="$(git rev-parse HEAD)"
BUDGET="${PREPUSH_STAGE_TIMEOUT:-1800}"
if [[ ! "$BUDGET" =~ ^[0-9]+$ ]] || ((BUDGET < 1)); then
  echo "pre-push: PREPUSH_STAGE_TIMEOUT must be a positive integer of seconds" >&2
  exit 2
fi

if $DRY_RUN; then
  fp="$(tree_fingerprint)"
  for name in "${STAGES[@]}"; do
    if $RESUME && marker_is_valid "$(marker_path "$name")" "$fp"; then
      echo "skip  $name (passed on this commit and tree)"
    else
      echo "run   $name"
    fi
  done
  exit 0
fi

# ---------------------------------------------------------------- lock, preflight, stages
if ! command -v flock >/dev/null 2>&1; then
  echo "pre-push: flock is required for the shared lock (macOS: brew install flock)" >&2
  exit 2
fi
if lock_is_held; then
  echo "pre-push: another run holds the lock. Check it with: ./scripts/pre-push.sh --status" >&2
fi
prepush_acquire_lock
trap on_exit EXIT
trap 'on_signal INT' INT
trap 'on_signal TERM' TERM
trap 'on_signal HUP' HUP
export PREPUSH_PARENT_LOCK="$$"

rm -f "$(state_dir)/${SHA}/full-suite.pass"   # any new run invalidates the full-suite record
record preflight preflight

# Prerequisites for the selected stages only; a stage that needs nothing runs with no Postgres or Flutter.
NEEDS_PG=false
NEEDS_FLUTTER=false
for name in "${STAGES[@]}"; do
  for need in $(stage_prereqs "$name"); do
    case "$need" in
      postgres) NEEDS_PG=true ;;
      flutter) NEEDS_FLUTTER=true ;;
    esac
  done
done
if $NEEDS_PG; then
  if ! prereq_postgres; then record failed preflight 3; exit 3; fi
  echo "preflight: Postgres reachable (${PGHOST:-from server/.env or localhost}:${PGPORT:-default})"
fi
if $NEEDS_FLUTTER; then
  if ! prereq_flutter; then record failed preflight 3; exit 3; fi
  echo "preflight: Flutter ${AGATHA_FLUTTER_VERSION} ready"
fi

MUTATED=false
FULL_OK=true
for name in "${STAGES[@]}"; do
  fp="$(tree_fingerprint)"
  marker="$(marker_path "$name")"
  if $RESUME && marker_is_valid "$marker" "$fp"; then
    echo "==> skip $name (passed on this commit and tree)"
    continue
  fi
  rm -f "$marker"            # a new attempt starts from "no pass": a failed or interrupted rerun can never be skipped
  RUN_FP="$fp"
  echo "==> [$name] start $(date -u +%H:%M:%S)"
  start=$SECONDS
  rc=0
  run_stage_group "$name" "$BUDGET" || rc=$?
  if ((rc != 0)); then
    record failed "$name" "$rc"
    echo "::error::pre-push stage '${name}' failed (exit ${rc}) after $((SECONDS - start))s. Resume with: ./scripts/pre-push.sh --resume" >&2
    exit "$rc"
  fi
  post="$(tree_fingerprint)"
  if [[ "$post" == "$fp" ]]; then
    printf 'fp=%s\nsha=%s\nseconds=%s\nat=%s\n' "$fp" "$SHA" "$((SECONDS - start))" "$(date -u +%FT%TZ)" | write_atomic "$marker"
  else
    MUTATED=true
    FULL_OK=false
    echo "::warning::stage '${name}' changed the worktree; it is not checkpointed and will rerun on --resume" >&2
  fi
  echo "<== [$name] passed in $((SECONDS - start))s"
done

if [[ "$RUN_SUITE" == "single" ]]; then
  record passed "${STAGES[0]}" 0
  echo "SINGLE-STAGE PASSED: ${STAGES[0]} on ${SHA}. This is not a full-suite result."
  exit 0
fi
if $FULL_OK; then
  record passed done 0
  final_fp="$(tree_fingerprint)"
  printf 'fp=%s\nsha=%s\nat=%s\n' "$final_fp" "$SHA" "$(date -u +%FT%TZ)" | write_atomic "$(state_dir)/${SHA}/full-suite.pass"
  echo "FULL-SUITE PASSED on ${SHA} (tree fingerprint ${final_fp})"
  # The full suite covers the changed-files gate: write the pass record babysit+ reads
  # (scripts/lib/prepush-pass-stamp.sh; clean tracked tree and unchanged HEAD only).
  # shellcheck source=scripts/lib/prepush-pass-stamp.sh
  source "$ROOT/scripts/lib/prepush-pass-stamp.sh"
  pass_merge_base="$(prepush_pass_merge_base || true)"
  if [[ -n "$pass_merge_base" ]] && prepush_pass_record "$SHA" "$pass_merge_base"; then
    echo "  Recorded pass for ${SHA}: babysit+ will not re-run pre-push on this clean SHA"
  fi
  exit 0
fi
record passed done 0
echo "STAGES PASSED but the worktree changed during the run: full-suite NOT recorded. Run --resume to validate the final tree." >&2
exit 4
