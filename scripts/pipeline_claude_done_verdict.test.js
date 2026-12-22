'use strict';

// PIPE-V2-D-DONE-001: a shared-login Claude run closes with a signed `done` verdict. These tests pin the
// verify step's answer for each stage, and the prompts that ask for the verdict.

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDoneComment } = require('./pipeline_verdict');
const { reactionHintApplies } = require('./pipeline_claude_run_lib');
const { verify } = require('./pipeline_claude_verify');
const { METHOD_PROMPTS, RESUME_DELIVERY_NOTE, STAGE_PROMPTS } = require('./issue_pipeline_v2_launch');
const { loadConfig } = require('./issue_pipeline_v2_config');

const NONCE = 'c0ffee'.repeat(10);
const OTHER_NONCE = 'deadbe'.repeat(10);
const SINCE_ISO = '2026-11-24T12:00:00Z';
const SINCE = Date.parse(SINCE_ISO);
const LATER = '2026-11-24T12:10:00Z';
const EARLIER = '2026-11-24T11:00:00Z';

const comment = (id, login, body, created_at = LATER) => ({ id, user: { login }, body, created_at });

function verifyRun({ stage, comments, agentId = 'claude-a' }) {
  return verify({
    owner: 'AgathaTrack',
    repo: 'AgathaTrack',
    issueNumber: 2727,
    stage,
    agentId,
    nonce: NONCE,
    sinceMs: SINCE,
    token: 'test-token',
    deps: {
      config: loadConfig(),
      listIssueComments: async () => comments,
      listCommentReactions: async () => [],
    },
  });
}

test('a done verdict naming the run passes verify on the shared login, for every delivery stage', async () => {
  const body = buildDoneComment({ agentId: 'claude-a', nonce: NONCE, value: 'complete' });
  for (const stage of ['babysit', 'In progress', 'In Main']) {
    const out = await verifyRun({ stage, comments: [comment(1, 'pawpet-claude', body)] });
    assert.equal(out.ok, true, `stage ${stage}`);
  }
});

test('a handoff verdict also passes verify: the run ends by leaving busy for a babysit fallback', async () => {
  const body = buildDoneComment({ agentId: 'claude-a', nonce: NONCE, value: 'handoff' });
  const out = await verifyRun({ stage: 'babysit', comments: [comment(1, 'pawpet-claude', body)] });
  assert.equal(out.ok, true);
});

test('the done verdict has no hash and names the run the way the verify regex reads it', () => {
  const body = buildDoneComment({ agentId: 'claude-a', nonce: NONCE, value: 'complete' });
  assert.match(body, /^<!-- v2:verdict agent=claude-a nonce=c0ffee/);
  assert.match(body, /kind=done value=complete -->/);
  assert.doesNotMatch(body, /hash=/);
});

test('a delivery marker alone does not pass verify on the shared login', async () => {
  const out = await verifyRun({
    stage: 'In progress',
    comments: [comment(1, 'pawpet-claude', '<!-- v2:delivered pr=123 -->\nDelivery recorded for PR #123.')],
  });
  assert.equal(out.ok, false);
});

test('a plain summary comment does not pass verify on the shared login', async () => {
  const out = await verifyRun({
    stage: 'In Main',
    comments: [comment(1, 'pawpet-claude', 'Intent review summary: nothing to file.')],
  });
  assert.equal(out.ok, false);
});

test('a sibling identity on the same login cannot stand in for the run', async () => {
  const sibling = buildDoneComment({ agentId: 'claude-b', nonce: OTHER_NONCE, value: 'complete' });
  const out = await verifyRun({ stage: 'babysit', comments: [comment(1, 'pawpet-claude', sibling)] });
  assert.equal(out.ok, false);
});

test('a verdict posted before the run started does not count', async () => {
  const body = buildDoneComment({ agentId: 'claude-a', nonce: NONCE, value: 'complete' });
  const out = await verifyRun({ stage: 'babysit', comments: [comment(1, 'pawpet-claude', body, EARLIER)] });
  assert.equal(out.ok, false);
});

test('the reaction hint is for a single-identity login on a doorbell stage only', () => {
  assert.equal(reactionHintApplies({ stage: 'To do', usesStagePrompts: true, shared: false }), true);
  assert.equal(reactionHintApplies({ stage: 'To do', usesStagePrompts: true, shared: true }), false);
  assert.equal(reactionHintApplies({ stage: 'In Main', usesStagePrompts: true, shared: true }), false);
  assert.equal(reactionHintApplies({ stage: 'In progress', usesStagePrompts: false, shared: false }), false);
});

test('the delivery, light-plan, In Main and resume prompts all ask for the completion verdict', () => {
  assert.match(METHOD_PROMPTS.PR, /pipeline_verdict\.js done complete/);
  assert.match(METHOD_PROMPTS.PR, /pipeline_verdict\.js done handoff/);
  assert.match(METHOD_PROMPTS['light-plan'], /pipeline_verdict\.js done complete/);
  assert.match(STAGE_PROMPTS['In Main'], /pipeline_verdict\.js done complete/);
  assert.match(RESUME_DELIVERY_NOTE, /pipeline_verdict\.js done complete/);
  assert.match(RESUME_DELIVERY_NOTE, /pipeline_verdict\.js done handoff/);
});

test('delivery prompts order push, PR open, and handoff guard', () => {
  const pr = METHOD_PROMPTS.PR;
  assert.match(pr, /After you push implementation commits/);
  assert.match(pr, /check_duplicate_open_pr\.js.*delivery-worker/);
  assert.match(pr, /open a `Refs` PR/);
  const pushIdx = pr.indexOf('After you push');
  const openIdx = pr.indexOf('open a `Refs` PR');
  const babysitIdx = pr.indexOf('After you open the PR, do not finish yet');
  const handoffIdx = pr.indexOf('done handoff');
  assert.ok(pushIdx < openIdx && openIdx < babysitIdx && babysitIdx < handoffIdx);
  assert.match(pr, /After squash merge the engine verifies and ticks the DoD/);
  assert.match(pr, /done handoff` if you left `busy` set for a babysit fallback/);
  assert.match(RESUME_DELIVERY_NOTE, /check_duplicate_open_pr\.js/);
  assert.match(RESUME_DELIVERY_NOTE, /refuses when the branch is ahead of `main`/);
});

test('delivery prompts say a run records one verdict and `done handoff` ends it (#3136)', () => {
  const pr = METHOD_PROMPTS.PR;
  assert.match(pr, /A run records one verdict and the CLI refuses a second/);
  assert.match(pr, /`done handoff` ends the run, so after it do no more merges, babysitting or verdicts/);
  assert.match(pr, /wait for it and record only `done complete --pr <n>`/);
  assert.ok(pr.indexOf('done handoff` ends the run') > pr.indexOf('done handoff` if you left `busy`'));
  assert.match(RESUME_DELIVERY_NOTE, /Record one verdict only \(the CLI refuses a second\)/);
  assert.match(RESUME_DELIVERY_NOTE, /after `done handoff` do no more merges, babysitting or verdicts/);
});
