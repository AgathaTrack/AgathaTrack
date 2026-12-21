#!/usr/bin/env bash
# Changed-files pre-push — default during agent iteration.
# Runs a minimal subset based on git diff vs merge-base (origin/main).
#
# Usage:
#   ./scripts/pre-push-changed.sh           # vs origin/main
#   ./scripts/pre-push-changed.sh --full    # delegate to pre-push.sh (same flock as pre-push.sh)
#   ./scripts/pre-push-changed.sh --e2e-shards 3,8   # run listed pre-UAT shards (stack must be up)
#   ./scripts/pre-push-changed.sh --e2e-specs playwright/tests/foo.spec.ts  # PR-leg repro (stack up)
#   ./scripts/pre-push-changed.sh --ci-loop-override "reproduced vet locally"
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
# shellcheck disable=SC1091
source "$ROOT/scripts/flutter-sdk.sh"
agatha_flutter_use
agatha_flutter_verify
# shellcheck source=scripts/ci/ci-scope-lib.sh
source "$ROOT/scripts/ci/ci-scope-lib.sh"

E2E_SHARDS=""
E2E_SPECS=()
CI_LOOP_EXTRA=()
ARGS=()
RUN_FULL=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --full)
      RUN_FULL=true
      shift
      ;;
    --e2e-shards)
      E2E_SHARDS="${2:?--e2e-shards requires comma-separated shard indices}"
      shift 2
      ;;
    --e2e-specs)
      shift
      while [[ $# -gt 0 && "$1" != --* ]]; do
        E2E_SPECS+=("$1")
        shift
      done
      ;;
    --ci-loop-override)
      CI_LOOP_EXTRA=(--ci-loop-override "${2:?--ci-loop-override requires a reason}")
      shift 2
      ;;
    *)
      ARGS+=("$1")
      shift
      ;;
  esac
done
set -- "${ARGS[@]}"

if $RUN_FULL; then
  node "$ROOT/scripts/ci/check-ci-loop-label.mjs" "${CI_LOOP_EXTRA[@]}"
  exec "$ROOT/scripts/pre-push.sh"
fi

PREPUSH_REPO_ROOT="$ROOT"
# shellcheck disable=SC1091
source "$ROOT/scripts/lib/prepush-lock.sh"
prepush_acquire_lock
trap prepush_release_lock EXIT

PREPUSH_PARITY_RUN=0

run_prepush_gate() {
  echo "==> Gate: $1"
  node "$ROOT/scripts/ci/run-governance-gate.mjs" "$1"
  PREPUSH_PARITY_RUN=$((PREPUSH_PARITY_RUN + 1))
}

node "$ROOT/scripts/ci/check-ci-loop-label.mjs" "${CI_LOOP_EXTRA[@]}"

START_SHA="$(git rev-parse HEAD)"
MERGE_BASE="$(RESOLVE_MERGE_BASE_LABEL=pre-push-changed bash "$ROOT/scripts/db/lib/resolve-schema-merge-base.sh")"
CHANGED="$(git diff --name-only "$MERGE_BASE" HEAD 2>/dev/null; git diff --name-only; git diff --cached --name-only)" 
CHANGED="$(echo "$CHANGED" | sort -u | grep -v '^$' || true)"

if [[ -z "$CHANGED" ]]; then
  echo "No changed files detected — running governance gates only"
  run_prepush_gate file-size
  run_prepush_gate bdd-priority-tags
  node e2e/scripts/check_bdd_coverage.js
  node e2e/scripts/check_test_quality.js --report-only
  node e2e/scripts/validate-shard-manifest.mjs --report-only
  node e2e/scripts/check-smoke-tags.mjs
  HEAD_SHA="$(git rev-parse --short HEAD)"
  PARITY_TOTAL="$PREPUSH_PARITY_RUN"
  node "$ROOT/scripts/ci/prepush-parity-summary.mjs" --emit --run "$PREPUSH_PARITY_RUN" --total "$PARITY_TOTAL" --sha "$HEAD_SHA"
  exit 0
fi

echo "Changed files ($(echo "$CHANGED" | wc -l)):"
echo "$CHANGED" | sed 's/^/  /'

bash "$ROOT/scripts/check_ui_touch_reminder.sh" "$MERGE_BASE" || true

docs_touched=false
if echo "$CHANGED" | grep -qE '^docs/'; then
  docs_touched=true
  run_prepush_gate docs-validation
fi

needs_governance=false
needs_server=false
needs_flutter=false
needs_schema=false

ci_scope_classify_paths "$CHANGED"

if [[ "$CI_SCOPE_FORCE_FULL" == true ]]; then
  needs_governance=true
  needs_server=true
  needs_flutter=true
elif ci_scope_run_backend; then
  needs_server=true
  needs_governance=true
fi

if [[ "$CI_SCOPE_HAS_FLUTTER" == true ]]; then
  needs_flutter=true
  needs_governance=true
fi

while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  case "$f" in
    db/migrations/*|db/schema/*|scripts/db/*|e2e/scripts/bootstrap-db.sh)
      needs_schema=true
      needs_governance=true
      ;;
    # Issue pipeline v2 runtime: explicit so the v2 suite cannot be skipped by a later scripts/* carve-out.
    scripts/pipeline_runners/*|.github/pipeline-agents.json|.github/workflows/issue-pipeline-v2.yml)
      needs_governance=true
      ;;
    scripts/*|.github/*|docs/agent-efficiency*|docs/architecture/index.md)
      needs_governance=true
      ;;
    e2e/playwright/tests/organisation*.spec.ts|e2e/playwright/tests/foster*.spec.ts|e2e/playwright/tests/adoption.spec.ts|e2e/playwright/tests/fostering*.spec.ts|e2e/playwright/tests/org.*.spec.ts)
      needs_governance=true
      ;;
    e2e/*)
      needs_governance=true
      ;;
    .cursor/*)
      # config only — no product tests
      ;;
    *)
      if [[ "$CI_SCOPE_ONLY_DOCS" != true ]]; then
        needs_governance=true
      fi
      ;;
  esac
done <<< "$CHANGED"

# Docs-only or scripts-infra with no server/flutter still need governance.
if [[ "$CI_SCOPE_ONLY_DOCS" == true ]] || { ! ci_scope_server_touch && [[ "$CI_SCOPE_HAS_FLUTTER" != true ]]; }; then
  needs_governance=true
fi

run_governance() {
  echo "==> Governance"
  run_prepush_gate bdd-priority-tags
  run_prepush_gate file-size
  node scripts/check_hardcoded_shell_return_to.js
  run_prepush_gate frozen-boundaries
  bash scripts/check_care_item_boundary.sh
  run_prepush_gate feature-imports
  node --test scripts/check_feature_imports.test.js
  run_prepush_gate prepush-runner-tests
  node scripts/validate_execute_plan_snapshot.js .agents/plans/_example.v2.snapshot.json
  node scripts/validate_execute_plan_snapshot.js --drift-test
  node --test scripts/execute_plan_runtime.test.js
  node --test scripts/test/execute_plan_scope.test.js
  node --test scripts/test/execute_plan_launch.test.js
  node --test scripts/test/execute_plan_github.test.js scripts/test/execute_plan_github_ccr.test.js
  node --test scripts/test/execute_plan_approval.test.js
  node --test scripts/test/execute_plan_ack.test.js
  node --test scripts/test/execute_plan_snapshot_v2.test.js
  node --test scripts/test/execute_plan_scope_run.test.js
  node --test scripts/test/execute_plan_scenarios.test.js
  node --test scripts/test/execute_plan_status.test.js
  node --test scripts/test/execute_plan_observe.test.js
  node --test scripts/test/execute_plan_tick.test.js
  node --test scripts/test/execute_plan_uat.test.js
  node --test scripts/test/execute_plan_driver_actions.test.js
  node --test scripts/test/execute_plan_driver_plans.test.js
  node --test scripts/test/execute_plan_driver_workflow.test.js
  node --test scripts/test/execute_plan_driver_trigger.test.js
  node --test scripts/test/resolve_prod_dispatch_guard.test.js
  node --test scripts/test/main_ancestry.test.js
  node --test scripts/test/launch_cursor_agent_bot_env.test.js
  node --test scripts/test/execute_plan_approve.test.js
  node --test scripts/test/execute_plan_pipeline_approve.test.js
  node --test scripts/test/execute_plan_own_files.test.js
  node --test scripts/lib/uat_coordination_issue.test.js
  node --test scripts/ci/resolve-promote-commit-sha.test.js
  node --test scripts/ci/assert-ci-gate.test.js
  node --test scripts/ci/governance-blocking-steps.test.mjs
  node --test scripts/ci/prepush-parity.test.mjs
  node --test scripts/ci/check-ci-retry-budget-refs.test.mjs
  node --test scripts/ci/ci-scope.test.js
  node --test scripts/ci/public-access-smoke-lib.test.js scripts/ci/prod-post-deploy-smoke.test.js
  node --test e2e/scripts/select-affected-specs.test.mjs
  node --test scripts/quality/generate-scorecard-metrics.test.mjs
  node scripts/quality/generate-scorecard-metrics.mjs --write-scorecard
  node scripts/quality/generate-scorecard-metrics.mjs --check
  node scripts/ci/flutter-shards.mjs check
  node --test scripts/ci/flutter-shards.test.mjs scripts/ci/flutter-shard-runner.test.mjs
  node --test scripts/ci/detect-deploy-package-changed.test.js
  node scripts/check_cursor_fast_model_ban.js
  node scripts/check_secondary_review_config.js
  node --test scripts/lib/agent_usage_report_lib.test.js scripts/lib/agent_usage_report_window.test.js scripts/lib/agent_usage_report_comparison.test.js
  node scripts/check_skill_frontmatter.js
  node scripts/check_delivery_issue_skill.js
  node --test scripts/check_babysit_skill_family.test.js
  node --test scripts/babysit_pr_reviews.test.js scripts/babysit_pr_reviews_lifecycle.test.js scripts/babysit_pr_reviews_gate.test.js scripts/babysit_pr_reviews_quiescence_gate.test.js scripts/ccr_gh_shim.test.js scripts/babysit_pr_reviews_transport.test.js scripts/babysit_rest_snapshot_lib.test.js scripts/pr_review_request.test.js scripts/pr_review_request_restart.test.js scripts/lib/pr_review_request_lib.test.js scripts/codex_review_adapter.test.js scripts/secondary_review_eval.test.js scripts/secondary_review_claude.test.js scripts/check_secondary_review_config.test.js scripts/secondary_review_config.test.js scripts/lib/secondary_review_request_lib.test.js scripts/lib/secondary_review_claude_lib.test.js scripts/lib/secondary_review_controls.test.js scripts/test/dispatch_pr_handler_relay.test.js scripts/test/ci_pr_eligibility.test.js
  node scripts/validate_openapi.js
  node --test scripts/validate_openapi.test.js
  run_prepush_gate eslint
  node --test scripts/validate_eslint.test.js
  node --test scripts/lib/env_proxy_reexec.test.js
  node --test scripts/lib/env_proxy_agent_clis.test.js
  run_prepush_gate issue-pipeline-v2-tests
  node --test scripts/db/normalize-schema-dump.test.js
  node --test scripts/db/regenerate-canonical.test.js
  bash scripts/test/require-non-prod-wrappers.test.sh
  node scripts/db/check-migration-manifest.js
  FRESHNESS_EXTRA=()
  while IFS= read -r _path; do
    [[ -z "$_path" ]] && continue
    FRESHNESS_EXTRA+=(--extra-path "$_path")
  done <<< "$CHANGED"
  node scripts/db/check-migration-canonical-freshness.js --base-ref "$MERGE_BASE" "${FRESHNESS_EXTRA[@]}"
  node --test scripts/db/migration-governance-lib.test.js
  node scripts/check_migration_sql_transactions.js
  node scripts/check_occurrence_writes.js
  node scripts/check_pg_pool_bootstrap.js
  node scripts/check_cpanel_startup_entry.js
  node --test scripts/check_cpanel_startup_entry.test.js
  # Script test files without another gate (#2784); mirrors the CI step in _reusable-test.yml.
  node --test \
    scripts/babysit_sync_base.test.js \
    scripts/check_analyse_issue_skill.test.js \
    scripts/check_docs_canonical.test.js \
    scripts/check_docs_canonical_instructions.test.js \
    scripts/check_ship_issue_skill.test.js \
    scripts/ci/classify-uat-smoke-failure.test.js \
    scripts/ci/uat-post-deploy-smoke.test.js \
    scripts/ci/uat-promote-tag-job-skipped.test.js \
    scripts/cursor_launch_model_audit.test.js \
    scripts/lib/aat_autoskip_eligibility.test.js \
    scripts/lib/aat_prod_gate.test.js \
    scripts/lib/auto_babysit_scope.test.js \
    scripts/lib/cursor_implementation_model.test.js \
    scripts/lib/cursor_launch_model_audit_lib.test.js \
    scripts/lib/dependabot_batch_payload.test.js
  run_prepush_gate bdd-coverage
  node e2e/scripts/check_test_quality.js --report-only
  node e2e/scripts/validate-shard-manifest.mjs --report-only
  node e2e/scripts/check-smoke-tags.mjs
  node --test scripts/babysit_uat_shard_risk.test.mjs
  node --test scripts/e2e_debug_resolve.test.mjs
  node --test scripts/e2e_debug_status.test.mjs
  node --test scripts/babysit_merge_preflight.test.js
  node --test scripts/babysit_merge_preflight_coordination.test.js scripts/universal_babysit_merge.test.js scripts/babysit_merge_gates_lib.test.js
  bash scripts/ci/check-uat-ssh-action-pin.sh
  bash scripts/ci/shellcheck-uat-deploy-scripts.sh
  bash scripts/ci/assert-prod-deploy-db-commands.sh
}

# pubspec.yaml: allow only dependency/dev_dependency version lines (not SDK, assets, flutter:, …).
pubspec_yaml_dependency_only_diff() {
  local diff line
  diff="$(git diff "$MERGE_BASE" HEAD -- flutter_app/pubspec.yaml 2>/dev/null || true)"
  diff+="$(git diff -- flutter_app/pubspec.yaml 2>/dev/null || true)"
  diff+="$(git diff --cached -- flutter_app/pubspec.yaml 2>/dev/null || true)"
  [[ -n "$diff" ]] || return 0
  while IFS= read -r line; do
    [[ "$line" =~ ^[+-] ]] || continue
    [[ "$line" =~ ^[+-]{3} ]] && continue
    [[ "$line" =~ ^[+-][[:space:]]+(dependencies|dev_dependencies|dependency_overrides):[[:space:]]*$ ]] && continue
    # Indented package pins: "  foo: ^1.2.3" or "  foo:"
    [[ "$line" =~ ^[+-][[:space:]]+[a-zA-Z0-9_]+:[[:space:]] ]] && continue
    return 1
  done <<< "$diff"
  return 0
}

# True when every changed path is a dependency manifest (weekly batch / Dependabot).
changed_paths_manifest_only_deps() {
  local f
  while IFS= read -r f; do
    [[ -z "$f" ]] && continue
    case "$f" in
      flutter_app/pubspec.yaml | flutter_app/pubspec.lock) ;;
      server/package.json | server/package-lock.json) ;;
      e2e/package.json | e2e/package-lock.json) ;;
      *) return 1 ;;
    esac
  done <<< "$CHANGED"
  if echo "$CHANGED" | grep -q '^flutter_app/pubspec.yaml$'; then
    pubspec_yaml_dependency_only_diff || return 1
  fi
  return 0
}

run_server() {
  echo "==> Server tests"
  (
    cd server
    # Run domain tests matching changed paths when possible
    local jest_args=()
    while IFS= read -r f; do
      case "$f" in
        server/test/*.test.js) jest_args+=("$(basename "$f")") ;;
        server/test/*/*) jest_args+=("${f#server/}") ;;
        server/routes/pets/*) jest_args+=("test/pets/") ;;
        server/routes/auth/*) jest_args+=("test/auth/") ;;
        server/routes/organizations/*) jest_args+=("test/organizations/") ;;
        server/routes/healthEntries/*) jest_args+=("healthEntries.test.js") ;;
      esac
    done <<< "$CHANGED"
    if [[ ${#jest_args[@]} -gt 0 ]]; then
      # dedupe
      local unique
      unique="$(printf '%s\n' "${jest_args[@]}" | sort -u | tr '\n' ' ')"
      echo "    jest $unique"
      # In band like `npm test` and CI: the care DB suites share one database
      # and the global care tick, so parallel workers interfere.
      npx jest -c jest.config.active.cjs --env=node --runInBand --forceExit --passWithNoTests $unique
    else
      npx jest -c jest.config.active.cjs --env=node --runInBand --forceExit
    fi
    echo "    policy coverage ratchet"
    npm run test:policy-coverage
  )
}

run_flutter() {
  echo "==> Flutter"
  run_prepush_gate dart-format
  (
    cd flutter_app
    # Always generate: analyze and tests need the generated mocks, and a forced-full run (for example a
    # .github/** change) reaches this block without any pubspec change. pre-push.sh does the same.
    dart run build_runner build --delete-conflicting-outputs
    flutter analyze --no-fatal-warnings --no-fatal-infos
    if changed_paths_manifest_only_deps; then
      echo "    manifest-only dependency bump — skip flutter test (PR CI + ./scripts/pre-push.sh before merge)"
      return 0
    fi
    # Target feature test dirs when possible
    local test_dirs=()
    while IFS= read -r f; do
      if [[ "$f" =~ flutter_app/lib/features/([^/]+)/ ]]; then
        feat="${BASH_REMATCH[1]}"
        if [[ -d "test/features/$feat" ]]; then
          test_dirs+=("test/features/$feat")
        fi
      fi
      if [[ "$f" =~ flutter_app/test/features/([^/]+)/ ]]; then
        local td="test/features/${BASH_REMATCH[1]}"
        if [[ -d "$td" ]]; then
          test_dirs+=("$td")
        fi
      fi
    done <<< "$CHANGED"
    # Same default as CI's shard runner: min(4, cpus). FLUTTER_TEST_CONCURRENCY overrides.
    local conc="${FLUTTER_TEST_CONCURRENCY:-$(node -e 'console.log(Math.min(4, require("os").cpus().length || 1))')}"
    if [[ ${#test_dirs[@]} -gt 0 ]]; then
      unique="$(printf '%s\n' "${test_dirs[@]}" | sort -u)"
      echo "    flutter test --concurrency=$conc $unique"
      flutter test --concurrency="$conc" $unique
    else
      echo "    flutter test --concurrency=$conc (all)"
      flutter test --concurrency="$conc" --exclude-tags=integration
    fi
  )
}

$needs_governance && run_governance
$needs_server && run_server
$needs_flutter && run_flutter

if $needs_schema; then
  if pg_isready -h "${PGHOST:-localhost}" -p "${PGPORT:-5432}" -q 2>/dev/null; then
    echo "==> Schema drift check"
    RESET_DB=false bash scripts/db/check-schema-equivalence.sh
  else
    echo "WARN: Postgres not ready — skip schema equivalence (run scripts/db/check-schema-equivalence.sh before push)"
  fi
fi

HEAD_SHA="$(git rev-parse --short HEAD)"
PARITY_FLUTTER=$([[ "$needs_flutter" == true ]] && echo 1 || echo 0)
PARITY_GOV=$([[ "$needs_governance" == true ]] && echo 1 || echo 0)
PARITY_DOCS=$([[ "$docs_touched" == true ]] && echo 1 || echo 0)
PARITY_TOTAL="$(node "$ROOT/scripts/ci/prepush-parity-summary.mjs" --plan --flutter "$PARITY_FLUTTER" --governance "$PARITY_GOV" --docs "$PARITY_DOCS")"
node "$ROOT/scripts/ci/prepush-parity-summary.mjs" --emit --run "$PREPUSH_PARITY_RUN" --total "$PARITY_TOTAL" --sha "$HEAD_SHA"

echo "✓ Changed-files pre-push passed"
# shellcheck source=scripts/lib/prepush-pass-stamp.sh
source "$ROOT/scripts/lib/prepush-pass-stamp.sh"
if prepush_pass_record "$START_SHA" "$MERGE_BASE"; then
  echo "  Recorded pass for $(git rev-parse HEAD) — babysit+ will not re-run this gate on the same clean SHA"
else
  echo "  No pass recorded (uncommitted changes, or HEAD moved during the run); re-run on the final commit"
fi
echo "  Merge: this gate passed on this SHA; merge also needs applicable CI green on it (docs/agent-efficiency/autonomous-pr-policy.md §Merge gates)"

if [[ ${#E2E_SPECS[@]} -gt 0 ]]; then
  echo "==> Playwright affected-spec replay (--e2e-specs)"
  if ! curl -sf http://localhost:3000/ >/dev/null 2>&1; then
    echo "WARN: localhost:3000 not reachable — run ./scripts/babysit_uat_bootstrap_stack.sh first" >&2
    exit 1
  fi
  (
    cd "$ROOT/e2e"
    npx playwright test --project=full --max-failures=1 "${E2E_SPECS[@]}"
  )
  echo "✓ E2E spec replay passed"
fi

if [[ -n "$E2E_SHARDS" ]]; then
  echo "==> Pre-UAT shard replay (--e2e-shards)"
  if ! curl -sf http://localhost:3000/ >/dev/null 2>&1; then
    echo "WARN: localhost:3000 not reachable — run ./scripts/babysit_uat_bootstrap_stack.sh first" >&2
    exit 1
  fi
  IFS=',' read -ra SHARD_LIST <<< "$E2E_SHARDS"
  for shard in "${SHARD_LIST[@]}"; do
    shard="${shard//[[:space:]]/}"
    [[ -z "$shard" ]] && continue
    echo "    shard $shard"
    "$ROOT/scripts/babysit_uat_run_shard.sh" "$shard"
  done
  echo "✓ E2E shard replay passed"
fi
