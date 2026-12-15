'use strict';

/**
 * Babysit merge preflight ↔ pipeline delivery guard (PR A). Spawns the guard CLI so ESM
 * entrypoints stay free of mixed CJS graph edges.
 */

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { refsIssueNumbers } = require('./check_duplicate_open_pr_lib');

/**
 * @param {{ body?: string, title?: string }} pr
 * @returns {number|null}
 */
function primaryRefsIssue(pr) {
  const nums = [...refsIssueNumbers(pr || {})].sort((a, b) => a - b);
  return nums.length > 0 ? nums[0] : null;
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

/**
 * Map guard exit codes to merge-preflight evaluation shape.
 * @param {number|null|undefined} status
 * @returns {object|null}
 */
function mapGuardExitToMergeBlock(status) {
  if (status === 0) {
    return null;
  }
  if (status === 5 || status === 4) {
    return {
      allowed: false,
      exitCode: 2,
      reason: 'delivery_launch_pending',
      action: 'wait',
    };
  }
  if (status === 2) {
    return {
      allowed: false,
      exitCode: 3,
      reason: 'delivery_guard_refused',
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
  primaryRefsIssue,
  runPipelineDeliveryGuardSync,
  mapGuardExitToMergeBlock,
};