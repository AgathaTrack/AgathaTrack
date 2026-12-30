# shellcheck shell=bash
# The one governance check list, shared by pre-push-changed.sh (governance scope) and pre-push.sh
# (governance and pipeline stages), so the full suite is a true superset of the changed-files gate.
#
# Caller provides: run_prepush_gate <id> (runs scripts/ci/run-governance-gate.mjs), MERGE_BASE, and
# CHANGED (changed paths, one per line; empty in pre-push.sh). Runs from the repository root.

prepush_governance_core() {
  echo "==> Governance"
  run_prepush_gate bdd-priority-tags
  run_prepush_gate file-size
  node scripts/check_hardcoded_shell_return_to.js
  run_prepush_gate frozen-boundaries
  bash scripts/check_care_item_boundary.sh
  run_prepush_gate feature-imports
  node --test scripts/check_feature_imports.test.js
  run_prepush_gate prepush-runner-tests
  node scripts/validate_execute_plan_snapshot.js .agents/plans/_example.v2.snapshot.json
  node scripts/validate_execute_plan_snapshot.js --drift-test
  node --test scripts/execute_plan_runtime.test.js
  node --test scripts/test/execute_plan_scope.test.js
  node --test scripts/test/execute_plan_launch.test.js
  node --test scripts/test/execute_plan_github.test.js scripts/test/execute_plan_github_ccr.test.js
  node --test scripts/test/execute_plan_approval.test.js
  node --test scripts/test/execute_plan_ack.test.js
  node --test scripts/test/execute_plan_snapshot_v2.test.js
  node --test scripts/test/execute_plan_scope_run.test.js
  node --test scripts/test/execute_plan_scenarios.test.js
  node --test scripts/test/execute_plan_status.test.js
  node --test scripts/test/execute_plan_observe.test.js
  node --test scripts/test/execute_plan_tick.test.js
  node --test scripts/test/execute_plan_uat.test.js
  node --test scripts/test/execute_plan_driver_actions.test.js
  node --test scripts/test/execute_plan_driver_plans.test.js
  node --test scripts/test/execute_plan_driver_workflow.test.js
  node --test scripts/test/execute_plan_driver_trigger.test.js
  node --test scripts/test/resolve_prod_dispatch_guard.test.js
  node --test scripts/test/main_ancestry.test.js
  node --test scripts/test/launch_cursor_agent_bot_env.test.js
  node --test scripts/test/execute_plan_approve.test.js
  node --test scripts/test/execute_plan_pipeline_approve.test.js
  node --test scripts/test/execute_plan_own_files.test.js
  node --test scripts/lib/uat_coordination_issue.test.js
  node --test scripts/ci/resolve-promote-commit-sha.test.js
  node --test scripts/ci/assert-ci-gate.test.js
  node --test scripts/ci/governance-blocking-steps.test.mjs
  node --test scripts/ci/prepush-parity.test.mjs
  node --test scripts/ci/check-ci-retry-budget-refs.test.mjs
  node --test scripts/ci/ci-scope.test.js
  node --test scripts/ci/public-access-smoke-lib.test.js scripts/ci/prod-post-deploy-smoke.test.js
  node --test e2e/scripts/select-affected-specs.test.mjs
  node --test scripts/quality/generate-scorecard-metrics.test.mjs
  node scripts/quality/generate-scorecard-metrics.mjs --check --allow-stale-block
  node scripts/ci/flutter-shards.mjs check
  node --test scripts/ci/flutter-shards.test.mjs scripts/ci/flutter-shard-runner.test.mjs
  node --test scripts/ci/detect-deploy-package-changed.test.js
  node scripts/check_cursor_fast_model_ban.js
  node scripts/check_secondary_review_config.js
  node --test scripts/lib/agent_usage_report_lib.test.js scripts/lib/agent_usage_report_window.test.js scripts/lib/agent_usage_report_comparison.test.js
  node scripts/check_skill_frontmatter.js
  node scripts/check_delivery_issue_skill.js
  node scripts/check_analyse_issue_skill.js
  node scripts/check_ship_issue_skill.js
  node --test scripts/check_babysit_skill_family.test.js
  node --test scripts/babysit_pr_reviews.test.js scripts/babysit_pr_reviews_lifecycle.test.js scripts/babysit_pr_reviews_gate.test.js scripts/babysit_pr_reviews_quiescence_gate.test.js scripts/ccr_gh_shim.test.js scripts/babysit_pr_reviews_transport.test.js scripts/babysit_rest_snapshot_lib.test.js scripts/pr_review_request.test.js scripts/pr_review_request_restart.test.js scripts/lib/pr_review_request_lib.test.js scripts/codex_review_adapter.test.js scripts/codex_review_watchdog.test.js scripts/secondary_review_eval.test.js scripts/check_secondary_review_config.test.js scripts/secondary_review_config.test.js scripts/lib/secondary_review_request_lib.test.js scripts/lib/secondary_review_controls.test.js scripts/lib/babysit_secondary_wait.test.js scripts/test/dispatch_pr_handler_relay.test.js scripts/test/ci_pr_eligibility.test.js
  node scripts/validate_openapi.js
  node --test scripts/validate_openapi.test.js
  run_prepush_gate eslint
  node --test scripts/validate_eslint.test.js
  node --test scripts/lib/env_proxy_reexec.test.js
  node --test scripts/lib/env_proxy_agent_clis.test.js
  node --test scripts/db/normalize-schema-dump.test.js
  node --test scripts/db/regenerate-canonical.test.js
  bash scripts/test/require-non-prod-wrappers.test.sh
  node scripts/db/check-migration-manifest.js
  FRESHNESS_EXTRA=()
  while IFS= read -r _path; do
    [[ -z "$_path" ]] && continue
    FRESHNESS_EXTRA+=(--extra-path "$_path")
  done <<< "$CHANGED"
  node scripts/db/check-migration-canonical-freshness.js --base-ref "$MERGE_BASE" "${FRESHNESS_EXTRA[@]}"
  node --test scripts/db/migration-governance-lib.test.js
  node scripts/check_migration_sql_transactions.js
  node scripts/check_occurrence_writes.js
  node scripts/check_pg_pool_bootstrap.js
  node scripts/check_cpanel_startup_entry.js
  node --test scripts/check_cpanel_startup_entry.test.js
  # Script test files without another gate (#2784); mirrors the CI step in _reusable-test.yml.
  node --test \
    scripts/babysit_sync_base.test.js \
    scripts/check_analyse_issue_skill.test.js \
    scripts/check_docs_canonical.test.js \
    scripts/check_docs_canonical_instructions.test.js \
    scripts/check_ship_issue_skill.test.js \
    scripts/ci/classify-uat-smoke-failure.test.js \
    scripts/ci/uat-post-deploy-smoke.test.js \
    scripts/ci/uat-promote-tag-job-skipped.test.js \
    scripts/cursor_launch_model_audit.test.js \
    scripts/lib/aat_autoskip_eligibility.test.js \
    scripts/lib/aat_prod_gate.test.js \
    scripts/lib/auto_babysit_scope.test.js \
    scripts/lib/cursor_implementation_model.test.js \
    scripts/lib/cursor_launch_model_audit_lib.test.js \
    scripts/lib/dependabot_batch_payload.test.js
  run_prepush_gate bdd-coverage
  node e2e/scripts/check_test_quality.js --report-only
  node e2e/scripts/validate-shard-manifest.mjs --report-only
  node e2e/scripts/check-smoke-tags.mjs
  node --test scripts/babysit_uat_shard_risk.test.mjs
  node --test scripts/e2e_debug_resolve.test.mjs
  node --test scripts/e2e_debug_status.test.mjs
  node --test scripts/babysit_merge_preflight.test.js
  node --test scripts/babysit_merge_preflight_coordination.test.js scripts/universal_babysit_merge.test.js scripts/babysit_merge_gates_lib.test.js
  bash scripts/ci/check-uat-ssh-action-pin.sh
  bash scripts/ci/shellcheck-uat-deploy-scripts.sh
  bash scripts/ci/assert-prod-deploy-db-commands.sh
  bash scripts/test/assert-prod-deploy-db-commands.test.sh
}

# The issue-pipeline v2 manifest runner (convention-discovered suite; never hand-list its files).
prepush_governance_pipeline() {
  run_prepush_gate issue-pipeline-v2-tests
}
