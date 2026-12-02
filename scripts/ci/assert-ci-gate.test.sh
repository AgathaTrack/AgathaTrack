#!/usr/bin/env bash
# Regression tests for scripts/ci/assert-ci-gate.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
GATE="$ROOT/scripts/ci/assert-ci-gate.sh"

all_success_env() {
  export STARTUP_SMOKE=success
  export TEST_SUITE=success
  export FLUTTER_ANALYZE=success
  export FLUTTER_PREP=success
  export FLUTTER_TEST=success
  export FLUTTER_COVERAGE=success
  export FLUTTER_INTEGRATION=success
  export FLUTTER_BUILD_WEB=success
  export CI_E2E_CANARY=success
  export CI_E2E_AFFECTED=success
}

run_gate() {
  GITHUB_STEP_SUMMARY="$(mktemp)"
  export GITHUB_STEP_SUMMARY
  set +e
  bash "$GATE" >/dev/null 2>&1
  local code=$?
  set -e
  rm -f "$GITHUB_STEP_SUMMARY"
  return "$code"
}

assert_exit() {
  local want="$1"
  local msg="$2"
  if run_gate; then
    local got=0
  else
    local got=$?
  fi
  if [[ "$got" -ne "$want" ]]; then
    echo "FAIL: $msg (exit=$got want=$want)" >&2
    exit 1
  fi
}

# All green → pass
unset CI_SCOPE_JSON
all_success_env
assert_exit 0 "all jobs success"

# Single failure → fail
all_success_env
export FLUTTER_COVERAGE=failure
assert_exit 1 "flutter-coverage failure fails gate"

# Scoped skip: skipped job in skip_jobs is ok
all_success_env
export FLUTTER_ANALYZE=skipped
export FLUTTER_PREP=skipped
export FLUTTER_TEST=skipped
export FLUTTER_COVERAGE=skipped
export FLUTTER_INTEGRATION=skipped
export FLUTTER_BUILD_WEB=skipped
export CI_E2E_CANARY=skipped
export CI_E2E_AFFECTED=skipped
export CI_SCOPE_JSON='{"scope":"SERVER_ONLY","skip_jobs":["flutter-analyze","flutter-prep","flutter-test","flutter-coverage","flutter-integration","flutter-build-web","ci-e2e-canary","ci-e2e-affected"]}'
assert_exit 0 "scoped skips accepted when listed in skip_jobs"

# Skipped job not in skip_jobs → fail
all_success_env
export FLUTTER_COVERAGE=skipped
export CI_SCOPE_JSON='{"scope":"FULL","skip_jobs":[]}'
assert_exit 1 "unscoped skipped job fails gate"

# ci-e2e-canary must pass when flutter-build-web succeeded
all_success_env
export CI_E2E_CANARY=failure
assert_exit 1 "canary failure fails when build succeeded"

# ci-e2e-canary may skip when flutter-build-web did not succeed
all_success_env
export FLUTTER_BUILD_WEB=skipped
export CI_E2E_CANARY=skipped
export CI_E2E_AFFECTED=skipped
export CI_SCOPE_JSON='{"scope":"SERVER_ONLY","skip_jobs":["flutter-analyze","flutter-prep","flutter-test","flutter-coverage","flutter-integration","flutter-build-web","ci-e2e-canary","ci-e2e-affected"]}'
assert_exit 0 "canary skip ok when build skipped (scoped)"

# Flutter test matrix failure (any shard leg) fails the gate
all_success_env
export FLUTTER_TEST=failure
unset CI_SCOPE_JSON
assert_exit 1 "flutter-test matrix failure fails gate"

# Affected specs selected and build succeeded → must pass
all_success_env
export CI_E2E_AFFECTED=failure
unset CI_SCOPE_JSON
assert_exit 1 "affected-spec failure fails gate"

# Affected specs not selected by scope → skip accepted
all_success_env
export CI_E2E_AFFECTED=skipped
export CI_SCOPE_JSON='{"scope":"FLUTTER_ONLY","skip_jobs":["ci-e2e-affected"]}'
assert_exit 0 "affected-spec skip ok when not selected"

# Obsolete PR lifecycle skip → gate exits 0 without claiming validation passed
unset CI_SCOPE_JSON
export CI_EVENT_IS_PULL_REQUEST=true
export CI_PR_ELIGIBILITY_RESULT=success
export CI_PR_LIFECYCLE_OUTCOME=skip_closed
export CI_PR_LIFECYCLE_REASON=pr_closed
export CI_PR_LIFECYCLE_PR_NUMBER=2913
export CI_PR_LIFECYCLE_HEAD_SHA=deadbeef
export STARTUP_SMOKE=skipped
export TEST_SUITE=skipped
export FLUTTER_ANALYZE=skipped
export FLUTTER_PREP=skipped
export FLUTTER_TEST=skipped
export FLUTTER_COVERAGE=skipped
export FLUTTER_INTEGRATION=skipped
export FLUTTER_BUILD_WEB=skipped
export CI_E2E_CANARY=skipped
export CI_E2E_AFFECTED=skipped
assert_exit 0 "lifecycle skip does not fail umbrella gate"

# Post-checkout closure wins over proceed at eligibility
export CI_PR_LIFECYCLE_OUTCOME=proceed
export CI_SCOPE_LIFECYCLE_OUTCOME=skip_closed
export CI_SCOPE_LIFECYCLE_REASON=pr_closed_between_checkout
assert_exit 0 "post-checkout lifecycle skip"

# False validation: lifecycle skip with a success job fails gate
export CI_PR_LIFECYCLE_OUTCOME=skip_closed
unset CI_SCOPE_LIFECYCLE_OUTCOME CI_SCOPE_LIFECYCLE_REASON
export FLUTTER_BUILD_WEB=success
assert_exit 1 "lifecycle skip rejects success on validation job"

# api_error lifecycle outcome fails gate
export CI_PR_LIFECYCLE_OUTCOME=api_error
export FLUTTER_BUILD_WEB=skipped
assert_exit 1 "api_error lifecycle fails gate"

# Genuine failures on open PRs still fail
unset CI_PR_LIFECYCLE_OUTCOME CI_PR_LIFECYCLE_REASON CI_PR_LIFECYCLE_PR_NUMBER CI_PR_LIFECYCLE_HEAD_SHA
all_success_env
export FLUTTER_BUILD_WEB=failure
assert_exit 1 "open PR genuine failure still fails gate"

node --test scripts/ci/governance-blocking-steps.test.mjs
node --test scripts/test/ci_pr_eligibility.test.js

echo "assert-ci-gate tests passed"
