#!/usr/bin/env node
/**
 * Run governance checks for pre-push-changed (path-routed). Full suite stays in prepush_governance_core().
 *
 * Env: PREPUSH_CHANGED_PATHS (newline-separated), PREPUSH_MERGE_BASE (optional).
 */
import { spawnSync } from 'node:child_process';

import { REPO_ROOT } from './governance-gate-lib.mjs';
import { classifyChangedPaths, stepsForChangedContext } from './prepush-routing.mjs';

function runShell(command, extraEnv = {}) {
  const result = spawnSync(command, {
    shell: true,
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runGate(gateId) {
  runShell(`node scripts/ci/run-governance-gate.mjs ${gateId}`);
}

function main() {
  const changedRaw = process.env.PREPUSH_CHANGED_PATHS ?? '';
  const changed = changedRaw.split('\n').map((l) => l.trim()).filter(Boolean);
  const ctx = classifyChangedPaths(changed);
  const steps = stepsForChangedContext(ctx);

  if (ctx.unknown) {
    console.error('prepush-governance: unknown path in diff — caller must run full prepush_governance_core');
    process.exit(2);
  }

  console.log(
    `==> Governance (routed: ${steps.length} steps, toolingWorkflowOnly=${ctx.toolingWorkflowOnly})`,
  );

  const mergeBase = process.env.PREPUSH_MERGE_BASE ?? '';
  for (const step of steps) {
    console.log(`==> ${step.id}`);
    if (step.gateId) {
      runGate(step.gateId);
      continue;
    }
    if (step.command === 'migration-canonical-freshness') {
      const args = ['node', 'scripts/db/check-migration-canonical-freshness.js', '--base-ref', mergeBase];
      for (const p of changed) args.push('--extra-path', p);
      const result = spawnSync(args[0], args.slice(1), {
        cwd: REPO_ROOT,
        stdio: 'inherit',
        env: process.env,
      });
      if (result.status !== 0) process.exit(result.status ?? 1);
      continue;
    }
    if (step.command) {
      runShell(step.command);
    }
  }
}

main();