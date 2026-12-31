# Parse `node scripts/migrate.js status` output for UAT deploy state (sourced).
# Sets migrate_status_collected and migrate_pending_count in the caller's scope.
# shellcheck shell=bash

uat_migrate_apply_status_output() {
  local migrate_status_out="$1"
  migrate_status_collected=true
  migrate_pending_count=unknown
  local parsed_pending
  parsed_pending="$(
    printf '%s\n' "${migrate_status_out}" \
      | grep -Eo '[0-9]+ applied, [0-9]+ pending\.' \
      | tail -1 \
      | sed -E 's/.*, ([0-9]+) pending\./\1/' || true
  )"
  if [[ "${parsed_pending}" =~ ^[0-9]+$ ]]; then
    migrate_pending_count="${parsed_pending}"
  else
    migrate_pending_count=unknown
  fi
}