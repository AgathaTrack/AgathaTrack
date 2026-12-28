'use strict';

/**
 * Babysit merge preflight ↔ pipeline delivery guard (PR A). Spawns the guard CLI so ESM
 * entrypoints stay free of mixed CJS graph edges.
 */

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const REFS_ISSUE_RE = /\b(?:fixes|closes|resolves|refs)\s+#(\d+)\b/gi;

/**
 * @param {{ body?: string, title?: string }} pr
 * @returns {number[]}
 */
function referencedIssueNumbers(pr) {
  const numbers = new Set();
  for (const text of [pr?.body, pr?.title].filter(Boolean)) {
    REFS_ISSUE_RE.lastIndex = 0;
    let match;
    while ((match = REFS_ISSUE_RE.exec(String(text))) !== null) {
      const n = Number(match[1]);
      if (Number.isInteger(n) && n > 0) {
        numbers.add(n);
      }
    }
  }
  return [...numbers].sort((a, b) => a - b);
}

function primaryRefsIssue(pr) {
  return referencedIssueNumbers(pr)[0] ?? null;
}

/**
 * @param {{
 *   operation: string,
 *   issueNumber: number,
 *   role: string,
 *   prNumber?: number|null,
 *   waitLaunch?: boolean,
 *   repoRoot?: string,
 *   env?: NodeJS.ProcessEnv,
 * }} input
 */
function runPipelineDeliveryGuardSync(input) {
  // GH-04b merge-coordination fixtures set GH_FAKE_STATE; guard coverage lives in unit tests.
  if (process.env.GH_FAKE_STATE) {
    return process.env.GH_FAKE_GUARD_REFUSES
      ? { status: 2, stdout: 'refused: no-worker-authority (fixture)', stderr: '' }
      : { status: 0, stdout: '{"allowed":true}', stderr: '' };
  }
  const root = input.repoRoot || path.resolve(__dirname, '..', '..');
  const script = path.join(root, 'scripts', 'pipeline_delivery_guard.js');
  const args = [
    script,
    '--operation',
    input.operation,
    '--issue',
    String(input.issueNumber),
    '--role',
    input.role,
  ];
  if (input.prNumber != null) {
    args.push('--pr', String(input.prNumber));
  }
  if (input.waitLaunch) {
    args.push('--wait-launch');
  }
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    env: input.env || process.env,
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

/** Skills whose invocation is itself the owner's merge request (GITHUB-ISSUE-WORKFLOW-D-013). */
const MERGE_DRIVERS = Object.freeze(['babysit-plus', 'babysit-uat']);

/**
 * True when a merge-driving skill runs outside the pipeline. Runs the engine launched, and sessions
 * that declare a delivery role (orchestrators, workers), always go through the guard.
 * @param {string|null|undefined} driver
 * @param {NodeJS.ProcessEnv} [env]
 */
function driverSkipsDeliveryGuard(driver, env = process.env) {
  return MERGE_DRIVERS.includes(driver) && !env.PIPELINE_AGENT_ID && !env.PIPELINE_DELIVERY_ROLE;
}

/**
 * Map guard exit codes to merge-preflight evaluation shape.
 * @param {number|null|undefined} status
 * @param {string} [stdout] guard output; its reason is reported as `detail`
 * @returns {object|null}
 */
function mapGuardExitToMergeBlock(status, stdout = '') {
  const detail = /^refused: (\S+)/m.exec(stdout)?.[1];
  if (status === 0) {
    return null;
  }
  if (status === 5) {
    return {
      allowed: false,
      exitCode: 2,
      reason: 'delivery_launch_pending',
      action: 'wait',
    };
  }
  if (status === 4) {
    return {
      allowed: false,
      exitCode: 3,
      reason: 'delivery_guard_park',
      detail,
      action: 'halt',
    };
  }
  if (status === 2) {
    return {
      allowed: false,
      exitCode: 3,
      reason: 'delivery_guard_refused',
      detail,
      action: 'halt',
    };
  }
  return {
    allowed: false,
    exitCode: 3,
    reason: 'delivery_guard_error',
    action: 'halt',
  };
}

module.exports = {
  MERGE_DRIVERS,
  driverSkipsDeliveryGuard,
  referencedIssueNumbers,
  primaryRefsIssue,
  runPipelineDeliveryGuardSync,
  mapGuardExitToMergeBlock,
};
