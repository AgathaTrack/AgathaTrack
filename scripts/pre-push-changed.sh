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
# shellcheck source=scripts/lib/prepush-governance.sh
source "$ROOT/scripts/lib/prepush-governance.sh"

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

ci_scope_classify_paths "$CHANGED"

PREPUSH_LOCAL_TOOLING_ONLY=false
if PREPUSH_CHANGED_PATHS="$CHANGED" node "$ROOT/scripts/ci/prepush-classify-tooling.mjs" >/dev/null 2>&1; then
  PREPUSH_LOCAL_TOOLING_ONLY=true
  echo "==> Local tooling/workflow-only diff: skipping Flutter/server shards (CI stays full)"
fi

# Full scope (workflows, scripts/ci, migrations, lockfiles, core Flutter …) means every check runs.
# pre-push.sh is that full suite and a superset of this script's checks, so hand off to it: one
# local run satisfies both merge-gate items, and pre-push.sh records the pass for babysit+.
if [[ "$CI_SCOPE_FORCE_FULL" == true && ${#E2E_SPECS[@]} -eq 0 && -z "$E2E_SHARDS" && "$PREPUSH_LOCAL_TOOLING_ONLY" != true ]]; then
  echo "==> Full scope${CI_SCOPE_UNKNOWN_REASON:+ ($CI_SCOPE_UNKNOWN_REASON)}: handing off to ./scripts/pre-push.sh"
  if echo "$CHANGED" | grep -qE '^(db/migrations/|db/schema/|scripts/db/|e2e/scripts/bootstrap-db\.sh$)'; then
    export PREPUSH_SCHEMA_CHECK=1
  fi
  prepush_release_lock
  exec 9>&-
  trap - EXIT
  exec "$ROOT/scripts/pre-push.sh"
fi

docs_touched=false
if echo "$CHANGED" | grep -qE '^docs/'; then
  docs_touched=true
  run_prepush_gate docs-validation
fi

needs_governance=false
needs_server=false
needs_flutter=false
needs_schema=false

if [[ "$PREPUSH_LOCAL_TOOLING_ONLY" == true ]]; then
  needs_governance=true
  needs_server=false
  needs_flutter=false
elif [[ "$CI_SCOPE_FORCE_FULL" == true ]]; then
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

# Governance: routed list (changed-files) or full core when unknown paths or pre-push.sh.
run_governance() {
  export PREPUSH_CHANGED_PATHS="$CHANGED"
  export PREPUSH_MERGE_BASE="$MERGE_BASE"
  if node "$ROOT/scripts/ci/run-prepush-governance.mjs"; then
    :
  else
    local code=$?
    if [[ $code -eq 2 ]]; then
      echo "==> Unknown/narrow routing miss — running full governance list"
      prepush_governance_core
    else
      exit "$code"
    fi
  fi
  if echo "$CHANGED" | grep -qE '^(scripts/pipeline_runners/|scripts/issue_pipeline|scripts/pipeline_|scripts/lib/pipeline_|\.github/pipeline-agents\.json|\.github/workflows/issue-pipeline-v2\.yml)'; then
    prepush_governance_pipeline
  fi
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
echo "  Merge gate: CI green on this SHA with ci-gate / CI passed (local pass is advisory; docs/agent-efficiency/autonomous-pr-policy.md §Merge gates)"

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
