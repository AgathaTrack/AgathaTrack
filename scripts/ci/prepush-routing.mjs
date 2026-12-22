/**
 * Path triggers for local pre-push governance (changed-files mode).
 * Full `pre-push.sh` still runs every step via prepush_governance_core().
 *
 * @typedef {{
 *   unknown: boolean,
 *   toolingWorkflowOnly: boolean,
 *   hasServer: boolean,
 *   hasFlutter: boolean,
 *   hasE2e: boolean,
 *   hasDb: boolean,
 *   hasCursor: boolean,
 *   hasGithub: boolean,
 *   hasScripts: boolean,
 *   hasWorkflows: boolean,
 *   hasScriptsCi: boolean,
 *   hasDocsAgentEfficiency: boolean,
 *   hasPipeline: boolean,
 *   any: boolean,
 * }} ChangedContext
 */

/** @param {string} path */
function matchesAny(path, patterns) {
  return patterns.some((re) => re.test(path));
}

const SERVER = [/^server\//];
const FLUTTER = [/^flutter_app\//];
const E2E = [/^e2e\//];
const DB = [/^db\//, /^scripts\/db\//, /^e2e\/scripts\/bootstrap-db\.sh$/];
const CURSOR = [/^\.cursor\//];
const GITHUB = [/^\.github\//];
const SCRIPTS = [/^scripts\//];
const WORKFLOWS = [/^\.github\/workflows\//];
const SCRIPTS_CI = [/^scripts\/ci\//];
const DOCS_AE = [/^docs\/agent-efficiency\//];
const PIPELINE = [
  /^scripts\/pipeline_runners\//,
  /^\.github\/pipeline-agents\.json$/,
  /^\.github\/workflows\/issue-pipeline-v2\.yml$/,
  /^scripts\/issue_pipeline/,
  /^scripts\/pipeline_/,
  /^scripts\/lib\/pipeline_/,
];

/** Paths that never widen to full governance when they are the only changes. */
const LOCAL_TOOLING_WORKFLOW_ONLY = [
  /^\.github\/workflows\//,
  /^scripts\/ci\//,
  /^scripts\/lib\/prepush-/,
  /^scripts\/pre-push/,
  /^scripts\/ci\/governance-blocking-steps\.mjs$/,
  /^docs\/agent-efficiency\/governance-gates\.md$/,
  /^docs\/agent-efficiency\/autonomous-pr-policy\.md$/,
];

const KNOWN_NARROW = [
  /^docs\//,
  /^\.agents\//,
  /^\.cursor\//,
  /^CONTRIBUTING\.md$/,
  /^replit\.md$/,
  /^\.github\/scripts\//,
  /^\.github\/ISSUE_TEMPLATE\//,
  /^\.github\/pull_request_template\.md$/,
  ...LOCAL_TOOLING_WORKFLOW_ONLY,
  ...SERVER,
  ...FLUTTER,
  ...E2E,
  ...DB,
  ...CURSOR,
  ...GITHUB,
  ...SCRIPTS,
];

/**
 * @param {readonly string[]} changedPaths
 * @returns {ChangedContext}
 */
export function classifyChangedPaths(changedPaths) {
  const paths = changedPaths.filter(Boolean);
  const ctx = {
    unknown: false,
    toolingWorkflowOnly: false,
    hasServer: false,
    hasFlutter: false,
    hasE2e: false,
    hasDb: false,
    hasCursor: false,
    hasGithub: false,
    hasScripts: false,
    hasWorkflows: false,
    hasScriptsCi: false,
    hasDocsAgentEfficiency: false,
    hasPipeline: false,
    any: paths.length > 0,
  };
  if (!ctx.any) return ctx;

  let onlyToolingWorkflow = true;
  for (const p of paths) {
    if (!KNOWN_NARROW.some((re) => re.test(p))) {
      ctx.unknown = true;
    }
    if (!LOCAL_TOOLING_WORKFLOW_ONLY.some((re) => re.test(p))) {
      onlyToolingWorkflow = false;
    }
    if (matchesAny(p, SERVER)) ctx.hasServer = true;
    if (matchesAny(p, FLUTTER)) ctx.hasFlutter = true;
    if (matchesAny(p, E2E)) ctx.hasE2e = true;
    if (matchesAny(p, DB)) ctx.hasDb = true;
    if (matchesAny(p, CURSOR)) ctx.hasCursor = true;
    if (matchesAny(p, GITHUB)) ctx.hasGithub = true;
    if (matchesAny(p, SCRIPTS)) ctx.hasScripts = true;
    if (matchesAny(p, WORKFLOWS)) ctx.hasWorkflows = true;
    if (matchesAny(p, SCRIPTS_CI)) ctx.hasScriptsCi = true;
    if (matchesAny(p, DOCS_AE)) ctx.hasDocsAgentEfficiency = true;
    if (matchesAny(p, PIPELINE)) ctx.hasPipeline = true;
  }
  ctx.toolingWorkflowOnly = onlyToolingWorkflow && paths.length > 0;
  return ctx;
}

/**
 * @typedef {'always' | 'tooling' | 'workflows' | 'server' | 'flutter' | 'e2e' | 'db' | 'cursor' | 'deploy' | 'pipeline'} PrepushRouteTag
 */

/**
 * @typedef {{
 *   id: string,
 *   tags: PrepushRouteTag[],
 *   gateId?: string,
 *   command?: string,
 *   needsMergeBase?: boolean,
 *   needsChangedPaths?: boolean,
 * }} PrepushRouteStep
 */

/** Ordered steps for changed-files governance (subset of prepush_governance_core). */
export const PREPUSH_ROUTE_STEPS = Object.freeze([
  { id: 'bdd-priority-tags', tags: ['always'], gateId: 'bdd-priority-tags' },
  { id: 'file-size', tags: ['always'], gateId: 'file-size' },
  { id: 'hardcoded-shell-return-to', tags: ['tooling', 'workflows'], gateId: 'hardcoded-shell-return-to' },
  { id: 'frozen-boundaries', tags: ['flutter', 'server'], gateId: 'frozen-boundaries' },
  { id: 'care-item-boundary', tags: ['server', 'flutter'], gateId: 'care-item-boundary' },
  { id: 'feature-imports', tags: ['flutter'], gateId: 'feature-imports' },
  { id: 'feature-imports-fixture', tags: ['flutter'], command: 'node --test scripts/check_feature_imports.test.js' },
  { id: 'prepush-runner-tests', tags: ['tooling', 'workflows'], gateId: 'prepush-runner-tests' },
  { id: 'execute-plan-example', tags: ['tooling'], command: 'node scripts/validate_execute_plan_snapshot.js .agents/plans/_example.v2.snapshot.json' },
  { id: 'execute-plan-drift', tags: ['tooling', 'workflows'], gateId: 'execute-plan-snapshot-drift' },
  { id: 'assert-ci-gate', tags: ['tooling', 'workflows'], command: 'node --test scripts/ci/assert-ci-gate.test.js' },
  { id: 'governance-blocking-steps', tags: ['tooling', 'workflows'], command: 'node --test scripts/ci/governance-blocking-steps.test.mjs' },
  { id: 'prepush-parity', tags: ['tooling', 'workflows'], gateId: 'prepush-parity-tests' },
  { id: 'ci-retry-budget-refs', tags: ['tooling', 'workflows'], gateId: 'ci-retry-budget-refs-test' },
  { id: 'ci-scope', tags: ['tooling', 'workflows'], command: 'node --test scripts/ci/ci-scope.test.js' },
  { id: 'flutter-shards', tags: ['tooling', 'workflows', 'flutter', 'e2e'], command: 'node scripts/ci/flutter-shards.mjs check' },
  { id: 'flutter-shards-tests', tags: ['tooling', 'workflows'], command: 'node --test scripts/ci/flutter-shards.test.mjs scripts/ci/flutter-shard-runner.test.mjs' },
  { id: 'cursor-fast-model-ban', tags: ['tooling', 'cursor'], gateId: 'cursor-fast-model-ban' },
  { id: 'skill-frontmatter', tags: ['tooling', 'cursor'], gateId: 'skill-frontmatter' },
  { id: 'secondary-review-config', tags: ['tooling', 'workflows'], command: 'node scripts/check_secondary_review_config.js' },
  { id: 'delivery-skills', tags: ['tooling'], command: 'node scripts/check_delivery_issue_skill.js' },
  { id: 'analyse-skill', tags: ['tooling'], command: 'node scripts/check_analyse_issue_skill.js' },
  { id: 'ship-skill', tags: ['tooling'], command: 'node scripts/check_ship_issue_skill.js' },
  { id: 'babysit-skill-family', tags: ['tooling'], command: 'node --test scripts/check_babysit_skill_family.test.js' },
  { id: 'openapi', tags: ['server'], command: 'node scripts/validate_openapi.js' },
  { id: 'openapi-test', tags: ['server', 'tooling'], command: 'node --test scripts/validate_openapi.test.js' },
  { id: 'eslint', tags: ['server'], gateId: 'eslint' },
  { id: 'eslint-test', tags: ['server', 'tooling'], command: 'node --test scripts/validate_eslint.test.js' },
  { id: 'require-non-prod-wrappers', tags: ['workflows', 'deploy'], gateId: 'require-non-prod-wrappers' },
  { id: 'migration-manifest', tags: ['db'], command: 'node scripts/db/check-migration-manifest.js' },
  { id: 'migration-freshness', tags: ['db'], command: 'migration-canonical-freshness', needsMergeBase: true, needsChangedPaths: true },
  { id: 'migration-sql', tags: ['db'], command: 'node scripts/check_migration_sql_transactions.js' },
  { id: 'occurrence-writes', tags: ['server'], gateId: 'occurrence-writes' },
  { id: 'pg-pool-bootstrap', tags: ['server'], gateId: 'pg-pool-bootstrap' },
  { id: 'cpanel-startup', tags: ['server', 'tooling'], command: 'node scripts/check_cpanel_startup_entry.js' },
  { id: 'bdd-coverage', tags: ['e2e', 'flutter'], gateId: 'bdd-coverage' },
  { id: 'e2e-debug-resolve', tags: ['tooling'], gateId: 'e2e-debug-resolve-test' },
  { id: 'e2e-debug-status', tags: ['tooling'], gateId: 'e2e-debug-status-test' },
  { id: 'merge-preflight-tests', tags: ['tooling', 'workflows'], command: 'node --test scripts/babysit_merge_preflight.test.js' },
  { id: 'merge-gates-lib', tags: ['tooling', 'workflows'], command: 'node --test scripts/babysit_merge_gates_lib.test.js' },
  { id: 'uat-ssh-pin', tags: ['workflows', 'deploy'], gateId: 'uat-ssh-action-pin' },
  { id: 'prod-deploy-db', tags: ['workflows', 'deploy'], gateId: 'prod-deploy-db-commands' },
  { id: 'shellcheck-uat-deploy', tags: ['workflows', 'deploy'], command: 'bash scripts/ci/shellcheck-uat-deploy-scripts.sh' },
]);

/**
 * @param {ChangedContext} ctx
 * @returns {PrepushRouteStep[]}
 */
export function stepsForChangedContext(ctx) {
  if (!ctx.any) return PREPUSH_ROUTE_STEPS.filter((s) => s.tags.includes('always'));
  if (ctx.unknown) {
    return PREPUSH_ROUTE_STEPS;
  }
  if (ctx.toolingWorkflowOnly) {
    return PREPUSH_ROUTE_STEPS.filter((s) =>
      s.tags.some((t) => t === 'tooling' || t === 'workflows' || t === 'deploy' || t === 'always'),
    );
  }
  const active = new Set(['always', 'tooling', 'workflows', 'deploy']);
  if (ctx.hasServer) active.add('server');
  if (ctx.hasFlutter) active.add('flutter');
  if (ctx.hasE2e) active.add('e2e');
  if (ctx.hasDb) active.add('db');
  if (ctx.hasCursor) active.add('cursor');
  if (ctx.hasPipeline) active.add('pipeline');
  if (ctx.hasDocsAgentEfficiency) active.add('tooling');
  return PREPUSH_ROUTE_STEPS.filter((s) => s.tags.some((t) => active.has(t)));
}