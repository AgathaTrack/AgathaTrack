#!/usr/bin/env bash
# Shared Flutter web release build (single implementation path for CI/UAT/PROD).
#
# Environment:
#   POSTHOG_API_KEY   — optional; when set, injects snippet and dart-define
#   CARE_FIRST_COMPACT — true|false passes --dart-define (shipped default is on; use false for rollback builds)
#   RUN_CLEAN         — true|false (default false)
#   RUN_CODEGEN       — true|false (default true)
#   WRITE_MANIFEST    — true|false (default true)
#   VERIFY_ARTIFACT   — true|false (default true)
#   ARTIFACT_NAME     — manifest field (default web-build)
#   SOURCE_WORKFLOW   — manifest field (default GITHUB_WORKFLOW)
#   FLUTTER_VERSION   — manifest field (default 3.44.0)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

RUN_CLEAN="${RUN_CLEAN:-false}"
RUN_CODEGEN="${RUN_CODEGEN:-true}"
WRITE_MANIFEST="${WRITE_MANIFEST:-true}"
VERIFY_ARTIFACT="${VERIFY_ARTIFACT:-true}"
FLUTTER_VERSION="${FLUTTER_VERSION:-3.44.0}"
ARTIFACT_NAME="${ARTIFACT_NAME:-web-build}"
SOURCE_WORKFLOW="${SOURCE_WORKFLOW:-${GITHUB_WORKFLOW:-local}}"
POSTHOG_HOST="${POSTHOG_HOST:-https://eu.i.posthog.com}"

echo "build-flutter-web: clean=${RUN_CLEAN} codegen=${RUN_CODEGEN} artifact=${ARTIFACT_NAME}"

if [[ "$RUN_CLEAN" == "true" ]]; then
  (cd flutter_app && flutter clean)
fi

# Drop stale dart2js plugin registrant. CI cache restore-keys can reuse
# `.dart_tool` from an older pubspec.lock (e.g. file_picker 12 beta vs federated 12.0.0).
rm -rf flutter_app/.dart_tool/flutter_build

(cd flutter_app && flutter pub get)

if [[ "$RUN_CODEGEN" == "true" ]]; then
  if grep -q "build_runner" flutter_app/pubspec.yaml; then
    (cd flutter_app && dart run build_runner build --delete-conflicting-outputs)
  else
    echo "build_runner not configured; skipping codegen."
  fi
fi

(
  cd flutter_app
  export POSTHOG_API_KEY="${POSTHOG_API_KEY:-}"
  bash scripts/inject_posthog_web.sh
)

DART_DEFINES=(
  --dart-define=POSTHOG_API_KEY="${POSTHOG_API_KEY:-}"
  --dart-define=POSTHOG_HOST="${POSTHOG_HOST}"
)
if [[ "${CARE_FIRST_COMPACT:-}" == "true" ]]; then
  DART_DEFINES+=(--dart-define=CARE_FIRST_COMPACT=true)
  echo "build-flutter-web: CARE_FIRST_COMPACT=true (explicit; matches shipped default)"
elif [[ "${CARE_FIRST_COMPACT:-}" == "false" ]]; then
  DART_DEFINES+=(--dart-define=CARE_FIRST_COMPACT=false)
  echo "build-flutter-web: CARE_FIRST_COMPACT=false (legacy compact shell rollback build)"
fi

(
  cd flutter_app
  export POSTHOG_API_KEY="${POSTHOG_API_KEY:-}"
  flutter build web --release --no-tree-shake-icons "${DART_DEFINES[@]}"
)

# Belt-and-suspenders: FTP deploy may not sync dotfiles; also stage a visible copy for SSH rename.
if [[ -f flutter_app/web/.htaccess ]]; then
  cp -f flutter_app/web/.htaccess flutter_app/build/web/.htaccess
  cp -f flutter_app/web/.htaccess flutter_app/build/web/htaccess.spa
fi

if [[ "$WRITE_MANIFEST" == "true" ]]; then
  export FLUTTER_VERSION ARTIFACT_NAME SOURCE_WORKFLOW
  export RUN_CLEAN RUN_CODEGEN
  export POSTHOG_INJECTED="$([[ -n "${POSTHOG_API_KEY:-}" ]] && echo true || echo false)"
  export LOCKFILE_SHA256="$(sha256sum flutter_app/pubspec.lock | awk '{print $1}')"
  bash scripts/ci/write-build-manifest.sh
fi

bash scripts/ci/write-version-json.sh

if [[ "$VERIFY_ARTIFACT" == "true" ]]; then
  bash scripts/ci/verify-web-artifact.sh
fi

echo "build-flutter-web: complete"
