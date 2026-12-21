'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateDoneHandoffGuard,
  handoffGuardExempt,
  HANDOFF_REFUSAL,
} = require('./pipeline_done_handoff_guard');

const REPO = 'AgathaTrack/AgathaTrack';
const TOKEN = 'test-token';
const ISSUE = 42;

test('handoffGuardExempt: doorbell, babysit, programmes and closeout skip the guard', () => {
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'To do' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'In analysis' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'In Main' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_STAGE: 'acceptance' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_PURPOSE: 'closeout' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_PURPOSE: 'babysit' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_DOORBELL_V2: '1' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_METHOD: 'light-plan', PIPELINE_PURPOSE: 'delivery' }), true);
  assert.equal(handoffGuardExempt({ PIPELINE_METHOD: 'PR', PIPELINE_PURPOSE: 'delivery' }), false);
  assert.equal(handoffGuardExempt({ PIPELINE_METHOD: 'PR', PIPELINE_PURPOSE: 'resume' }), false);
});

test('listOpenLinkedPrsForHead requires base main', async () => {
  const { listOpenLinkedPrsForHead } = require('./pipeline_done_handoff_guard');
  const linked = await listOpenLinkedPrsForHead({
    owner: 'o',
    repo: 'r',
    issueNumber: 42,
    headBranch: 'cursor/feature',
    token: TOKEN,
    restFn: async () => [
      { number: 1, state: 'open', body: 'Refs #42', base: { ref: 'main' }, head: { ref: 'cursor/feature' } },
      { number: 2, state: 'open', body: 'Refs #42', base: { ref: 'cursor/plan-integration' }, head: { ref: 'cursor/feature' } },
    ],
  });
  assert.deepEqual(linked.map((pr) => pr.number), [1]);
});

test('evaluateDoneHandoffGuard skips light-plan delivery with commits ahead of main', async () => {
  const out = await evaluateDoneHandoffGuard({
    repo: REPO,
    issueNumber: ISSUE,
    token: TOKEN,
    env: { PIPELINE_METHOD: 'light-plan', PIPELINE_PURPOSE: 'delivery', PIPELINE_STAGE: 'In progress' },
    gitInfo: { head: 'cursor/plan-integration', ahead: 5 },
    openLinkedPrsForHead: async () => {
      throw new Error('should not query PRs');
    },
  });
  assert.equal(out.reason, 'exempt');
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
