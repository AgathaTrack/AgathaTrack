#!/usr/bin/env bash
# Full pre-push verification — staged and resumable.
#
# Modes:
#   ./scripts/pre-push.sh                      run every stage in order
#   ./scripts/pre-push.sh --resume            skip stages already passed on this commit with the same tree
#   ./scripts/pre-push.sh --stage NAME        run one stage (names: --list-stages)
#   ./scripts/pre-push.sh --resume --dry-run  print what would run or be skipped; no lock, no changes
#   ./scripts/pre-push.sh --list-stages       print stage names
#   ./scripts/pre-push.sh --status            report the last run; says DIED if its process is gone
#
# Every stage runs in its own process with a time budget (PREPUSH_STAGE_TIMEOUT, default 1800s).
# State lives in <git-common-dir>/prepush-state (override with PREPUSH_STATE_DIR, used by tests).
# Single source of truth; docs/rules point here instead of duplicating commands.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
PREPUSH_REPO_ROOT="$ROOT"
# shellcheck disable=SC1091
source "$ROOT/scripts/lib/prepush-lock.sh"
# shellcheck disable=SC1091
source "$ROOT/scripts/flutter-sdk.sh"

MODE=run
STAGE_ARG=""
RESUME=false
DRY_RUN=false
CHILD_STAGE=""   # internal: set by the parent when it runs one stage in its own process
while [[ $# -gt 0 ]]; do
  case "$1" in
    --list-stages) MODE=list; shift ;;
    --status) MODE=status; shift ;;
    --print-fingerprint) MODE=fingerprint; shift ;;
    --stage) STAGE_ARG="${2:?--stage requires a stage name}"; shift 2 ;;
    --resume) RESUME=true; shift ;;
    --dry-run) DRY_RUN=true; shift ;;
    --run-stage) CHILD_STAGE="${2:?--run-stage requires a stage name}"; shift 2 ;;
    *) echo "pre-push: unknown argument: $1" >&2; exit 2 ;;
  esac
done

# ---------------------------------------------------------------- stage bodies
stage_governance() {
  node scripts/check_file_size.js
  node scripts/check_hardcoded_shell_return_to.js
  bash scripts/check_frozen_domain_boundaries.sh
  bash scripts/check_care_item_boundary.sh
  node scripts/check_feature_imports.js
  node --test scripts/check_feature_imports.test.js
  node scripts/validate_execute_plan_snapshot.js .agents/plans/_example.v2.snapshot.json
  node scripts/validate_execute_plan_snapshot.js --drift-test
  node --test scripts/execute_plan_runtime.test.js
  node --test scripts/lib/env_proxy_reexec.test.js
  node --test scripts/lib/env_proxy_agent_clis.test.js
  node --test scripts/uat_queue_runtime.test.js
  node --test scripts/uat_queue_sync.test.js
  node --test scripts/babysit_merge_preflight.test.js
  node --test scripts/babysit_merge_preflight_coordination.test.js scripts/universal_babysit_merge.test.js scripts/babysit_merge_gates_lib.test.js
  node --test scripts/uat_coordinator_payload.test.js
  node --test scripts/ci/evaluate-uat-promote-hold.test.js
  node --test scripts/ci/resolve-promote-commit-sha.test.js
  node --test scripts/ci/assert-ci-gate.test.js
  node --test scripts/ci/ci-scope.test.js
  node --test scripts/ci/public-access-smoke-lib.test.js scripts/ci/prod-post-deploy-smoke.test.js
  node --test e2e/scripts/select-affected-specs.test.mjs
  node --test scripts/babysit_uat_shard_risk.test.mjs
  node --test scripts/lib/prepush-lock.test.mjs scripts/lib/prepush-stages.test.mjs
  node --test scripts/quality/generate-scorecard-metrics.test.mjs
  node scripts/quality/generate-scorecard-metrics.mjs --write-scorecard
  node scripts/quality/generate-scorecard-metrics.mjs --check
  node scripts/ci/flutter-shards.mjs check
  node --test scripts/ci/flutter-shards.test.mjs scripts/ci/flutter-shard-runner.test.mjs
  node scripts/check_cursor_fast_model_ban.js
  node --test scripts/lib/cursor_implementation_model.test.js
  node scripts/check_skill_frontmatter.js
  node scripts/check_delivery_issue_skill.js
  node --test scripts/check_delivery_issue_skill.test.js
  node scripts/check_analyse_issue_skill.js
  node --test scripts/check_analyse_issue_skill.test.js
  node scripts/check_ship_issue_skill.js
  node --test scripts/check_ship_issue_skill.test.js
  node --test scripts/check_babysit_skill_family.test.js
  node --test scripts/github_issue_workflow.test.js
  node --test scripts/db/normalize-schema-dump.test.js
  node --test scripts/db/regenerate-canonical.test.js
  node scripts/db/check-migration-manifest.js
  local merge_base
  merge_base="$(RESOLVE_MERGE_BASE_LABEL=pre-push bash scripts/db/lib/resolve-schema-merge-base.sh)"
  node scripts/db/check-migration-canonical-freshness.js --base-ref "$merge_base"
  node --test scripts/db/migration-governance-lib.test.js
  node scripts/check_occurrence_writes.js
  node e2e/scripts/check_bdd_coverage.js
  node scripts/ci/run-governance-gate.mjs bdd-priority-tags
  bash scripts/ci/check-uat-ssh-action-pin.sh
  bash scripts/ci/shellcheck-uat-deploy-scripts.sh
  bash scripts/ci/assert-prod-deploy-db-commands.sh
}

stage_server() {
  (
    cd server
    node ../scripts/npm_audit_gate.js --package server
    npm test -- --forceExit
  )
}

stage_pipeline() {
  node scripts/ci/run-issue-pipeline-v2-tests.mjs
  node --test scripts/pipeline_claude_run_lib.test.js scripts/pipeline_runners/claude.test.js
}

stage_unreached() {
  node --test \
    scripts/babysit_sync_base.test.js \
    scripts/check_docs_canonical.test.js \
    scripts/check_docs_canonical_instructions.test.js \
    scripts/ci/classify-uat-smoke-failure.test.js \
    scripts/ci/evaluate-uat-queue-recovery.test.js \
    scripts/ci/uat-post-deploy-smoke.test.js \
    scripts/ci/uat-promote-tag-job-skipped.test.js \
    scripts/cursor_launch_model_audit.test.js \
    scripts/lib/aat_autoskip_eligibility.test.js \
    scripts/lib/aat_prod_gate.test.js \
    scripts/lib/auto_babysit_scope.test.js \
    scripts/lib/cursor_launch_model_audit_lib.test.js \
    scripts/lib/dependabot_batch_payload.test.js \
    scripts/uat_coordinator_bootstrap.test.js \
    scripts/uat_deploy_run_resolve.test.js \
    scripts/uat_queue_apply.test.js
}

stage_flutter_codegen() {
  (cd flutter_app && dart run build_runner build --delete-conflicting-outputs)
}

stage_flutter_analyze() {
  (cd flutter_app && flutter analyze --no-fatal-warnings --no-fatal-infos)
}

stage_flutter_shard() {
  (cd flutter_app && bash scripts/run_tests_ci_shard.sh "$1")
}

stage_format() {
  node scripts/ci/run-governance-gate.mjs dart-format
}

run_stage_body() {
  case "$1" in
    governance) stage_governance ;;
    server) stage_server ;;
    pipeline) stage_pipeline ;;
    unreached) stage_unreached ;;
    flutter-codegen) stage_flutter_codegen ;;
    flutter-analyze) stage_flutter_analyze ;;
    flutter-shard:*) stage_flutter_shard "${1#flutter-shard:}" ;;
    format) stage_format ;;
    *) echo "pre-push: unknown stage: $1 (see --list-stages)" >&2; return 2 ;;
  esac
}

# ---------------------------------------------------------------- stage plan
list_stages() {
  printf '%s\n' governance server pipeline unreached flutter-codegen flutter-analyze
  node scripts/ci/flutter-shards.mjs list | sed 's/^/flutter-shard:/'
  printf '%s\n' format
}

# ---------------------------------------------------------------- state
state_dir() {
  if [[ -n "${PREPUSH_STATE_DIR:-}" ]]; then
    printf '%s\n' "$PREPUSH_STATE_DIR"
  else
    printf '%s/prepush-state\n' "$(git rev-parse --path-format=absolute --git-common-dir)"
  fi
}

# Hash of HEAD, the staged and unstaged diff, and untracked file contents.
# A stage's pass marker counts only while this value is unchanged.
tree_fingerprint() {
  {
    git rev-parse HEAD
    git diff HEAD --no-color
    git ls-files --others --exclude-standard | sort | while IFS= read -r f; do
      printf 'untracked %s\n' "$f"
      sha256sum -- "$f" 2>/dev/null || true
    done
  } | sha256sum | cut -c1-16
}

# write_run key=value ...  — rewrites last-run (pid, sha and time are added).
write_run() {
  local sd
  sd="$(state_dir)"
  mkdir -p "$sd"
  {
    printf 'pid=%s\n' "$$"
    printf 'sha=%s\n' "$SHA"
    printf 'updated=%s\n' "$(date -u +%FT%TZ)"
    local kv
    for kv in "$@"; do printf '%s\n' "$kv"; done
  } >"$sd/last-run"
}

show_status() {
  local f
  f="$(state_dir)/last-run"
  if [[ ! -f "$f" ]]; then
    echo "pre-push: no run recorded in $(state_dir)"
    return 0
  fi
  cat "$f"
  local status pid stage
  status="$(sed -n 's/^status=//p' "$f")"
  pid="$(sed -n 's/^pid=//p' "$f")"
  stage="$(sed -n 's/^stage=//p' "$f")"
  if [[ "$status" == running ]]; then
    if kill -0 "$pid" 2>/dev/null; then
      echo "RUNNING: pid $pid, stage ${stage}"
    else
      echo "DIED: pid $pid is gone and no exit was recorded (last stage: ${stage}). Resume with: ./scripts/pre-push.sh --resume"
    fi
  fi
}

# ---------------------------------------------------------------- preflight
pg_up() {
  (exec 3<>"/dev/tcp/${PGHOST}/${PGPORT}") 2>/dev/null
}

prepush_preflight() {
  export PGUSER="${PGUSER:-user}" PGPASSWORD="${PGPASSWORD:-password}"
  export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}" PGDATABASE="${PGDATABASE:-agatha_db}"
  if pg_up; then
    echo "preflight: Postgres up on ${PGHOST}:${PGPORT}"
    return 0
  fi
  echo "preflight: Postgres not reachable; trying: sudo pg_ctlcluster 16 main start"
  sudo -n pg_ctlcluster 16 main start >/dev/null 2>&1 || true
  local _i
  for _i in $(seq 1 20); do
    if pg_up; then
      echo "preflight: Postgres up on ${PGHOST}:${PGPORT}"
      return 0
    fi
    sleep 0.5
  done
  if [[ "${PREPUSH_ALLOW_NO_DB:-}" == 1 ]]; then
    echo "preflight: WARNING Postgres unreachable; DB integration suites will fail (PREPUSH_ALLOW_NO_DB=1)"
    return 0
  fi
  echo "::error::preflight: Postgres not reachable on ${PGHOST}:${PGPORT}. Start it with: sudo pg_ctlcluster 16 main start (or set PREPUSH_ALLOW_NO_DB=1 to skip DB suites)." >&2
  exit 3
}

# ---------------------------------------------------------------- child: one stage
if [[ -n "$CHILD_STAGE" ]]; then
  if [[ -z "${PREPUSH_PARENT_LOCK:-}" ]]; then
    echo "pre-push: --run-stage is internal; use --stage NAME" >&2
    exit 2
  fi
  run_stage_body "$CHILD_STAGE"
  exit $?
fi

# ---------------------------------------------------------------- read-only modes
case "$MODE" in
  list) list_stages; exit 0 ;;
  status) show_status; exit 0 ;;
  fingerprint) tree_fingerprint; exit 0 ;;
esac

ALL_STAGES=()
mapfile -t ALL_STAGES < <(list_stages)
STAGES=("${ALL_STAGES[@]}")
if [[ -n "$STAGE_ARG" ]]; then
  found=false
  for s in "${ALL_STAGES[@]}"; do [[ "$s" == "$STAGE_ARG" ]] && found=true; done
  if ! $found; then
    echo "pre-push: unknown stage: $STAGE_ARG (see --list-stages)" >&2
    exit 2
  fi
  STAGES=("$STAGE_ARG")
fi

if $DRY_RUN; then
  SHA="$(git rev-parse HEAD)"
  fp="$(tree_fingerprint)"
  for name in "${STAGES[@]}"; do
    marker="$(state_dir)/$SHA/${name//:/__}.pass"
    if $RESUME && [[ -f "$marker" ]] && grep -q "^fp=$fp " "$marker"; then
      echo "skip  $name (passed on this commit and tree)"
    else
      echo "run   $name"
    fi
  done
  exit 0
fi

# ---------------------------------------------------------------- lock, record, run
prepush_acquire_lock
SHA="$(git rev-parse HEAD)"
CUR_STAGE=""

on_exit() {
  local rc=$?
  if [[ "$(sed -n 's/^status=//p' "$(state_dir)/last-run" 2>/dev/null)" == running ]]; then
    write_run "stage=${CUR_STAGE}" "status=exited" "code=${rc}"
  fi
  prepush_release_lock
}
trap on_exit EXIT
export PREPUSH_PARENT_LOCK="$$"

agatha_flutter_use
agatha_flutter_verify
prepush_preflight

BUDGET="${PREPUSH_STAGE_TIMEOUT:-1800}"
for name in "${STAGES[@]}"; do
  fp="$(tree_fingerprint)"
  marker="$(state_dir)/$SHA/${name//:/__}.pass"
  if $RESUME && [[ -f "$marker" ]] && grep -q "^fp=$fp " "$marker"; then
    echo "==> skip $name (passed on this commit and tree)"
    continue
  fi
  CUR_STAGE="$name"
  write_run "stage=${name}" "status=running"
  echo "==> [$name] start $(date -u +%H:%M:%S)"
  start=$SECONDS
  rc=0
  timeout --kill-after=30 "$BUDGET" bash "$ROOT/scripts/pre-push.sh" --run-stage "$name" || rc=$?
  if [[ $rc -ne 0 ]]; then
    write_run "stage=${name}" "status=failed" "code=${rc}"
    echo "::error::pre-push stage '$name' failed (exit $rc) after $((SECONDS - start))s. Resume with: ./scripts/pre-push.sh --resume" >&2
    exit "$rc"
  fi
  echo "<== [$name] passed in $((SECONDS - start))s"
  mkdir -p "$(state_dir)/$SHA"
  printf 'fp=%s seconds=%s\n' "$fp" "$((SECONDS - start))" >"$marker"
done

write_run "stage=done" "status=passed"
echo "✓ pre-push passed (${#STAGES[@]} stage(s) in this run; full run = all stages)"
