#!/usr/bin/env bash
# Full pre-push verification — run before integration→main PR or single-agent merge.
# Single source of truth; docs/rules point here instead of duplicating commands.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
source "$ROOT/scripts/flutter-sdk.sh"
agatha_flutter_use
agatha_flutter_verify

echo "==> Governance gates"
node scripts/check_file_size.js
node scripts/check_hardcoded_shell_return_to.js
bash scripts/check_frozen_domain_boundaries.sh
bash scripts/check_care_item_boundary.sh
node scripts/check_feature_imports.js
node --test scripts/check_feature_imports.test.js
node scripts/validate_execute_plan_snapshot.js .agents/plans/_example.v2.snapshot.json
node scripts/validate_execute_plan_snapshot.js --drift-test
node --test scripts/execute_plan_runtime.test.js
node --test scripts/lib/env_proxy_reexec.test.js
node --test scripts/lib/env_proxy_agent_clis.test.js
node --test scripts/uat_queue_runtime.test.js
node --test scripts/uat_queue_sync.test.js
node --test scripts/babysit_merge_preflight.test.js
node --test scripts/uat_coordinator_payload.test.js
node --test scripts/ci/evaluate-uat-promote-hold.test.js
node --test scripts/ci/resolve-promote-commit-sha.test.js
node --test scripts/ci/assert-ci-gate.test.js
node --test scripts/ci/ci-scope.test.js
node --test scripts/ci/public-access-smoke-lib.test.js scripts/ci/prod-post-deploy-smoke.test.js
node --test e2e/scripts/select-affected-specs.test.mjs
node --test scripts/babysit_uat_shard_risk.test.mjs
node --test scripts/quality/generate-scorecard-metrics.test.mjs
node scripts/quality/generate-scorecard-metrics.mjs --write-scorecard
node scripts/quality/generate-scorecard-metrics.mjs --check
node scripts/ci/flutter-shards.mjs check
node --test scripts/ci/flutter-shards.test.mjs scripts/ci/flutter-shard-runner.test.mjs
node scripts/check_cursor_fast_model_ban.js
node --test scripts/check_cursor_fast_model_ban.test.js
node --test scripts/lib/cursor_implementation_model.test.js
node scripts/check_skill_frontmatter.js
node scripts/check_delivery_issue_skill.js
node --test scripts/check_delivery_issue_skill.test.js
node scripts/check_analyse_issue_skill.js
node --test scripts/check_analyse_issue_skill.test.js
node scripts/check_ship_issue_skill.js
node --test scripts/check_ship_issue_skill.test.js
# Script test files without another gate (#2784); the three above are already listed.
node --test \
  scripts/babysit_sync_base.test.js \
  scripts/check_docs_canonical.test.js \
  scripts/check_docs_canonical_instructions.test.js \
  scripts/ci/classify-uat-smoke-failure.test.js \
  scripts/ci/evaluate-uat-queue-recovery.test.js \
  scripts/ci/uat-post-deploy-smoke.test.js \
  scripts/ci/uat-promote-tag-job-skipped.test.js \
  scripts/cursor_launch_model_audit.test.js \
  scripts/lib/aat_autoskip_eligibility.test.js \
  scripts/lib/aat_prod_gate.test.js \
  scripts/lib/auto_babysit_scope.test.js \
  scripts/lib/cursor_launch_model_audit_lib.test.js \
  scripts/lib/dependabot_batch_payload.test.js \
  scripts/uat_coordinator_bootstrap.test.js \
  scripts/uat_deploy_run_resolve.test.js \
  scripts/uat_queue_apply.test.js
node --test scripts/check_babysit_skill_family.test.js
node --test scripts/github_issue_workflow.test.js
node --test scripts/db/normalize-schema-dump.test.js
node --test scripts/db/regenerate-canonical.test.js
node scripts/db/check-migration-manifest.js
MERGE_BASE="$(RESOLVE_MERGE_BASE_LABEL=pre-push bash scripts/db/lib/resolve-schema-merge-base.sh)"
node scripts/db/check-migration-canonical-freshness.js --base-ref "$MERGE_BASE"
node --test scripts/db/migration-governance-lib.test.js
node scripts/check_occurrence_writes.js
node e2e/scripts/check_bdd_coverage.js
node scripts/ci/run-governance-gate.mjs bdd-priority-tags
bash scripts/ci/check-uat-ssh-action-pin.sh
bash scripts/ci/shellcheck-uat-deploy-scripts.sh
bash scripts/ci/assert-prod-deploy-db-commands.sh

echo "==> Server (audit + Jest)"
(
  cd server
  node ../scripts/npm_audit_gate.js --package server
  npm test -- --forceExit
)

echo "==> Pipeline v2 tests"
node scripts/ci/run-issue-pipeline-v2-tests.mjs
node --test scripts/pipeline_claude_run_lib.test.js scripts/pipeline_runners/claude.test.js

echo "==> Script test files unreached by other gates (#2784)"
node --test \
  scripts/babysit_sync_base.test.js \
  scripts/check_docs_canonical.test.js \
  scripts/check_docs_canonical_instructions.test.js \
  scripts/ci/classify-uat-smoke-failure.test.js \
  scripts/ci/evaluate-uat-queue-recovery.test.js \
  scripts/ci/uat-post-deploy-smoke.test.js \
  scripts/ci/uat-promote-tag-job-skipped.test.js \
  scripts/cursor_launch_model_audit.test.js \
  scripts/lib/aat_autoskip_eligibility.test.js \
  scripts/lib/aat_prod_gate.test.js \
  scripts/lib/auto_babysit_scope.test.js \
  scripts/lib/cursor_launch_model_audit_lib.test.js \
  scripts/lib/dependabot_batch_payload.test.js \
  scripts/uat_coordinator_bootstrap.test.js \
  scripts/uat_deploy_run_resolve.test.js \
  scripts/uat_queue_apply.test.js
echo "==> Flutter (codegen + analyze + active CI shards)"
(
  cd flutter_app
  dart run build_runner build --delete-conflicting-outputs
  flutter analyze --no-fatal-warnings --no-fatal-infos
  mapfile -t shards < <(node ../scripts/ci/flutter-shards.mjs list)
  for shard in "${shards[@]}"; do
    bash scripts/run_tests_ci_shard.sh "$shard"
  done
)

echo "==> Format check"
node scripts/ci/run-governance-gate.mjs dart-format

echo "✓ Full pre-push passed"
