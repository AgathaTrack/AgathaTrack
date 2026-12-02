#!/usr/bin/env bash
# Live PR re-check after immutable checkout (GH-03). Requires repo checkout for parity tests only.
# Delegates to classify-pr-via-gh.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
exec bash "$ROOT/scripts/ci/classify-pr-via-gh.sh" "$@"