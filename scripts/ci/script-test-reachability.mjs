/**
 * Script test reachability registry (S11 R2). Every `.test.js` file under `scripts/`
 * (recursive) and directly under `.github/scripts/` sits in exactly one bucket:
 *
 *   - manifest:  the issue-pipeline runner owns it (`pipeline-test-manifest.mjs`);
 *   - ci:        a named CI workflow step runs it (`needle` must appear in `workflow`
 *                and must name each file it covers, literally or by a `*` glob);
 *   - allowlist: an explicit gap with a reason (>= 10 chars) and a tracking issue.
 *
 * New pipeline tests belong in the manifest, not the allowlist. Checked by
 * `scripts/test/script-test-reachability.test.js`.
 */

/** Script tests that only pre-push ran; the CI step `Script tests formerly run only by pre-push` runs them. */
const PREPUSH_MOVED_TO_CI = Object.freeze([
  'scripts/babysit_merge_preflight.test.js',
  'scripts/babysit_pr_reviews.test.js',
  'scripts/babysit_pr_reviews_gate.test.js',
  'scripts/babysit_pr_reviews_transport.test.js',
  'scripts/babysit_rest_snapshot_lib.test.js',
  'scripts/babysit_pr_reviews_quiescence_gate.test.js',
  'scripts/babysit_pr_reviews_lifecycle.test.js',
  'scripts/test/dispatch_pr_handler_relay.test.js',
  'scripts/check_secondary_review_config.test.js',
  'scripts/codex_review_adapter.test.js',
  'scripts/codex_review_watchdog.test.js',
  'scripts/secondary_review_eval.test.js',
  'scripts/secondary_review_config.test.js',
  'scripts/lib/secondary_review_request_lib.test.js',
  'scripts/lib/secondary_review_controls.test.js',
  'scripts/lib/babysit_secondary_wait.test.js',
  'scripts/ccr_gh_shim.test.js',
  'scripts/ci/detect-deploy-package-changed.test.js',
  'scripts/ci/prod-post-deploy-smoke.test.js',
  'scripts/ci/public-access-smoke-lib.test.js',
  'scripts/ci/resolve-promote-commit-sha.test.js',
  'scripts/db/migration-governance-lib.test.js',
  'scripts/db/normalize-schema-dump.test.js',
  'scripts/db/regenerate-canonical.test.js',
  'scripts/lib/agent_usage_report_lib.test.js',
  'scripts/lib/agent_usage_report_window.test.js',
  'scripts/lib/agent_usage_report_comparison.test.js',
  'scripts/lib/env_proxy_agent_clis.test.js',
  'scripts/lib/env_proxy_reexec.test.js',
  'scripts/lib/pr_review_request_lib.test.js',
  'scripts/pr_review_request.test.js',
  'scripts/pr_review_request_restart.test.js',
  'scripts/validate_openapi.test.js',
]);

/** @type {ReadonlyArray<{ workflow: string, needle: string, covers: readonly string[] }>} */
export const CI_REACHED = Object.freeze([
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/babysit_sync_base.test.js',
    covers: Object.freeze([
      'scripts/babysit_sync_base.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/universal_babysit.test.js',
    covers: Object.freeze([
      'scripts/universal_babysit.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/universal_babysit_merge.test.js',
    covers: Object.freeze([
      'scripts/universal_babysit_merge.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/babysit_merge_preflight_coordination.test.js',
    covers: Object.freeze([
      'scripts/babysit_merge_preflight_coordination.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/babysit_merge_gates_lib.test.js',
    covers: Object.freeze([
      'scripts/babysit_merge_gates_lib.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_analyse_issue_skill.test.js',
    covers: Object.freeze([
      'scripts/check_analyse_issue_skill.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_babysit_skill_family.test.js',
    covers: Object.freeze([
      'scripts/check_babysit_skill_family.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_coverage_threshold_consistency.test.js',
    covers: Object.freeze([
      'scripts/check_coverage_threshold_consistency.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-pr-startup-smoke.yml',
    needle: 'scripts/check_cpanel_startup_entry.test.js',
    covers: Object.freeze([
      'scripts/check_cpanel_startup_entry.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/promote_covered_prs.test.js',
    covers: Object.freeze([
      'scripts/promote_covered_prs.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_docs_canonical.test.js',
    covers: Object.freeze([
      'scripts/check_docs_canonical.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_docs_canonical_instructions.test.js',
    covers: Object.freeze([
      'scripts/check_docs_canonical_instructions.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_feature_imports.test.js',
    covers: Object.freeze([
      'scripts/check_feature_imports.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_file_size.test.js',
    covers: Object.freeze([
      'scripts/check_file_size.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_migration_sql_transactions.test.js',
    covers: Object.freeze([
      'scripts/check_migration_sql_transactions.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/check_ship_issue_skill.test.js',
    covers: Object.freeze([
      'scripts/check_ship_issue_skill.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/assert-ci-gate.test.js',
    covers: Object.freeze([
      'scripts/ci/assert-ci-gate.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/ci_lifecycle_integration.test.js',
    covers: Object.freeze([
      'scripts/test/ci_lifecycle_integration.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/actionlint.yml',
    needle: 'scripts/ci/check_workflow_top_level_permissions.test.js',
    covers: Object.freeze([
      'scripts/ci/check_workflow_top_level_permissions.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/actionlint.yml',
    needle: 'scripts/ci/check_workflow_no_pull_request_target.test.js',
    covers: Object.freeze([
      'scripts/ci/check_workflow_no_pull_request_target.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/actionlint.yml',
    needle: 'scripts/ci/check_workflow_action_sha_pins.test.js',
    covers: Object.freeze([
      'scripts/ci/check_workflow_action_sha_pins.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/ci-scope.test.js',
    covers: Object.freeze([
      'scripts/ci/ci-scope.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/classify-uat-smoke-failure.test.js',
    covers: Object.freeze([
      'scripts/ci/classify-uat-smoke-failure.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/assert-uat-pre-smoke-proof.test.js',
    covers: Object.freeze([
      'scripts/ci/assert-uat-pre-smoke-proof.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/uat-ssh-migrate-parse.test.js',
    covers: Object.freeze([
      'scripts/ci/uat-ssh-migrate-parse.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/assert-uat-gates.test.js',
    covers: Object.freeze([
      'scripts/ci/assert-uat-gates.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/deploy-uat-smoke-proof-contract.test.js',
    covers: Object.freeze([
      'scripts/ci/deploy-uat-smoke-proof-contract.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/assert-uat-gates-migrate.test.js',
    covers: Object.freeze([
      'scripts/ci/assert-uat-gates-migrate.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/uat-post-deploy-smoke.test.js',
    covers: Object.freeze([
      'scripts/ci/uat-post-deploy-smoke.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/uat-promote-tag-job-skipped.test.js',
    covers: Object.freeze([
      'scripts/ci/uat-promote-tag-job-skipped.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/cursor_launch_model_audit.test.js',
    covers: Object.freeze([
      'scripts/cursor_launch_model_audit.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/execute_plan_runtime.test.js',
    covers: Object.freeze([
      'scripts/execute_plan_runtime.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/aat_autoskip_eligibility.test.js',
    covers: Object.freeze([
      'scripts/lib/aat_autoskip_eligibility.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/aat_prod_gate.test.js',
    covers: Object.freeze([
      'scripts/lib/aat_prod_gate.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/auto_babysit_scope.test.js',
    covers: Object.freeze([
      'scripts/lib/auto_babysit_scope.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/cursor_implementation_model.test.js',
    covers: Object.freeze([
      'scripts/lib/cursor_implementation_model.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/cursor_launch_model_audit_lib.test.js',
    covers: Object.freeze([
      'scripts/lib/cursor_launch_model_audit_lib.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/dependabot_batch_payload.test.js',
    covers: Object.freeze([
      'scripts/lib/dependabot_batch_payload.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/execute_plan_*.test.js',
    covers: Object.freeze([
      'scripts/test/execute_plan_ack.test.js',
      'scripts/test/execute_plan_approval.test.js',
      'scripts/test/execute_plan_approve.test.js',
      'scripts/test/execute_plan_driver_actions.test.js',
      'scripts/test/execute_plan_driver_ci_lifecycle.test.js',
      'scripts/test/execute_plan_driver_plans.test.js',
      'scripts/test/execute_plan_driver_workflow.test.js',
      'scripts/test/execute_plan_driver_trigger.test.js',
      'scripts/test/execute_plan_github.test.js',
      'scripts/test/execute_plan_github_ccr.test.js',
      'scripts/test/execute_plan_launch.test.js',
      'scripts/test/execute_plan_observe.test.js',
      'scripts/test/execute_plan_own_files.test.js',
      'scripts/test/execute_plan_pipeline_approve.test.js',
      'scripts/test/execute_plan_plan_warnings.test.js',
      'scripts/test/execute_plan_scenarios.test.js',
      'scripts/test/execute_plan_scope.test.js',
      'scripts/test/execute_plan_scope_ack.test.js',
      'scripts/test/execute_plan_scope_base_drift.test.js',
      'scripts/test/execute_plan_scope_carry_forward_run.test.js',
      'scripts/test/execute_plan_scope_nonplan.test.js',
      'scripts/test/execute_plan_scope_run.test.js',
      'scripts/test/execute_plan_scope_status.test.js',
      'scripts/test/execute_plan_snapshot_hashes.test.js',
      'scripts/test/execute_plan_snapshot_v2.test.js',
      'scripts/test/execute_plan_status.test.js',
      'scripts/test/execute_plan_tick.test.js',
      'scripts/test/execute_plan_uat.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/launch_cursor_agent_bot_env.test.js',
    covers: Object.freeze([
      'scripts/test/launch_cursor_agent_bot_env.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/main_ancestry.test.js',
    covers: Object.freeze([
      'scripts/test/main_ancestry.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/resolve_prod_dispatch_guard.test.js',
    covers: Object.freeze([
      'scripts/test/resolve_prod_dispatch_guard.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/uat_coordination_issue.test.js',
    covers: Object.freeze([
      'scripts/lib/uat_coordination_issue.test.js',
    ]),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/validate_eslint.test.js',
    covers: Object.freeze([
      'scripts/validate_eslint.test.js',
    ]),
  },  // Formerly pre-push only (#2750, #3032): one CI step runs them all, each file named literally.
  ...PREPUSH_MOVED_TO_CI.map((file) => Object.freeze({
    workflow: '.github/workflows/_reusable-test.yml',
    needle: file,
    covers: Object.freeze([file]),
  })),
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/prepush-parity.test.mjs',
    covers: Object.freeze(['scripts/ci/prepush-parity.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/prepush-routing.test.mjs',
    covers: Object.freeze(['scripts/ci/prepush-routing.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/check-ci-retry-budget-refs.test.mjs',
    covers: Object.freeze(['scripts/ci/check-ci-retry-budget-refs.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/e2e_debug_resolve.test.mjs',
    covers: Object.freeze(['scripts/e2e_debug_resolve.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/e2e_debug_status.test.mjs',
    covers: Object.freeze(['scripts/e2e_debug_status.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/check_care_item_boundary.test.sh',
    covers: Object.freeze(['scripts/test/check_care_item_boundary.test.sh']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/require-non-prod-wrappers.test.sh',
    covers: Object.freeze(['scripts/test/require-non-prod-wrappers.test.sh']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/assert-prod-deploy-db-commands.test.sh',
    covers: Object.freeze(['scripts/test/assert-prod-deploy-db-commands.test.sh']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/babysit_uat_shard_risk.test.mjs',
    covers: Object.freeze(['scripts/babysit_uat_shard_risk.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/flutter-shards.test.mjs',
    covers: Object.freeze(['scripts/ci/flutter-shards.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/ci/flutter-shard-runner.test.mjs',
    covers: Object.freeze(['scripts/ci/flutter-shard-runner.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/prepush-lock.test.mjs',
    covers: Object.freeze(['scripts/lib/prepush-lock.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/prepush-stages.test.mjs',
    covers: Object.freeze(['scripts/lib/prepush-stages.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/prepush-pass-stamp.test.mjs',
    covers: Object.freeze(['scripts/lib/prepush-pass-stamp.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/lib/prepush-handoff.test.mjs',
    covers: Object.freeze(['scripts/lib/prepush-handoff.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/quality/generate-scorecard-metrics.test.mjs',
    covers: Object.freeze(['scripts/quality/generate-scorecard-metrics.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/validate_docs.fixture.test.mjs',
    covers: Object.freeze(['scripts/validate_docs.fixture.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/check_frozen_domain_boundaries.test.sh',
    covers: Object.freeze(['scripts/test/check_frozen_domain_boundaries.test.sh']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/architecture-checkers.fixture.test.mjs',
    covers: Object.freeze(['scripts/test/architecture-checkers.fixture.test.mjs']),
  },
  {
    workflow: '.github/workflows/_reusable-test.yml',
    needle: 'scripts/test/npm_audit_gate.fixture.test.mjs',
    covers: Object.freeze(['scripts/test/npm_audit_gate.fixture.test.mjs']),
  },
]);

/**
 * Explicit gaps: a test that no CI step or manifest reaches, with a reason and a tracking issue.
 * Empty since the last pre-push-only tests moved into CI; a new entry needs both fields.
 * @type {ReadonlyArray<{ path: string, reason: string, issue: number }>}
 */
export const ALLOWLIST = Object.freeze([
  {
    path: 'scripts/ci/governance-blocking-steps.test.mjs',
    reason: 'Executed inside assert-ci-gate.test.sh via assert-ci-gate.test.js driver, not a standalone workflow step.',
    issue: 3170,
  },
  {
    path: 'scripts/ci/assert-ci-gate.test.sh',
    reason: 'Shell driver spawned by scripts/ci/assert-ci-gate.test.js; workflow run steps name only the .js wrapper.',
    issue: 3170,
  },
  {
    path: 'scripts/ci/ci-scope.test.sh',
    reason: 'Shell cases executed via node --test scripts/ci/ci-scope.test.js spawning this script.',
    issue: 3170,
  },
  {
    path: 'scripts/test/ci_pr_eligibility.test.js',
    reason: 'Runs inside scripts/ci/assert-ci-gate.test.sh when Governance runs assert-ci-gate.test.js (no duplicate workflow step).',
    issue: 3170,
  },
]);
