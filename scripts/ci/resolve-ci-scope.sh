#!/usr/bin/env bash
# Resolve PR CI job scope from changed paths vs base branch.
# Emits compact JSON to stdout and GITHUB_OUTPUT when set.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/ci/ci-scope-lib.sh
source "$ROOT/scripts/ci/ci-scope-lib.sh"

BASE_SHA="${CI_SCOPE_BASE_SHA:-}"
HEAD_SHA="${CI_SCOPE_HEAD_SHA:-HEAD}"
FORCE_FULL_INPUT="${CI_SCOPE_FORCE_FULL:-false}"

# Fail-closed contract (GH-05a): the diff must be readable and non-empty before any path is
# classified. Any doubt records UNKNOWN_REASON, and the resolver then forces the full stack.
# A reduced profile is only ever derived from a successfully read, non-empty diff.
UNKNOWN_REASON=""
note_unknown() {
  if [[ -z "$UNKNOWN_REASON" ]]; then
    UNKNOWN_REASON="$1"
  fi
}

if [[ -z "$BASE_SHA" ]]; then
  if [[ -n "${GITHUB_EVENT_PULL_REQUEST_BASE_SHA:-}" ]]; then
    BASE_SHA="$GITHUB_EVENT_PULL_REQUEST_BASE_SHA"
  else
    git -C "$ROOT" fetch origin main --quiet 2>/dev/null || true
    # No silent fallback to HEAD: a failed merge-base would otherwise produce an empty diff.
    if ! BASE_SHA="$(git -C "$ROOT" merge-base "origin/main" "$HEAD_SHA" 2>/dev/null)" || [[ -z "$BASE_SHA" ]]; then
      BASE_SHA=""
      note_unknown "no merge base between origin/main and $HEAD_SHA"
    fi
  fi
fi

changed=()
if [[ -z "$UNKNOWN_REASON" ]] && [[ -z "$BASE_SHA" ]]; then
  note_unknown "base commit is empty"
fi
if [[ -z "$UNKNOWN_REASON" ]]; then
  if ! git -C "$ROOT" rev-parse --verify --quiet "${BASE_SHA}^{commit}" >/dev/null 2>&1; then
    note_unknown "base '$BASE_SHA' does not resolve to a commit (missing ref or shallow checkout)"
  elif ! git -C "$ROOT" rev-parse --verify --quiet "${HEAD_SHA}^{commit}" >/dev/null 2>&1; then
    note_unknown "head '$HEAD_SHA' does not resolve to a commit"
  fi
fi
if [[ -z "$UNKNOWN_REASON" ]]; then
  # -z: raw NUL-separated names (no quoting of non-ASCII paths). --no-renames: a rename reports
  # both the old and the new path, so moving a file out of a classified path cannot hide it.
  diff_file="$(mktemp)"
  if git -C "$ROOT" diff -z --name-only --no-renames "$BASE_SHA" "$HEAD_SHA" >"$diff_file" 2>/dev/null; then
    mapfile -d '' -t changed <"$diff_file"
  else
    note_unknown "git diff $BASE_SHA $HEAD_SHA failed"
  fi
  rm -f "$diff_file"
  if [[ -z "$UNKNOWN_REASON" ]] && ((${#changed[@]} == 0)); then
    note_unknown "empty diff between base and head: no changed paths to classify"
  fi
fi

# Large integration PRs can exceed ARG_MAX during scope emit; run the full stack instead.
if [[ -n "$UNKNOWN_REASON" ]]; then
  ci_scope_reset
  ci_scope_mark_unknown "$UNKNOWN_REASON"
  echo "::warning::CI scope fail-closed, running full stack: $(ci_scope_escape_text "$UNKNOWN_REASON")" >&2
elif ((${#changed[@]} > 400)); then
  ci_scope_reset
  CI_SCOPE_FORCE_FULL=true
  CI_SCOPE_ESCAPE_FULL=true
  CI_SCOPE_HAS_FLUTTER=true
  CI_SCOPE_HAS_SERVER_TEST=true
  CI_SCOPE_HAS_E2E=true
else
  ci_scope_reset
  for changed_path in "${changed[@]}"; do
    ci_scope_classify_path "$changed_path"
  done
  if [[ "$CI_SCOPE_UNKNOWN" == true ]]; then
    echo "::warning::CI scope fail-closed, running full stack: $(ci_scope_escape_text "$CI_SCOPE_UNKNOWN_REASON")" >&2
  fi
fi

ESCAPE_SOURCE=""
escape_full() {
  CI_SCOPE_ESCAPE_FULL=true
  ESCAPE_SOURCE="${ESCAPE_SOURCE:+$ESCAPE_SOURCE, }$1"
}

if [[ "$FORCE_FULL_INPUT" == "true" ]]; then
  escape_full "force_full input"
fi

# The label is read live, so re-running a PR's CI after adding it takes effect. An unreadable label
# list runs the full stack: a silent reduced run would pass for the full-suite evidence the label asks for.
if [[ -n "${GITHUB_EVENT_PULL_REQUEST_NUMBER:-}" ]]; then
  if pr_labels="$(gh api "repos/${GITHUB_REPOSITORY:-}/pulls/${GITHUB_EVENT_PULL_REQUEST_NUMBER}" --jq '.labels[].name' 2>/dev/null)"; then
    if grep -Fxq 'ci-full' <<<"$pr_labels"; then
      escape_full "ci-full label"
    fi
  else
    label_unknown="cannot read the labels of PR #${GITHUB_EVENT_PULL_REQUEST_NUMBER}"
    ci_scope_mark_unknown "$label_unknown"
    echo "::warning::CI scope fail-closed, running full stack: $(ci_scope_escape_text "$label_unknown")" >&2
  fi
fi

# On pull_request events HEAD_SHA is GitHub's merge commit, so the token is read from the PR head commit.
head_msg="$(git -C "$ROOT" log -1 --format=%s "${CI_SCOPE_PR_HEAD_SHA:-$HEAD_SHA}" 2>/dev/null || true)"
if [[ "$head_msg" == *"[ci-full]"* ]]; then
  escape_full "[ci-full] commit token"
fi

# Affected Playwright specs for PR E2E (bounded budget; server-only paths excluded so
# backend PRs keep their short tier — Pre-UAT covers them post-merge).
CI_SCOPE_E2E_SELECTION='{}'
if [[ "$CI_SCOPE_ESCAPE_FULL" == true ]] || [[ "$CI_SCOPE_UNKNOWN" == true ]] || ((${#changed[@]} > 400)); then
  CI_SCOPE_E2E_SELECTION='{}'
elif ci_scope_run_web_build; then
  ui_paths="$(printf '%s\n' "${changed[@]}" | grep -v '^server/' || true)"
  e2e_specs_input="$(mktemp)"
  printf '%s\n' "$ui_paths" >"$e2e_specs_input"
  if ! CI_SCOPE_E2E_SELECTION="$(node "$ROOT/e2e/scripts/select-affected-specs.mjs" <"$e2e_specs_input")"; then
    echo "::warning::select-affected-specs.mjs failed — PR runs the @smoke-ci canary only"
    CI_SCOPE_E2E_SELECTION='{}'
  fi
  rm -f "$e2e_specs_input"
fi
# Keep large JSON off the process environment (ARG_MAX); emit reads via file when set.
if ((${#CI_SCOPE_E2E_SELECTION} > 32000)); then
  CI_SCOPE_E2E_SELECTION='{}'
fi
CI_SCOPE_E2E_SELECTION_FILE=""
if ((${#CI_SCOPE_E2E_SELECTION} > 0)); then
  CI_SCOPE_E2E_SELECTION_FILE="$(mktemp)"
  printf '%s' "$CI_SCOPE_E2E_SELECTION" >"$CI_SCOPE_E2E_SELECTION_FILE"
fi
export CI_SCOPE_E2E_SELECTION_FILE

json="$(ci_scope_emit_json)"
rm -f "${CI_SCOPE_E2E_SELECTION_FILE:-}"
unset CI_SCOPE_E2E_SELECTION_FILE
scope_name="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["scope"])' <<<"$json")"
run_analyze="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_flutter_analyze"] else "false")' <<<"$json")"
run_stack="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_flutter_stack"] else "false")' <<<"$json")"
run_backend="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_backend"] else "false")' <<<"$json")"
run_e2e_audit="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_e2e_audit"] else "false")' <<<"$json")"
run_integration="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_flutter_integration"] else "false")' <<<"$json")"
run_flutter_coverage="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_flutter_coverage"] else "false")' <<<"$json")"
run_shards="$(python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["run_shards"]))' <<<"$json")"
run_web_build="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_web_build"] else "false")' <<<"$json")"
run_e2e_affected="$(python3 -c 'import json,sys; print("true" if json.load(sys.stdin)["run_e2e_affected"] else "false")' <<<"$json")"
e2e_matrix="$(python3 -c 'import json,sys; print(json.dumps(json.load(sys.stdin)["e2e_matrix"], separators=(",", ":")))' <<<"$json")"
e2e_deferred="$(python3 -c 'import json,sys; print(", ".join(json.load(sys.stdin)["e2e_deferred"]) or "none")' <<<"$json")"
echo "$json"

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  {
    echo "scope_json<<EOF"
    echo "$json"
    echo "EOF"
    echo "scope_name=$scope_name"
    echo "run_flutter_analyze=$run_analyze"
    echo "run_flutter_stack=$run_stack"
    echo "run_backend=$run_backend"
    echo "run_e2e_audit=$run_e2e_audit"
    echo "run_flutter_integration=$run_integration"
    echo "run_flutter_coverage=$run_flutter_coverage"
    echo "run_shards=$run_shards"
    echo "run_web_build=$run_web_build"
    echo "run_e2e_affected=$run_e2e_affected"
    echo "e2e_matrix=$e2e_matrix"
  } >>"$GITHUB_OUTPUT"
fi

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### CI scope"
    echo
    echo "- **Scope:** \`$scope_name\`"
    echo "- **Base → head:** \`${BASE_SHA:0:7}\` → \`${HEAD_SHA:0:7}\`"
    echo "- **Flutter analyze:** $run_analyze"
    echo "- **Flutter stack (prep/shards/coverage):** $run_stack"
    echo "- **Flutter shards:** \`$run_shards\`"
    echo "- **Flutter coverage (all shards):** $run_flutter_coverage"
    echo "- **Backend Jest:** $run_backend"
    echo "- **E2E npm audit:** $run_e2e_audit"
    echo "- **Flutter integration:** $run_integration"
    echo "- **Web build + @smoke-ci canary:** $run_web_build"
    echo "- **Affected E2E legs:** \`$e2e_matrix\`"
    echo "- **E2E deferred to Pre-UAT (budget/broad):** $e2e_deferred"
    if [[ "$CI_SCOPE_ESCAPE_FULL" == true ]]; then
      echo "- **Escape:** ${ESCAPE_SOURCE:-more than 400 changed paths}"
    fi
    if [[ "$CI_SCOPE_UNKNOWN" == true ]]; then
      echo "- **Fail-closed:** full stack forced — $(ci_scope_escape_text "$CI_SCOPE_UNKNOWN_REASON")"
    fi
  } >>"$GITHUB_STEP_SUMMARY"
fi
