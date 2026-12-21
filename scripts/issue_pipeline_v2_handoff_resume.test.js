'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const IN_PROGRESS = ['In', ' progress'].join('');
const { decide } = require('./issue_pipeline_v2_decide');
const { deriveDeliveryFacts, buildResume } = require('./issue_pipeline_v2_release');
const { buildLaunchRecord, buildLaunchAcked } = require('./issue_pipeline_v2_launch');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { applyResume } = require('./issue_pipeline_v2_apply_relaunch');
const { commitOf } = require('./issue_pipeline_v2_secrets');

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
const deliveryFacts = (comments) =>
  deriveDeliveryFacts({ issue: { body: '', labels: ['busy'] }, prs: [], comments, engineLogins: engine, config }).delivery;

test('#3162: a launch-acked written after the handoff does not hide it', () => {
  const nonce = 'ab'.repeat(16);
  const base = Date.parse('2026-12-16T01:00:00Z');
  const handoffAt = base + 2 * 60 * 1000;
  const comments = [
    {
      user: { login: 'pawpet-engine' },
      created_at: new Date(base).toISOString(),
      body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'delivery', stage: IN_PROGRESS, nonce }),
    },
    {
      user: { login: 'pawpet-bot' },
      created_at: new Date(handoffAt).toISOString(),
      body: `<!-- v2:verdict agent=cursor-b nonce=${nonce} kind=done value=handoff -->`,
    },
    {
      // The engine's next tick acks the run after it already handed off.
      user: { login: 'pawpet-engine' },
      created_at: new Date(handoffAt + 60 * 1000).toISOString(),
      body: buildLaunchAcked({ runId: 'r' }),
    },
  ];
  assert.equal(deliveryFacts(comments).lastDoneHandoffAt, handoffAt);
});

test('#3162: a resumed run done handoff verifies through the v2:resume commit', () => {
  const launchNonce = 'ab'.repeat(16);
  const resumeNonce = 'cd'.repeat(16);
  const base = Date.parse('2026-12-16T01:00:00Z');
  const resumeAt = base + 60 * 60 * 1000;
  const handoffAt = resumeAt + 10 * 60 * 1000;
  const launchComment = {
    user: { login: 'pawpet-engine' },
    created_at: new Date(base).toISOString(),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'delivery', stage: IN_PROGRESS, nonce: launchNonce }),
  };
  const resumeBody = buildResume({ agent: 'cursor-b', ok: true, runId: 'r2', nonce: resumeNonce });
  assert.match(resumeBody, /ok=1 run=r2 commit=[0-9a-f]{64} -->/);
  assert.ok(!resumeBody.includes(resumeNonce), 'only the hash of the nonce is written');
  const resumeComment = {
    user: { login: 'pawpet-engine' },
    created_at: new Date(resumeAt).toISOString(),
    body: resumeBody,
  };
  const handoff = (nonce) => ({
    user: { login: 'pawpet-bot' },
    created_at: new Date(handoffAt).toISOString(),
    body: `<!-- v2:verdict agent=cursor-b nonce=${nonce} kind=done value=handoff -->`,
  });
  assert.equal(deliveryFacts([launchComment, resumeComment, handoff(resumeNonce)]).lastDoneHandoffAt, handoffAt);

  // A resume with no commitment (written before #3162), or a failed one, binds nothing.
  const legacy = { ...resumeComment, body: buildResume({ agent: 'cursor-b', ok: true, runId: 'r2' }) };
  assert.equal(deliveryFacts([launchComment, legacy, handoff(resumeNonce)]).lastDoneHandoffAt, null);
  const failed = { ...resumeComment, body: buildResume({ agent: 'cursor-b', ok: false, nonce: resumeNonce }) };
  assert.ok(!/commit=/.test(failed.body), 'a failed resume records no commitment');
  assert.equal(deliveryFacts([launchComment, failed, handoff(resumeNonce)]).lastDoneHandoffAt, null);
});

async function runApplyResume({ launchFn, dryRun = false }) {
  const comments = [];
  const calls = [];
  const applied = [];
  await applyResume(
    { type: 'resume', agent: 'cursor-b', method: 'PR' },
    () => ({
      ctx: { dryRun, launchFn },
      calls,
      applied,
      comment: async (body) => comments.push(body),
      assign: async () => {},
      unassignPoolAgentsOnIssue: async () => {},
    }),
  );
  return { comments, applied };
}

test('#3162: applyResume hands the run a nonce and records only its hash as commit=', async () => {
  const seen = [];
  const ok = await runApplyResume({
    launchFn: async (args) => {
      seen.push(args);
      return { runId: 'r2', cursorAgentId: 'bc-2' };
    },
  });
  assert.equal(seen[0].purpose, 'resume');
  assert.match(seen[0].nonce, /^[0-9a-f]{32,}$/);
  assert.match(ok.comments[0], new RegExp(`ok=1 run=r2 cursor_agent=bc-2 commit=${commitOf(seen[0].nonce)} -->`));
  assert.ok(!ok.comments[0].includes(seen[0].nonce), 'the nonce itself is never written');

  // A launcher that returns its own nonce is the one the run holds, so that one is committed.
  const own = await runApplyResume({ launchFn: async () => ({ runId: 'r3', nonce: 'ee'.repeat(16) }) });
  assert.match(own.comments[0], new RegExp(`commit=${commitOf('ee'.repeat(16))}\\b`));

  const failed = await runApplyResume({ launchFn: async () => { throw new Error('boom'); } });
  assert.match(failed.comments[0], /ok=0/);
  assert.ok(!/commit=/.test(failed.comments[0]), 'a failed resume records no commitment');

  const dry = await runApplyResume({ launchFn: async () => assert.fail('dry run must not launch'), dryRun: true });
  assert.ok(!/commit=/.test(dry.comments[0]), 'a dry run started no run, so it commits to nothing');
});
