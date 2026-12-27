import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  BLOCKING_GOVERNANCE_STEPS,
  CI_GATE_REQUIRED_CALLERS,
} from './governance-blocking-steps.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function readWorkflow(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function jobSectionById(workflowText, jobId) {
  const start = workflowText.indexOf(`  ${jobId}:`);
  assert.ok(start >= 0, `job id ${jobId} not found in workflow`);
  const tail = workflowText.slice(start + 1);
  const nextJob = tail.match(/\n  [a-z0-9-]+:\n/);
  const end = nextJob ? start + 1 + nextJob.index : workflowText.length;
  return workflowText.slice(start, end);
}

function stepRunsBlocking(section, runIncludes, runExcludes = []) {
  const lines = section.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('run:')) continue;
    const runLine = line.includes('run: |')
      ? lines.slice(i, i + 12).join('\n')
      : line;
    if (!runIncludes.every((needle) => runLine.includes(needle))) continue;
    if (runExcludes.some((needle) => runLine.includes(needle))) continue;
    const block = lines.slice(Math.max(0, i - 6), i + 8).join('\n');
    assert.doesNotMatch(
      block,
      /continue-on-error:\s*true/,
      `blocking step must not use continue-on-error: ${runIncludes.join(', ')}`,
    );
    return true;
  }
  return false;
}

test('each governance gate is a blocking CI step in the required workflows', () => {
  for (const step of BLOCKING_GOVERNANCE_STEPS) {
    const workflow = readWorkflow(step.ci.workflow);
    const section = jobSectionById(workflow, step.ci.jobId);
    assert.ok(
      stepRunsBlocking(section, step.ci.runIncludes, step.ci.runExcludes ?? []),
      `${step.id}: expected blocking run containing ${step.ci.runIncludes.join(' + ')} in ${step.ci.workflow} job ${step.ci.jobId}`,
    );
  }
});

test('ci-gate aggregates test-suite and flutter-coverage (coverage gates block merge)', () => {
  const ciYml = readWorkflow('.github/workflows/ci.yml');
  for (const job of ['test-suite', 'flutter-coverage']) {
    assert.match(ciYml, new RegExp(`\\n\\s+${job}:\\n`));
    assert.match(ciYml, new RegExp(`-\\s+${job}\\s*\\n`), `ci-gate needs must include ${job}`);
  }
  for (const job of CI_GATE_REQUIRED_CALLERS) {
    assert.match(
      readWorkflow('scripts/ci/assert-ci-gate.sh'),
      new RegExp(`\\[${job.replace(/-/g, '\\-')}\\]`),
      `assert-ci-gate.sh must track ${job}`,
    );
  }
});

/** Checkout paths and env that a workflow job really hands to assert-ci-gate.sh. */
function gateInvocation(section) {
  const sparse = section.match(/sparse-checkout: \|\n((?: {12}\S.*\n)+)/);
  assert.ok(sparse, 'gate job must declare a sparse-checkout list');
  const step = section.slice(section.lastIndexOf('- name:', section.indexOf('run: bash scripts/ci/assert-ci-gate.sh')));
  const env = {};
  for (const [, key, raw] of step.matchAll(/^ {10}([A-Z0-9_]+): (.+)$/gm)) {
    const value = raw.trim().replace(/^'(.*)'$/, '$1');
    if (!value.startsWith('${{')) env[key] = value;
    // Job results resolve to success; lifecycle and scope inputs stay empty, as on a push to main.
    else env[key] = key.startsWith('CI_') && !key.startsWith('CI_E2E_') ? '' : 'success';
  }
  return { paths: sparse[1].trim().split(/\s+/), env };
}

for (const [workflow, jobId] of [
  ['.github/workflows/_reusable-ci-gate.yml', 'gate'],
  ['.github/workflows/ci-full-audit.yml', 'audit-gate'],
]) {
  test(`${workflow} gives assert-ci-gate.sh every file and result it needs`, (t) => {
    const { paths, env } = gateInvocation(jobSectionById(readWorkflow(workflow), jobId));
    const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-gate-sparse-'));
    t.after(() => fs.rmSync(tree, { recursive: true, force: true }));
    for (const rel of paths) {
      fs.mkdirSync(path.dirname(path.join(tree, rel)), { recursive: true });
      fs.copyFileSync(path.join(REPO_ROOT, rel), path.join(tree, rel));
    }
    const runGate = (overrides = {}) =>
      spawnSync('bash', ['scripts/ci/assert-ci-gate.sh'], {
        cwd: tree,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, ...env, ...overrides },
      });

    const green = runGate();
    assert.equal(green.status, 0, `all jobs green must pass: ${green.stdout}${green.stderr}`);
    const red = runGate({ FLUTTER_TEST: 'failure' });
    assert.equal(red.status, 1, 'a failed job must fail the gate');
    assert.match(red.stdout, /CI gate failed/);
  });
}
