'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateDoneHandoffGuard,
  handoffGuardExempt,
  HANDOFF_REFUSAL,
  uniqueCommitsAheadOfMain,
} = require('./pipeline_done_handoff_guard');

const REPO = 'AgathaTrack/AgathaTrack';
const TOKEN = 'test-token';
const ISSUE = 42;

test('handoffGuardExempt: doorbell stages and closeout skip the guard', () => {
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'To do' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'In analysis' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'In Main' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'acceptance' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_PURPOSE: 'closeout' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_DOORBELL_V2: '1' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: '[REDACTED]', PIPELINE_PURPOSE: 'delivery' }), false);
});

test('evaluateDoneHandoffGuard allows no unique commits on the branch', async () => {
  const out = await evaluateDoneHandoffGuard({
    repo: REPO,
    issueNumber: ISSUE,
    token: TOKEN,
    env: { PIPELINE_STAGE: '[REDACTED]', PIPELINE_PURPOSE: 'delivery' },
    gitInfo: { head: 'cursor/feature', ahead: 0 },
    openLinkedPrsForHead: async () => {
      throw new Error('should not query PRs');
    },
  });
  assert.equal(out.reason, 'no-unique-commits');
});

test('evaluateDoneHandoffGuard allows handoff when a linked open PR matches head', async () => {
  const out = await evaluateDoneHandoffGuard({
    repo: REPO,
    issueNumber: ISSUE,
    token: TOKEN,
    env: { PIPELINE_STAGE: '[REDACTED]', PIPELINE_PURPOSE: 'delivery' },
    gitInfo: { head: 'cursor/feature', ahead: 3 },
    openLinkedPrsForHead: [{ number: 99, state: 'open', body: 'Refs #42' }],
  });
  assert.equal(out.reason, 'open-linked-pr');
});

test('evaluateDoneHandoffGuard refuses when ahead of main without linked open PR', async () => {
  await assert.rejects(
    evaluateDoneHandoffGuard({
      repo: REPO,
      issueNumber: ISSUE,
      token: TOKEN,
      env: { PIPELINE_STAGE: '[REDACTED]', PIPELINE_PURPOSE: 'delivery' },
      gitInfo: { head: 'cursor/orphan', ahead: 2 },
      openLinkedPrsForHead: [],
    }),
    (error) => {
      assert.equal(error.code, 'done-handoff-refused');
      assert.equal(error.message, HANDOFF_REFUSAL);
      return true;
    },
  );
});

test('uniqueCommitsAheadOfMain counts only commits not on main', () => {
  const { mkdtempSync, writeFileSync } = require('fs');
  const { join } = require('path');
  const { tmpdir } = require('os');
  const { spawnSync } = require('child_process');
  const dir = mkdtempSync(join(tmpdir(), 'handoff-guard-'));
  const run = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  run(['init', '-b', 'main']);
  writeFileSync(join(dir, 'README'), 'base\n');
  run(['add', 'README']);
  run(['commit', '-m', 'base']);
  run(['branch', 'feature']);
  run(['checkout', 'feature']);
  writeFileSync(join(dir, 'README'), 'change\n');
  run(['add', 'README']);
  run(['commit', '-m', 'delivery']);
  const info = uniqueCommitsAheadOfMain({ cwd: dir });
  assert.equal(info.head, 'feature');
  assert.equal(info.ahead, 1);
});