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

test('a failed full audit reaches the alert job', () => {
  const workflow = readWorkflow('.github/workflows/ci-full-audit.yml');
  // continue-on-error makes needs.audit-gate.result report success, which skips the alert.
  assert.doesNotMatch(jobSectionById(workflow, 'audit-gate'), /^ +continue-on-error:/m);
  const alert = jobSectionById(workflow, 'spawn-agent-on-failure');
  assert.match(alert, /needs: \[decide, audit-gate\]/);
  assert.match(alert, /needs\.audit-gate\.result == 'failure'/);
  assert.match(alert, /run: bash scripts\/ci\/spawn-ci-audit-agent-issue\.sh/);
});

/** Runs the alert script with a stub gh; returns its exit status and the gh calls it made. */
function runAuditAlert(t, listBehaviour) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-audit-alert-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const log = path.join(dir, 'calls');
  fs.writeFileSync(
    path.join(dir, 'gh'),
    `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >>"${log}"\nif [[ "$1 $2" == "issue list" ]]; then ${listBehaviour}; fi\n`,
    { mode: 0o755 },
  );
  const result = spawnSync('bash', [path.join(REPO_ROOT, 'scripts/ci/spawn-ci-audit-agent-issue.sh')], {
    encoding: 'utf8',
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      AUDIT_SHA: 'abc1234def',
      AUDIT_RUN_URL: 'https://example.invalid/run/1',
    },
  });
  return { status: result.status, output: result.stdout + result.stderr, calls: fs.readFileSync(log, 'utf8') };
}

test('audit alert opens an issue when none is open', (t) => {
  const { status, output, calls } = runAuditAlert(t, 'true');
  assert.equal(status, 0, output);
  assert.match(calls, /^label create ci-audit --force /m);
  assert.match(calls, /^issue create --title ci-audit: full suite failed on main@abc1234 /m);
  assert.doesNotMatch(calls, /^issue comment/m);
});

test('audit alert comments on the open issue instead of opening another', (t) => {
  const { status, output, calls } = runAuditAlert(t, 'echo 42');
  assert.equal(status, 0, output);
  assert.match(calls, /^issue comment 42 .*abc1234def.*https:\/\/example\.invalid\/run\/1/m);
  assert.doesNotMatch(calls, /^issue create/m);
});

test('audit alert still opens an issue when the lookup fails', (t) => {
  const { status, output, calls } = runAuditAlert(t, 'exit 1');
  assert.equal(status, 0, output);
  assert.match(calls, /^issue create /m);
});

const AUDIT_HEAD = 'headsha';
/** One history line as the counter reads it: created_at, run id, commit. */
const auditRun = (id, daysAgo, sha) =>
  `${new Date(Date.now() - daysAgo * 86400e3).toISOString().slice(0, 19)}Z ${id} ${sha}`;

/** Runs the merge counter with a stub gh that answers from the given run history. */
function runMergeCounter(t, { success = [], failure = [], gates = {}, aheadBy = {}, failOn = '' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-audit-counter-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const log = path.join(dir, 'calls');
  const write = (name, body) => fs.writeFileSync(path.join(dir, name), body);
  write('calls', '');
  write('out', '');
  write('runs-success', success.join('\n'));
  write('runs-failure', failure.join('\n'));
  for (const [id, conclusion] of Object.entries(gates)) write(`gate-${id}`, conclusion);
  for (const [sha, count] of Object.entries(aheadBy)) write(`ahead-${sha}`, String(count));
  fs.writeFileSync(
    path.join(dir, 'gh'),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"${log}"
if [[ -n "${failOn}" && "$*" == *"${failOn}"* ]]; then echo 'HTTP 500' >&2; exit 1; fi
case "$*" in
  *status=success*) cat "${dir}/runs-success" ;;
  *status=failure*) cat "${dir}/runs-failure" ;;
  */jobs*) id="\${2%/jobs*}"; cat "${dir}/gate-\${id##*/}" 2>/dev/null || true ;;
  */compare/*...${AUDIT_HEAD}*) base="\${2##*/compare/}"; cat "${dir}/ahead-\${base%%...*}" ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`,
    { mode: 0o755 },
  );
  const result = spawnSync('bash', [path.join(REPO_ROOT, 'scripts/ci/merge-audit-counter.sh')], {
    encoding: 'utf8',
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_SHA: AUDIT_HEAD,
      GITHUB_OUTPUT: path.join(dir, 'out'),
    },
  });
  return {
    status: result.status,
    output: result.stdout + result.stderr,
    calls: fs.readFileSync(log, 'utf8'),
    outputs: Object.fromEntries(
      fs.readFileSync(path.join(dir, 'out'), 'utf8').trim().split('\n').map((line) => line.split('=')),
    ),
  };
}

test('full audit waits for 12 merges since the last audited commit', (t) => {
  for (const [ahead, shouldRun, reason] of [
    [0, 'false', ''],
    [11, 'false', ''],
    [12, 'true', 'merge_threshold_12'],
    [13, 'true', 'merge_threshold_12'],
  ]) {
    const { status, output, outputs } = runMergeCounter(t, {
      success: [auditRun(1, 1, 'aaa')],
      gates: { 1: 'success' },
      aheadBy: { aaa: ahead },
    });
    assert.equal(status, 0, output);
    assert.deepEqual(outputs, { merge_count: String(ahead), should_run: shouldRun, reason });
    assert.equal(output.includes('::notice::CI full audit skipped'), shouldRun === 'false');
  }
});

test('runs that skipped the audit do not reset the merge count', (t) => {
  const { status, output, outputs } = runMergeCounter(t, {
    success: [auditRun(3, 0.1, 'ccc'), auditRun(2, 0.2, 'bbb'), auditRun(1, 1, 'aaa')],
    gates: { 1: 'success', 2: 'skipped' },
    aheadBy: { aaa: 12, bbb: 2, ccc: 1 },
  });
  assert.equal(status, 0, output);
  assert.equal(outputs.should_run, 'true');
  assert.equal(outputs.merge_count, '12');
});

test('a failed audit counts as the last audit when it is the newest', (t) => {
  const { status, output, outputs } = runMergeCounter(t, {
    success: [auditRun(1, 3, 'aaa')],
    failure: [auditRun(2, 1, 'bbb')],
    gates: { 1: 'success', 2: 'failure' },
    aheadBy: { aaa: 20, bbb: 4 },
  });
  assert.equal(status, 0, output);
  assert.deepEqual(outputs, { merge_count: '4', should_run: 'false', reason: '' });
});

test('full audit runs when none ran in the last 7 days', (t) => {
  const { status, output, outputs, calls } = runMergeCounter(t, { success: [auditRun(3, 1, 'ccc')] });
  assert.equal(status, 0, output);
  assert.deepEqual(outputs, { merge_count: 'unknown', should_run: 'true', reason: 'stale_7d' });
  const since = Date.parse(calls.match(/created=>=(\S+)/)[1]);
  assert.ok(Math.abs(Date.now() - since - 7 * 86400e3) < 60e3, 'history window is 7 days');
});

test('a failed lookup fails the counter instead of deciding', (t) => {
  for (const failOn of ['status=success', 'status=failure', '/jobs', '/compare/']) {
    const { status, outputs } = runMergeCounter(t, {
      success: [auditRun(1, 1, 'aaa')],
      gates: { 1: 'success' },
      aheadBy: { aaa: 1 },
      failOn,
    });
    assert.notEqual(status, 0, `${failOn} failure must fail the step`);
    assert.equal(outputs.should_run, undefined);
  }
});

test('full audit workflow matches what the merge counter reads', () => {
  const workflow = readWorkflow('.github/workflows/ci-full-audit.yml');
  const script = fs.readFileSync(path.join(REPO_ROOT, 'scripts/ci/merge-audit-counter.sh'), 'utf8');
  const [, gateJob] = script.match(/^GATE_JOB="(.+)"$/m);
  assert.ok(jobSectionById(workflow, 'audit-gate').includes(`name: ${gateJob}\n`));
  assert.match(workflow, /^ {2}actions: (read|write)$/m);
  // workflow_run jobs cannot save a cache, so state kept there is lost on every run.
  assert.doesNotMatch(workflow, /actions\/cache/);
});
