# Stage definitions for scripts/pre-push.sh. Sourced by the runner, never executed.
#
#   list_stages            the ordered stage names (fails closed: returns 3 on a bad shard manifest)
#   stage_prereqs NAME     prerequisites for one stage: "postgres", "flutter" or nothing
#   run_stage_body NAME    the stage's commands; the runner calls it in its own process group
#   prereq_postgres        bounded readiness probe; never exports PG* variables
#   prereq_flutter         pinned Flutter SDK on PATH

static_stage_names() {
  printf '%s\n' governance server pipeline flutter-codegen flutter-analyze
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

# Governance and pipeline run the list shared with pre-push-changed.sh (scripts/lib/prepush-governance.sh),
# with no changed-path narrowing, so this suite is a superset of the changed-files gate.
prepush_governance_env() {
  # shellcheck source=scripts/lib/prepush-governance.sh
  source scripts/lib/prepush-governance.sh
  run_prepush_gate() {
    echo "==> Gate: $1"
    node scripts/ci/run-governance-gate.mjs "$1"
  }
  CHANGED=""
  MERGE_BASE="$(RESOLVE_MERGE_BASE_LABEL=pre-push bash scripts/db/lib/resolve-schema-merge-base.sh)"
}

stage_governance() {
  prepush_governance_env
  run_prepush_gate docs-validation
  prepush_governance_core
}

stage_server() {
  (
    cd server
    node ../scripts/npm_audit_gate.js --package server
    npm test -- --forceExit
    npm run test:policy-coverage
  )
  # Set by pre-push-changed.sh when it hands off a diff that touches schema paths (same rule as there).
  if [[ "${PREPUSH_SCHEMA_CHECK:-}" == 1 ]]; then
    echo "==> Schema drift check"
    RESET_DB=false bash scripts/db/check-schema-equivalence.sh
  fi
}

stage_pipeline() {
  prepush_governance_env
  prepush_governance_pipeline
}

stage_flutter_codegen() {
  (cd flutter_app && dart run build_runner build --delete-conflicting-outputs)
}

stage_flutter_analyze() {
  (cd flutter_app && flutter analyze --no-fatal-warnings --no-fatal-infos)
}

# Coverage off locally: no local gate reads it (CI's shard jobs keep it on), and it costs about half
# the Flutter wall time. PREPUSH_FLUTTER_COVERAGE=1 restores it.
stage_flutter_shard() {
  (cd flutter_app && FLUTTER_SHARD_COVERAGE="${PREPUSH_FLUTTER_COVERAGE:-0}" bash scripts/run_tests_ci_shard.sh "$1")
}

stage_format() {
  node scripts/ci/run-governance-gate.mjs dart-format
}

run_stage_body() {
  case "$1" in
    governance) stage_governance ;;
    server) stage_server ;;
    pipeline) stage_pipeline ;;
    flutter-codegen) stage_flutter_codegen ;;
    flutter-analyze) stage_flutter_analyze ;;
    flutter-shard:*) stage_flutter_shard "${1#flutter-shard:}" ;;
    format) stage_format ;;
    *) echo "pre-push: unknown stage: $1 (see --list-stages)" >&2; return 2 ;;
  esac
}
