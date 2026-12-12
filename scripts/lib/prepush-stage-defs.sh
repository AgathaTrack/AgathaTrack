# Stage definitions for scripts/pre-push.sh. Sourced by the runner, never executed.
#
#   list_stages            the ordered stage names (fails closed: returns 3 on a bad shard manifest)
#   stage_prereqs NAME     prerequisites for one stage: "postgres", "flutter" or nothing
#   run_stage_body NAME    the stage's commands; the runner calls it in its own process group
#   prereq_postgres        bounded readiness probe; never exports PG* variables
#   prereq_flutter         pinned Flutter SDK on PATH

static_stage_names() {
  printf '%s\n' governance server pipeline unreached flutter-codegen flutter-analyze
}

list_stages() {
  local out shards name
  out="$(static_stage_names)" || return 3
  if ! shards="$(node scripts/ci/flutter-shards.mjs list)"; then
    echo "pre-push: cannot read the Flutter shard manifest (node scripts/ci/flutter-shards.mjs list failed)" >&2
    return 3
  fi
  if [[ -z "$shards" ]]; then
    echo "pre-push: the Flutter shard manifest is empty; refusing to run without shards" >&2
    return 3
  fi
  while IFS= read -r name; do
    if [[ ! "$name" =~ ^[a-z0-9_-]+$ ]]; then
      echo "pre-push: invalid shard name in the manifest: '$name'" >&2
      return 3
    fi
    out="${out}"$'\n'"flutter-shard:${name}"
  done <<< "$shards"
  out="${out}"$'\n'"format"
  printf '%s\n' "$out"
}

stage_prereqs() {
  case "$1" in
    server) echo postgres ;;
    flutter-codegen | flutter-analyze | flutter-shard:* | format) echo flutter ;;
    *) : ;;
  esac
}

# Value of one PG* setting with the precedence the server uses: the process environment first
# (even when empty, as dotenv treats it), then server/.env (dotenv never overrides), then the default.
pg_setting() {
  local key="$1" def="$2" val=""
  if [[ -n "${!key+set}" ]]; then
    printf '%s' "${!key}"
    return 0
  fi
  if [[ -f server/.env ]]; then
    val="$(sed -n "s/^${key}=//p" server/.env | tail -n 1)"
    val="${val%\"}"; val="${val#\"}"; val="${val%\'}"; val="${val#\'}"
  fi
  printf '%s' "${val:-$def}"
}

prereq_postgres() {
  local host port i
  host="$(pg_setting PGHOST localhost)"
  port="$(pg_setting PGPORT 5432)"
  if pg_port_open "$host" "$port"; then
    return 0
  fi
  # Only the managed local cluster (localhost:5432) is started; any other port is left alone.
  if [[ "$port" == 5432 ]] && [[ "$host" == localhost || "$host" == 127.0.0.1 ]]; then
    echo "preflight: Postgres not reachable on ${host}:${port}; trying: sudo -n pg_ctlcluster 16 main start" >&2
    sudo -n pg_ctlcluster 16 main start >/dev/null 2>&1 || true
  fi
  for i in $(seq 1 20); do
    if pg_port_open "$host" "$port"; then
      return 0
    fi
    sleep 0.5
  done
  echo "::error::preflight: Postgres not reachable on ${host}:${port}. The server stage needs it; start it (sudo pg_ctlcluster 16 main start) and rerun." >&2
  return 1
}

# Bounded readiness: the port accepts a TCP connection. The stage reports any database error itself.
pg_port_open() {
  (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null
}

prereq_flutter() {
  agatha_flutter_use
  agatha_flutter_verify
}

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
