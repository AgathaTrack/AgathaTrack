'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  shouldWakeFromEvent,
  DEPLOY_WORKFLOW_NAMES,
  RUNNER_WORKFLOW_NAMES,
  MERGE_HANDLER_WORKFLOW_NAME,
  MERGE_HANDLER_WORKFLOW_PATH,
} = require('./issue_pipeline_v2_event_wake');

const ENGINE = ['pawpet-engine'];
const AGENTS = ['pawpet-bot', 'pawpet-claude'];
const REPO = 'AgathaTrack/AgathaTrack';
const REPO_ROOT = path.join(__dirname, '..');

const wake = (eventName, payload, repository = REPO) =>
  shouldWakeFromEvent({ eventName, payload, engineLogins: ENGINE, agentActsAs: AGENTS, repository });

/**
 * Production-shaped `workflow_run` payload for the Agent PR merge handler. Field values follow the
 * shape of GET /repos/{repo}/actions/runs/46971988005 (a relay-dispatched handler run on main,
 * 2026-12-02); the top-level `repository` mirrors the event payload.
 */
function mergeHandlerEvent(runOverrides = {}, topOverrides = {}) {
  return {
    action: 'completed',
    repository: { full_name: REPO },
    workflow_run: {
      id: 46971988005,
      name: MERGE_HANDLER_WORKFLOW_NAME,
      path: MERGE_HANDLER_WORKFLOW_PATH,
      event: 'workflow_dispatch',
      head_branch: 'main',
      status: 'completed',
      conclusion: 'success',
      run_attempt: 1,
      repository: { full_name: REPO },
      head_repository: { full_name: REPO },
      ...runOverrides,
    },
    ...topOverrides,
  };
}

const mergeWake = (runOverrides, topOverrides, repository) =>
  wake('workflow_run', mergeHandlerEvent(runOverrides, topOverrides), repository);

test('schedule and workflow_dispatch always wake (unchanged)', () => {
  assert.equal(wake('schedule', {}).proceed, true);
  assert.equal(wake('workflow_dispatch', {}).proceed, true);
});

test('issues: skip engine sender, accept humans (unchanged)', () => {
  assert.equal(wake('issues', { sender: { login: 'pawpet-engine' } }).proceed, false);
  assert.equal(wake('issues', { sender: { login: 'KanopeeKa' } }).proceed, true);
});

test('issue_comment: trusted association or agent login (unchanged)', () => {
  assert.equal(
    wake('issue_comment', { comment: { user: { login: 'stranger' }, author_association: 'NONE' } }).proceed,
    false,
  );
  assert.equal(
    wake('issue_comment', { comment: { user: { login: 'stranger' }, author_association: 'MEMBER' } }).proceed,
    true,
  );
  assert.equal(
    wake('issue_comment', { comment: { user: { login: 'pawpet-bot' }, author_association: 'NONE' } }).proceed,
    true,
  );
  assert.equal(
    wake('issue_comment', { comment: { user: { login: 'pawpet-engine' }, author_association: 'MEMBER' } }).proceed,
    false,
  );
});

test('pull_request: retired, merged or closed-unmerged alike (PIPE-V2-D-WAKE-001)', () => {
  assert.equal(wake('pull_request', { pull_request: { merged: true } }).proceed, false);
  assert.equal(wake('pull_request', { pull_request: { merged: true } }).reason, 'pr-event-retired');
  assert.equal(wake('pull_request', { pull_request: { merged: false } }).proceed, false);
});

test('merge handler success triggers reconciliation (case 1)', () => {
  const result = mergeWake();
  assert.equal(result.proceed, true);
  assert.equal(result.reason, 'merge-handler-success');
});

test('merge handler failure triggers reconciliation without masking the failure (case 2)', () => {
  // The gate only decides whether the tick runs. The failed handler run stays red in Actions;
  // this classifier never rewrites its conclusion.
  const result = mergeWake({ conclusion: 'failure' });
  assert.equal(result.proceed, true);
  assert.equal(result.reason, 'merge-handler-failure-reconcile');
});

test('merge handler timed_out reconciles like failure (policy)', () => {
  const result = mergeWake({ conclusion: 'timed_out' });
  assert.equal(result.proceed, true);
  assert.equal(result.reason, 'merge-handler-timed_out-reconcile');
});

test('merge handler cancelled and skipped do not wake; sweeper recovers (case 3)', () => {
  assert.deepEqual(mergeWake({ conclusion: 'cancelled' }), {
    proceed: false,
    reason: 'merge-handler-cancelled',
  });
  assert.deepEqual(mergeWake({ conclusion: 'skipped' }), {
    proceed: false,
    reason: 'merge-handler-skipped',
  });
});

test('merge handler other or missing conclusions fail closed (case 4)', () => {
  for (const conclusion of ['neutral', 'action_required', 'stale', 'startup_failure', null, undefined, 'bogus']) {
    const result = mergeWake({ conclusion });
    assert.equal(result.proceed, false, String(conclusion));
    assert.equal(result.reason, 'merge-handler-conclusion-unknown', String(conclusion));
  }
});

test('malformed event metadata is handled conservatively (case 4)', () => {
  assert.equal(wake('workflow_run', { workflow_run: 'not-an-object' }).proceed, false);
  assert.equal(wake('workflow_run', {}).proceed, false);
  assert.equal(wake('workflow_run', null).proceed, false);
  // Merge-handler name with no repository metadata cannot be verified: reject.
  const noRepo = mergeHandlerEvent();
  delete noRepo.repository;
  assert.equal(wake('workflow_run', noRepo).reason, 'untrusted-event-repository');
  const noRun = mergeHandlerEvent();
  delete noRun.workflow_run.head_repository;
  assert.equal(mergeWake(undefined, undefined).proceed, true, 'baseline fixture is valid');
  assert.equal(wake('workflow_run', noRun).reason, 'untrusted-head-repository');
  const noPath = mergeHandlerEvent({ path: undefined });
  assert.equal(wake('workflow_run', noPath).reason, 'untrusted-workflow-path');
});

test('missing expected repository rejects merge-handler wakes (case 4, 5)', () => {
  const result = shouldWakeFromEvent({
    eventName: 'workflow_run',
    payload: mergeHandlerEvent(),
    engineLogins: ENGINE,
    agentActsAs: AGENTS,
  });
  assert.equal(result.proceed, false);
  assert.equal(result.reason, 'repository-unknown');
});

test('unexpected repository or ref is rejected (case 5)', () => {
  assert.equal(mergeWake({ head_repository: { full_name: 'stranger/AgathaTrack' } }).reason, 'untrusted-head-repository');
  assert.equal(mergeWake({ repository: { full_name: 'stranger/AgathaTrack' } }).reason, 'untrusted-run-repository');
  assert.equal(mergeWake({}, { repository: { full_name: 'stranger/AgathaTrack' } }).reason, 'untrusted-event-repository');
  assert.equal(mergeWake({ head_branch: 'cursor/some-feature' }).reason, 'untrusted-ref');
  assert.equal(mergeWake({ head_branch: 'main-fork' }).reason, 'untrusted-ref');
  // A `pull_request`-event run of the handler (PR merge ref) is never a trusted wake.
  assert.equal(mergeWake({ event: 'pull_request', head_branch: 'cursor/x' }).reason, 'untrusted-event');
  // Same display name from another workflow file is rejected.
  assert.equal(mergeWake({ path: '.github/workflows/impostor.yml' }).reason, 'untrusted-workflow-path');
  // Unexpected action on the workflow_run event.
  assert.equal(mergeWake(undefined, { action: 'requested' }).reason, 'unexpected-action');
});

test('unrelated workflow completion keeps existing handling (case 6)', () => {
  assert.equal(
    wake('workflow_run', { workflow_run: { name: 'CI', conclusion: 'success' } }).reason,
    'workflow_run-ignored',
  );
  assert.equal(
    wake('workflow_run', { workflow_run: { name: 'CI', conclusion: 'failure' } }).reason,
    'workflow_run-not-success',
  );
});

test('successful deploy or claude runner completion wakes (case 7)', () => {
  for (const name of DEPLOY_WORKFLOW_NAMES) {
    assert.equal(wake('workflow_run', { workflow_run: { name, conclusion: 'success' } }).proceed, true, name);
  }
  for (const name of RUNNER_WORKFLOW_NAMES) {
    assert.equal(wake('workflow_run', { workflow_run: { name, conclusion: 'success' } }).proceed, true, name);
  }
});

test('deploy failure does not wake (case 7)', () => {
  assert.equal(
    wake('workflow_run', { workflow_run: { name: 'Deploy UAT (uat.agathatrack.com)', conclusion: 'failure' } }).proceed,
    false,
  );
});

test('closed-unmerged PR never causes merge progression (case 10)', () => {
  // No direct PR wake exists; the relay dispatches the handler only when merged == true (below).
  assert.equal(wake('pull_request', { pull_request: { merged: false } }).proceed, false);
  const relay = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/pull-request-relay.yml'), 'utf8');
  const mergeJob = relay.split('  merge-handler:')[1] || '';
  assert.match(mergeJob, /github\.event\.pull_request\.merged == true/, 'relay must gate the handler on merged == true');
  assert.match(mergeJob, /github\.event\.action == 'closed'/);
});

test('duplicate merge-handler wakes classify identically; lifecycle side effects belong to the tick (case 11)', () => {
  // The gate is pure. Two identical wakes produce identical decisions. Exactly-once is not required
  // (spec §4); the single concurrency group plus idempotent tick reconciliation provide convergence.
  const first = mergeWake();
  const second = mergeWake();
  assert.deepEqual(first, second);
});

test('concurrent merges serialise through one concurrency group (case 12, config)', () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/issue-pipeline-v2.yml'), 'utf8');
  assert.match(text, /concurrency:\s*\n\s+group: issue-pipeline-v2\s*\n\s+cancel-in-progress: false/m);
});

test('missed event is recovered by the scheduled sweeper (case 13, config)', () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/issue-pipeline-v2.yml'), 'utf8');
  assert.match(text, /schedule:\s*\n\s+- cron: '11,41 \* \* \* \*'/m);
  assert.equal(wake('schedule', {}).proceed, true);
});

test('issue-pipeline-v2 workflow: no direct PR-close trigger; merge-handler wake (case 14, config)', () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/issue-pipeline-v2.yml'), 'utf8');
  const onBlock = text.split('\npermissions:')[0];
  assert.doesNotMatch(onBlock, /^\s{2}pull_request:/m, 'no pull_request trigger on the pipeline');
  assert.doesNotMatch(text, /pull_request_target/, 'never pull_request_target');
  assert.match(text, /workflow_run:\s*\n\s+workflows:\s*\n(?:\s+- .+\n)*?\s+- Agent PR merge handler\s*\n/m);
  assert.match(text, /types: \[completed\]/);
});

test('workflow chaining: names match real workflows and nothing consumes this pipeline (case 15, config)', () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/issue-pipeline-v2.yml'), 'utf8');
  const listed = [...text.matchAll(/workflow_run:\s*\n\s+workflows:\s*\n((?:\s+- .+\n)+)/g)][0][1]
    .split('\n')
    .map((line) => line.replace(/^\s+- /, '').trim())
    .filter(Boolean);
  assert.deepEqual(listed.sort(), [
    'Agent PR merge handler',
    'Deploy Production (agathatrack.com)',
    'Deploy UAT (uat.agathatrack.com)',
    'Pipeline Claude run',
  ]);
  const workflowsDir = path.join(REPO_ROOT, '.github/workflows');
  const declaredNames = new Set();
  for (const file of fs.readdirSync(workflowsDir)) {
    if (!/\.ya?ml$/.test(file)) continue;
    const head = fs.readFileSync(path.join(workflowsDir, file), 'utf8').match(/^name:\s*(.+)$/m);
    if (head) declaredNames.add(head[1].trim());
    if (file !== 'issue-pipeline-v2.yml') {
      const consumer = fs.readFileSync(path.join(workflowsDir, file), 'utf8');
      assert.doesNotMatch(
        consumer,
        /^\s+- Issue pipeline v2\s*$/m,
        `${file} must not list the pipeline as a workflow_run target (no cycle)`,
      );
    }
  }
  for (const name of listed) {
    assert.ok(declaredNames.has(name), `workflow_run target "${name}" must match a workflow name`);
  }
  assert.ok(fs.existsSync(path.join(REPO_ROOT, MERGE_HANDLER_WORKFLOW_PATH)), 'merge handler file must exist');
});

test('issue-pipeline-v2 workflow: switch guard, tick gating and remaining triggers (#2560, unchanged)', () => {
  const workflowPath = path.join(REPO_ROOT, '.github/workflows/issue-pipeline-v2.yml');
  const text = fs.readFileSync(workflowPath, 'utf8');
  assert.match(
    text,
    /wake-gate:[\s\S]*vars\.ISSUE_PIPELINE_V2 == 'dry-run' \|\| vars\.ISSUE_PIPELINE_V2 == 'on'/m,
    'wake gate must be guarded by ISSUE_PIPELINE_V2',
  );
  const tickBlock = text.split('  tick:')[1] || '';
  assert.match(tickBlock, /needs\.wake-gate\.outputs\.proceed == 'true'/m, 'tick must depend on wake gate');
  assert.match(text, /issues:\s*\n\s+types:\s*\[edited, labeled, closed, reopened\]/m);
  assert.match(text, /issue_comment:\s*\n\s+types:\s*\[created\]/m);
  assert.match(text, /- Deploy Production \(agathatrack\.com\)/m);
  assert.match(text, /- Pipeline Claude run/m);
  assert.match(text, /issue_pipeline_v2_event_wake\.js/m);
});
