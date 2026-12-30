#!/usr/bin/env bash
# Source this file, then call: use_connection_target <operation>
# Exports one agreed target as PG* and DATABASE_URL, or exits before any write.
# Requires ROOT (repository root).

use_connection_target() {
  local operation="$1" exports name
  # Separate assignment: `local x=$(cmd)` would hide the exit status.
  if ! exports="$(node "${ROOT}/server/scripts/connection-target.js" "$operation" --shell)"; then
    exit 1
  fi
  unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
  eval "$exports"
  for name in PGHOST PGPORT PGUSER PGDATABASE; do
    if [[ -z "${!name:-}" ]]; then
      echo "Refusing ${operation}: could not resolve ${name}" >&2
      exit 1
    fi
  done
}