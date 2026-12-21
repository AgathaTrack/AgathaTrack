'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const IN_PROGRESS = ['In', ' progress'].join('');
const { decide } = require('./issue_pipeline_v2_decide');
const { deriveDeliveryFacts, buildResume } = require('./issue_pipeline_v2_release');
const { buildLaunchRecord } = require('./issue_pipeline_v2_launch');
const { loadConfig } = require('./issue_pipeline_v2_config');

const config = loadConfig();
const engine = ['pawpet-engine'];

test('PIPE-V2-D-HANDOFF-001: post-handoff resume, babysit unchanged, second quiet stalls', () => {
  const nonce = 'ef'.repeat(16);
  const base = Date.parse('2026-12-16T01:00:00Z');
  const handoffAt = base + 14 * 60 * 1000;
  const engineLaunched = { engineLaunched: true, openLinkedPrs: 0, lastDoneHandoffAt: handoffAt };
  const progressFacts = (delivery, extra = {}) => ({
    mode: 'on',
    onBoard: true,
    stage: IN_PROGRESS,
    deliveryMethod: 'PR',
    launch: {},
    ...extra,
    delivery: { ...engineLaunched, ...delivery },
  });

  const afterHandoffWindow = decide(
    progressFacts(
      { busy: true, resumed: false, lastActivityAt: handoffAt },
      { now: handoffAt + 31 * 60 * 1000 },
    ),
    config,
  );
  assert.equal(afterHandoffWindow.type, 'resume', 'resumes after handoffResumeMin without 24h idle');
  assert.equal(
    decide(progressFacts({ busy: true, resumed: false, lastActivityAt: handoffAt }, { now: handoffAt + 20 * 60 * 1000 }), config)
      .reason,
    'progress.working',
    'waits inside handoffResumeMin',
  );

  const babysitFacts = progressFacts(
    { busy: true, resumed: false, openLinkedPrs: 1, lastActivityAt: handoffAt },
    { now: handoffAt + 5 * 60 * 60 * 1000, babysitOpenPrs: 1 },
  );
  assert.notEqual(decide(babysitFacts, config).type, 'resume', 'open PR blocks handoff resume');
  const babysitStale = decide(
    progressFacts(
      { busy: true, resumed: false, openLinkedPrs: 1, lastActivityAt: handoffAt - 5 * 60 * 60 * 1000 },
      { now: handoffAt + 5 * 60 * 60 * 1000, babysitOpenPrs: 1 },
    ),
    config,
  );
  assert.equal(babysitStale.row, 'progress.babysit-fallback', 'open PR still uses babysit fallback when idle');

  const stalled = decide(
    progressFacts(
      { busy: false, resumed: true, lastActivityAt: handoffAt },
      { now: handoffAt + 25 * 60 * 60 * 1000 },
    ),
    config,
  );
  assert.equal(stalled.reason, 'stalled', 'one resume then stalled is unchanged');

  const launchComment = {
    user: { login: 'pawpet-engine' },
    created_at: new Date(base).toISOString(),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'delivery', stage: IN_PROGRESS, nonce }),
  };
  const handoffComment = {
    user: { login: 'pawpet-bot' },
    created_at: new Date(handoffAt).toISOString(),
    body: `<!-- v2:verdict agent=cursor-b nonce=${nonce} kind=done value=handoff -->`,
  };
  const facts = deriveDeliveryFacts({
    issue: { body: '', labels: ['busy'] },
    prs: [],
    comments: [launchComment, handoffComment],
    engineLogins: engine,
    config,
  }).delivery;
  assert.equal(facts.lastDoneHandoffAt, handoffAt);

  const preCycleHandoff = deriveDeliveryFacts({
    issue: { body: '', labels: ['busy'] },
    prs: [],
    comments: [
      launchComment,
      {
        user: { login: 'pawpet-engine' },
        created_at: new Date(base + 20 * 60 * 1000).toISOString(),
        body: buildResume({ agent: 'cursor-b', ok: true }),
      },
      handoffComment,
    ],
    engineLogins: engine,
    config,
  }).delivery;
  assert.equal(preCycleHandoff.lastDoneHandoffAt, null, 'handoff before a resume does not count for the new cycle');

  const failedResumeHandoff = deriveDeliveryFacts({
    issue: { body: '', labels: ['busy'] },
    prs: [],
    comments: [
      launchComment,
      handoffComment,
      {
        user: { login: 'pawpet-engine' },
        created_at: new Date(handoffAt + 31 * 60 * 1000).toISOString(),
        body: buildResume({ agent: 'cursor-b', ok: false }),
      },
    ],
    engineLogins: engine,
    config,
  }).delivery;
  assert.equal(
    failedResumeHandoff.lastDoneHandoffAt,
    handoffAt,
    'failed resume (ok=0) does not start a new delivery cycle',
  );
});