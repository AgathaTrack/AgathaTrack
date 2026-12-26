#!/usr/bin/env bash
# CI path-scope resolver tests (shared rules with pre-push-changed.sh).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/ci/ci-scope-lib.sh
source "$ROOT/scripts/ci/ci-scope-lib.sh"

assert_eq() {
  local got="$1" want="$2" msg="$3"
  if [[ "$got" != "$want" ]]; then
    echo "FAIL: $msg (got=$got want=$want)" >&2
    exit 1
  fi
}

ALL_SHARDS="$(node "$ROOT/scripts/ci/flutter-shards.mjs" list --json)"

assert_all_shards() {
  local json="$1" msg="$2"
  python3 -c 'import json,sys; got=json.loads(sys.argv[1])["run_shards"]; want=json.loads(sys.argv[2]); assert got==want, (got, want)' "$json" "$ALL_SHARDS" \
    || { echo "FAIL: $msg" >&2; exit 1; }
}

assert_json_field() {
  local json="$1" field="$2" want="$3" msg="$4"
  local got
  got="$(python3 -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]])' "$field" <<<"$json")"
  assert_eq "$got" "$want" "$msg"
}

# Server-only seed PR (#253 pattern)
ci_scope_classify_paths $'docs/e2e/uat-demo-personas.md\nserver/scripts/seed.js\nserver/test/seed.test.js'
assert_eq "$(ci_scope_resolve_name)" "SERVER_ONLY" "server scripts without flutter"
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_analyze False "server-only skips analyze when no routes/lib"
assert_json_field "$json" run_flutter_stack False "server-only skips flutter stack"

# Server routes without flutter — analyze runs, stack skipped
ci_scope_reset
ci_scope_classify_paths $'server/routes/pets/index.js'
assert_eq "$(ci_scope_resolve_name)" "SERVER_ONLY" "routes-only is server-only"
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_analyze True "routes touch requires flutter analyze"
assert_json_field "$json" run_flutter_stack False "routes-only skips flutter stack"

# Flutter-only
ci_scope_classify_paths $'flutter_app/lib/features/auth/presentation/screens/login_screen.dart'
assert_eq "$(ci_scope_resolve_name)" "FLUTTER_ONLY" "flutter-only scope"
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack True "flutter-only runs stack"

# Docs-only
ci_scope_classify_paths $'docs/design/tokens.md'
assert_eq "$(ci_scope_resolve_name)" "DOCS_ONLY" "docs-only scope"
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_analyze False "docs-only skips flutter"

# Force-full on core
ci_scope_classify_paths $'flutter_app/lib/core/theme/app_theme.dart'
assert_eq "$(ci_scope_resolve_name)" "FULL" "core forces full"
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack True "core runs full stack"

# Escape hatch
ci_scope_classify_paths $'docs/readme.md'
CI_SCOPE_ESCAPE_FULL=true
assert_eq "$(ci_scope_resolve_name)" "FULL" "ci-full escape forces full"
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack True "escape runs stack"

# Flutter-only skips backend
ci_scope_classify_paths $'flutter_app/lib/features/auth/presentation/screens/login_screen.dart'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_backend False "flutter-only skips backend"
assert_json_field "$json" run_flutter_integration False "flutter-only without pet_profile skips integration"
assert_all_shards "$json" "flutter change runs every manifest shard"

# ESLint ratchet validator inputs keep backend scope so the F-20 lint job runs
ci_scope_classify_paths $'scripts/validate_eslint.js'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_backend True "validate_eslint input keeps backend scope"

# Any Flutter domain change runs every manifest shard + the coverage gate
ci_scope_classify_paths $'flutter_app/lib/features/experience/presentation/widgets/shelter_navigation_sidebar.dart'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack True "experience change runs stack"
assert_all_shards "$json" "flutter change runs every manifest shard"

# Vet-domain change still runs every shard
ci_scope_classify_paths $'flutter_app/test/features/vet/presentation/widgets/vet_team_card_test.dart'
json="$(ci_scope_emit_json)"
assert_all_shards "$json" "flutter change runs every manifest shard"

# Pet Care domain change still runs every shard
ci_scope_classify_paths $'flutter_app/lib/features/pet_care/context/away_plan_copy.dart'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack True "pet-care change runs stack"
assert_all_shards "$json" "flutter change runs every manifest shard"

# care-intelligence and pet-tags changes still run every shard
ci_scope_classify_paths $'flutter_app/test/features/care_intelligence/presentation/widgets/care_suggestion_card_test.dart\nflutter_app/test/features/pet_tags/domain/pet_tag_filter_test.dart'
json="$(ci_scope_emit_json)"
assert_all_shards "$json" "flutter change runs every manifest shard"

# Frozen organisation code does not run active Flutter CI
ci_scope_classify_paths $'flutter_app/lib/features/organization/presentation/screens/organisation_profile_screen.dart'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack False "frozen org paths skip flutter stack"

# Generic e2e scripts: web build + affected E2E legs, not the Flutter unit stack
ci_scope_classify_paths $'e2e/scripts/check-smoke-tags.mjs'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack False "generic e2e scripts skip flutter stack"
assert_json_field "$json" run_web_build True "generic e2e scripts run web build"

# E2E-only spec change with affected selection → non-empty ci-e2e-affected matrix
ci_scope_reset
ci_scope_classify_paths $'e2e/playwright/tests/auth.login.spec.ts'
CI_SCOPE_E2E_SELECTION='{"legs":[["playwright/tests/auth.login.spec.ts"]],"selected":["playwright/tests/auth.login.spec.ts"],"deferred":[],"broad":false,"estimated_sec":120,"reasons":{}}'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack False "e2e-only spec skips flutter stack"
assert_json_field "$json" run_e2e_affected True "e2e-only with legs runs affected matrix"
python3 -c 'import json,sys; d=json.load(sys.stdin); assert len(d["e2e_matrix"])==1, d' <<<"$json"

# e2e/package-lock.json still forces the full CI stack
ci_scope_reset
ci_scope_classify_paths $'e2e/package-lock.json'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_stack True "e2e lockfile forces full stack"

# Backend-only: no web build, no affected E2E (canary + Pre-UAT cover server paths)
ci_scope_reset
ci_scope_classify_paths $'server/routes/pets/index.js'
CI_SCOPE_E2E_SELECTION='{"legs":[["playwright/tests/pet.profiles.spec.ts"]],"selected":["playwright/tests/pet.profiles.spec.ts"],"deferred":[],"broad":false,"estimated_sec":200,"reasons":{}}'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_web_build False "server-only skips web build"
assert_json_field "$json" run_e2e_affected False "server-only ignores injected e2e selection"

# Broad e2e infra change: selection may defer specs (tier 0–1 only) — matrix still runs when legs exist
ci_scope_reset
ci_scope_classify_paths $'e2e/playwright/support/api.ts'
CI_SCOPE_E2E_SELECTION='{"legs":[["playwright/tests/sharing.spec.ts"]],"selected":["playwright/tests/sharing.spec.ts"],"deferred":["playwright/tests/pet.profiles.spec.ts"],"broad":true,"estimated_sec":180,"reasons":{"playwright/tests/pet.profiles.spec.ts":"tier>1"}}'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_e2e_affected True "broad e2e touch with legs runs affected matrix"
python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["e2e_deferred"], d' <<<"$json"

# Flutter stack always carries the domain coverage gate
ci_scope_classify_paths $'flutter_app/test/core/utils/calendar_date_test.dart'
json="$(ci_scope_emit_json)"
assert_json_field "$json" run_flutter_coverage True "flutter change runs domain coverage gate"
assert_all_shards "$json" "core test change runs every shard"

# Server-only change runs no Flutter shard and skips the matrix job
ci_scope_classify_paths $'server/scripts/seed.js'
json="$(ci_scope_emit_json)"
python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["run_shards"]==[], d; assert "flutter-test" in d["skip_jobs"], d' <<<"$json"

# ---------------------------------------------------------------------------------------------
# GH-05a fail-closed resolver: real throw-away git repos (no network). Every case that cannot
# read a non-empty diff must return the full stack, never a reduced profile. Each case below
# also covers one required regression: invalid base/head, missing ref, shallow checkout,
# failed git command, genuinely empty diff, rename out of a classified path, non-ASCII path.
# ---------------------------------------------------------------------------------------------
FIXTURE_TMP="$(mktemp -d)"
trap 'rm -rf "$FIXTURE_TMP"' EXIT

fixture_git() {
  git -c user.name=ci-scope-test -c user.email=ci-scope-test@invalid -c commit.gpgsign=false "$@"
}

# Repo with the resolver, its shared lib and the Flutter shard manifest copied in, plus one base commit.
fixture_repo() {
  local dir="$FIXTURE_TMP/$1"
  mkdir -p "$dir/scripts/ci" "$dir/flutter_app/test" "$dir/docs" "$dir/server/routes" "$dir/scripts/lib"
  cp "$ROOT/scripts/ci/resolve-ci-scope.sh" "$ROOT/scripts/ci/ci-scope-lib.sh" "$ROOT/scripts/ci/flutter-shards.mjs" "$dir/scripts/ci/"
  cp "$ROOT/flutter_app/test/ci_shards.json" "$dir/flutter_app/test/"
  echo "# base" >"$dir/docs/base.md"
  echo "module.exports = 1" >"$dir/server/routes/base.js"
  echo "// lib" >"$dir/scripts/lib/base.js"
  fixture_git -C "$dir" init -q
  fixture_git -C "$dir" add -A
  fixture_git -C "$dir" commit -q -m base
  printf '%s\n' "$dir"
}

# Commit everything currently in the working tree as the head commit.
fixture_head_commit() {
  fixture_git -C "$1" add -A
  fixture_git -C "$1" commit -q -m head
}

# Runs the resolver for fixture $1 with base $2 and head $3. Sets RESOLVED_JSON and RESOLVED_ERR.
resolve_in() {
  local dir="$1" base="$2" head="$3" code
  set +e
  RESOLVED_JSON="$(env -u GITHUB_EVENT_PULL_REQUEST_BASE_SHA -u GITHUB_EVENT_PULL_REQUEST_NUMBER \
    -u CI_SCOPE_E2E_SELECTION -u CI_SCOPE_E2E_SELECTION_FILE -u GITHUB_OUTPUT -u GITHUB_STEP_SUMMARY \
    CI_SCOPE_BASE_SHA="$base" CI_SCOPE_HEAD_SHA="$head" CI_SCOPE_FORCE_FULL=false \
    bash "$dir/scripts/ci/resolve-ci-scope.sh" 2>"$FIXTURE_TMP/stderr")"
  code=$?
  set -e
  RESOLVED_ERR="$(cat "$FIXTURE_TMP/stderr")"
  return "$code"
}

json_field() { python3 -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1" <<<"$RESOLVED_JSON"; }

# Lockfile precedence: server/package-lock.json must force FULL (the server/* rule used to shadow it).
ci_scope_reset
ci_scope_classify_paths 'server/package-lock.json'
assert_eq "$(ci_scope_resolve_name)" "FULL" "server lockfile forces full (not shadowed by server/*)"

# Case 1 — valid diff, genuine docs-only change: still DOCS_ONLY (no regression for real docs PRs).
dir="$(fixture_repo docs-only)"
echo "docs change" >>"$dir/docs/base.md"
fixture_head_commit "$dir"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)" || { echo "FAIL: docs-only resolver exited non-zero" >&2; exit 1; }
assert_eq "$(json_field scope)" "DOCS_ONLY" "valid docs-only diff keeps DOCS_ONLY"
assert_eq "$(json_field run_flutter_stack)" "False" "valid docs-only diff skips Flutter"
[[ -z "$RESOLVED_ERR" ]] || { echo "FAIL: valid diff must not warn fail-closed: $RESOLVED_ERR" >&2; exit 1; }

# Case 2 — genuine tooling-only change keeps its narrow profile (SCRIPTS_INFRA, no backend).
dir="$(fixture_repo tooling-only)"
echo "// changed" >>"$dir/scripts/lib/base.js"
fixture_head_commit "$dir"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "SCRIPTS_INFRA" "tooling-only diff keeps SCRIPTS_INFRA"
assert_eq "$(json_field run_backend)" "False" "tooling-only diff keeps backend skipped"

# Case 3 — unclassified product input (flutter_app/web) fails closed instead of skipping the web build.
dir="$(fixture_repo unclassified)"
mkdir -p "$dir/flutter_app/web" && echo "<html>" >"$dir/flutter_app/web/index.html"
fixture_head_commit "$dir"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "unclassified flutter_app/web path forces FULL"
assert_eq "$(json_field run_web_build)" "True" "unclassified path still runs the web build"
[[ "$RESOLVED_ERR" == *"unclassified path: flutter_app/web/index.html"* ]] || { echo "FAIL: missing fail-closed reason: $RESOLVED_ERR" >&2; exit 1; }

# Case 4 — invalid base SHA (does not exist): FULL, not DOCS_ONLY.
dir="$(fixture_repo invalid-base)"
echo "docs change" >>"$dir/docs/base.md"
fixture_head_commit "$dir"
resolve_in "$dir" "0000000000000000000000000000000000000001" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "invalid base SHA forces FULL"
[[ "$RESOLVED_ERR" == *"does not resolve"* ]] || { echo "FAIL: invalid base not reported: $RESOLVED_ERR" >&2; exit 1; }

# Case 5 — missing ref name as base: FULL.
resolve_in "$dir" "refs/heads/no-such-branch" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "missing ref name forces FULL"

# Case 6 — genuinely empty diff (base == head): FULL, and the reason names the empty diff.
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "empty diff forces FULL"
[[ "$RESOLVED_ERR" == *"empty diff"* ]] || { echo "FAIL: empty diff not reported: $RESOLVED_ERR" >&2; exit 1; }

# Case 7 — failed git diff with resolvable commits (head root tree object removed): FULL.
dir="$(fixture_repo failed-diff)"
echo "docs change" >>"$dir/docs/base.md"
fixture_head_commit "$dir"
head_tree="$(git -C "$dir" rev-parse "HEAD^{tree}")"
rm -f "$dir/.git/objects/${head_tree:0:2}/${head_tree:2}"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "failed git diff forces FULL"
[[ "$RESOLVED_ERR" == *"git diff"*"failed"* ]] || { echo "FAIL: failed diff not reported: $RESOLVED_ERR" >&2; exit 1; }

# Case 8 — shallow checkout that lacks the base commit: FULL.
src="$(fixture_repo shallow-src)"
echo "docs change" >>"$src/docs/base.md"
fixture_head_commit "$src"
shallow="$FIXTURE_TMP/shallow-clone"
git clone -q --depth 1 "file://$src" "$shallow"
resolve_in "$shallow" "$(git -C "$src" rev-parse HEAD~1)" "$(git -C "$shallow" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "shallow checkout without base forces FULL"

# Case 9 — no base supplied and no origin/main to merge against: FULL (no silent HEAD fallback).
dir="$(fixture_repo no-merge-base)"
echo "docs change" >>"$dir/docs/base.md"
fixture_head_commit "$dir"
resolve_in "$dir" "" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "missing merge base forces FULL"
[[ "$RESOLVED_ERR" == *"no merge base"* ]] || { echo "FAIL: merge-base failure not reported: $RESOLVED_ERR" >&2; exit 1; }

# Case 10 — rename out of a classified path: the old path must still be seen (--no-renames).
dir="$(fixture_repo rename-out)"
fixture_git -C "$dir" mv server/routes/base.js docs/moved.md
fixture_head_commit "$dir"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field run_backend)" "True" "rename out of server/routes keeps backend validation"
assert_eq "$(json_field scope)" "SERVER_ONLY" "rename out of server/routes is not DOCS_ONLY"

# Case 11 — non-ASCII path under server/routes: raw (-z) names keep it classified as server.
dir="$(fixture_repo non-ascii)"
echo "module.exports = 2" >"$dir/server/routes/café.js"
fixture_head_commit "$dir"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "SERVER_ONLY" "quoted non-ASCII route path is still classified"

# Case 13 — a PR-controlled filename with a newline reaches the fail-closed reason. It must not start
# a second workflow command in ::warning:: output: LF, CR and % are percent-encoded before emitting.
dir="$(fixture_repo newline-path)"
mkdir -p "$dir/flutter_app/web"
printf '<html>\n' >"$dir/flutter_app/web/"$'a\n::error::pwn.html'
fixture_head_commit "$dir"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
assert_eq "$(json_field scope)" "FULL" "newline-bearing unclassified path forces FULL"
if grep -q '^::error::' <<<"$RESOLVED_ERR"; then
  echo "FAIL: PR filename injected a workflow command: $RESOLVED_ERR" >&2
  exit 1
fi
[[ "$RESOLVED_ERR" == *"::warning::CI scope fail-closed"*"%0A::error::pwn.html"* ]] \
  || { echo "FAIL: newline in reason was not percent-encoded: $RESOLVED_ERR" >&2; exit 1; }

# Case 14 — ci-full escapes on a pull_request event, where HEAD_SHA is GitHub's synthetic merge commit.
# `gh` is a stand-in: it prints FAKE_LABELS, or fails when FAKE_LABELS is "unreadable".
mkdir -p "$FIXTURE_TMP/bin"
cat >"$FIXTURE_TMP/bin/gh" <<'GH'
#!/usr/bin/env bash
[[ "$*" == "api repos/o/r/pulls/7 --jq .labels[].name" && "$FAKE_LABELS" != unreadable ]] || exit 1
printf '%s\n' "$FAKE_LABELS"
GH
chmod +x "$FIXTURE_TMP/bin/gh"

# Docs-only PR whose head commit subject is $2; sets PR_DIR, PR_BASE, PR_HEAD and PR_MERGE.
fixture_pr() {
  PR_DIR="$(fixture_repo "$1")"
  PR_BASE="$(git -C "$PR_DIR" rev-parse HEAD)"
  fixture_git -C "$PR_DIR" checkout -q -b pr
  echo "docs change" >>"$PR_DIR/docs/base.md"
  fixture_git -C "$PR_DIR" commit -q -am "$2"
  PR_HEAD="$(git -C "$PR_DIR" rev-parse HEAD)"
  fixture_git -C "$PR_DIR" checkout -q --detach "$PR_BASE"
  fixture_git -C "$PR_DIR" merge -q --no-ff -m "Merge $PR_HEAD into $PR_BASE" pr
  PR_MERGE="$(git -C "$PR_DIR" rev-parse HEAD)"
}

resolve_pr() {
  RESOLVED_JSON="$(env -u GITHUB_OUTPUT -u GITHUB_STEP_SUMMARY -u CI_SCOPE_E2E_SELECTION -u CI_SCOPE_E2E_SELECTION_FILE \
    PATH="$FIXTURE_TMP/bin:$PATH" FAKE_LABELS="$1" GITHUB_REPOSITORY=o/r GITHUB_EVENT_PULL_REQUEST_NUMBER=7 \
    CI_SCOPE_BASE_SHA="$PR_BASE" CI_SCOPE_HEAD_SHA="$PR_MERGE" CI_SCOPE_PR_HEAD_SHA="$PR_HEAD" CI_SCOPE_FORCE_FULL=false \
    bash "$PR_DIR/scripts/ci/resolve-ci-scope.sh" 2>"$FIXTURE_TMP/stderr")"
  RESOLVED_ERR="$(cat "$FIXTURE_TMP/stderr")"
}

fixture_pr escape-label "docs: change"
resolve_pr $'bug\nci-full-later'
assert_eq "$(json_field scope)" "DOCS_ONLY" "a PR without the exact ci-full label keeps its scope"
resolve_pr $'bug\nci-full'
assert_eq "$(json_field scope)" "FULL" "the ci-full label forces FULL on a PR"
resolve_pr unreadable
assert_eq "$(json_field scope)" "FULL" "unreadable PR labels force FULL"
[[ "$RESOLVED_ERR" == *"cannot read the labels of PR #7"* ]] || { echo "FAIL: unreadable labels not reported: $RESOLVED_ERR" >&2; exit 1; }
fixture_pr escape-token "docs: change [ci-full]"
resolve_pr bug
assert_eq "$(json_field scope)" "FULL" "the [ci-full] token on the PR head commit forces FULL"

# Case 15 — wiring: the scope step passes what the escapes need, and dispatched schema jobs get history.
scope_step="$(sed -n '/- name: Resolve path scope/,/run: bash/p' "$ROOT/.github/workflows/ci.yml")"
for needle in 'GH_TOKEN: ' 'CI_SCOPE_PR_HEAD_SHA: ${{ github.event.pull_request.head.sha }}'; do
  [[ "$scope_step" == *"$needle"* ]] || { echo "FAIL: ci.yml scope step lacks $needle" >&2; exit 1; }
done
for workflow in _reusable-pr-startup-smoke.yml _reusable-test.yml; do
  grep -Fq "fetch-depth: \${{ github.event_name != 'workflow_dispatch' && 1 || 0 }}" "$ROOT/.github/workflows/$workflow" \
    || { echo "FAIL: $workflow does not fetch history on workflow_dispatch" >&2; exit 1; }
done

# Case 12 — gate: a fail-closed (FULL) scope cannot be accepted with skipped product jobs,
# and an unreadable scope (no JSON at all) cannot pass either. A genuine docs-only scope still does.
gate_run() {
  local json="${1:-}" code
  local -a envs=(STARTUP_SMOKE=success TEST_SUITE=success FLUTTER_ANALYZE=skipped FLUTTER_PREP=skipped \
    FLUTTER_TEST=skipped FLUTTER_COVERAGE=skipped FLUTTER_INTEGRATION=skipped FLUTTER_BUILD_WEB=skipped \
    CI_E2E_CANARY=skipped CI_E2E_AFFECTED=skipped GITHUB_STEP_SUMMARY=/dev/null)
  if [[ -n "$json" ]]; then envs+=("CI_SCOPE_JSON=$json"); fi
  set +e
  env -u CI_SCOPE_JSON "${envs[@]}" bash "$ROOT/scripts/ci/assert-ci-gate.sh" >/dev/null 2>&1
  code=$?
  set -e
  return "$code"
}

dir="$(fixture_repo gate-probe)"
echo "docs change" >>"$dir/docs/base.md"
fixture_head_commit "$dir"
resolve_in "$dir" "0000000000000000000000000000000000000001" "$(git -C "$dir" rev-parse HEAD)"
fail_closed_json="$RESOLVED_JSON"
resolve_in "$dir" "$(git -C "$dir" rev-parse HEAD~1)" "$(git -C "$dir" rev-parse HEAD)"
docs_json="$RESOLVED_JSON"

gate_run "$fail_closed_json" && { echo "FAIL: fail-closed FULL scope accepted skipped product jobs" >&2; exit 1; }
gate_run "" && { echo "FAIL: unreadable scope (no JSON) accepted skipped product jobs" >&2; exit 1; }
gate_run "$docs_json" || { echo "FAIL: genuine docs-only scope must still pass with its skips" >&2; exit 1; }

echo "ci-scope tests passed"
