#!/usr/bin/env bash
# Merge coordination preflight for /babysit-plus (mutex + FIFO yield).
# See docs/agent-efficiency/autonomous-pr-policy.md §Merge coordination.
#
# Usage:
#   ./scripts/babysit_merge_preflight.sh --pr <url|num> [--json]
#   ./scripts/babysit_merge_preflight.sh --pr <url|num> --claim [--force] [--json]
#   ./scripts/babysit_merge_preflight.sh --pr <url|num> --release [--json]
#   ./scripts/babysit_merge_preflight.sh --pr <url|num> --recheck --expect-sha <sha> [--json]
#   ./scripts/babysit_merge_preflight.sh --pr <url|num> --ci-state [--json]
#
# Add --driver babysit-plus|babysit-uat when that skill runs the merge: the delivery guard is skipped (D-013).
#
# Exit codes: 0 clear, 1 rebase (integration head: recheck, do not rebase), 2 wait, 3 error, 4 integration conflict
# (--recheck: 0 mergeable now, 1 superseded or not mergeable, 2 lease not ours, 3 obsolete or do-not-merge)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/scripts/babysit_merge_preflight.mjs" "$@"
