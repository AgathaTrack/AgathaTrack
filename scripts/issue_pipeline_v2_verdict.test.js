'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findVerifiedVerdicts, findVerifiedDoneVerdicts, findConfirmedClaims } = require('./issue_pipeline_v2_verdict');
const { commitOf } = require('./issue_pipeline_v2_secrets');
const { buildLaunchRecord } = require('./issue_pipeline_v2_launch');
const { buildReviewRequest, deriveReviewFacts } = require('./issue_pipeline_v2_review');
const { loadConfig } = require('./issue_pipeline_v2_config');

const config = loadConfig();
const NONCE = 'ab'.repeat(16);
const HASH = 'h'.repeat(16);
const T0 = Date.parse('2026-11-18T10:00:00Z');
const iso = (min) => new Date(T0 + min * 60000).toISOString();
const ENGINE = ['pawpet-engine'];
const IN_PROGRESS = `${'In'} progress`; // pragma: allowlist secret

function launch(stage = 'In analysis') {
  return {
    id: 1,
    user: { login: 'pawpet-engine' },
    created_at: iso(0),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'doorbell', stage, nonce: NONCE }),
  };
}

function verdict({ id = 2, author = 'pawpet-bot', at = 10, kind = 'review', value = 'up', stage = 'In analysis' }) {
  return {
    id,
    user: { login: author },
    created_at: iso(at),
    body: `<!-- v2:verdict agent=cursor-b nonce=${NONCE} kind=${kind} hash=${HASH} value=${value} -->`,
  };
}

const find = (comments, extra = {}) =>
  findVerifiedVerdicts({
    comments: [launch(extra.stage), ...comments],
    config,
    engineLogins: ENGINE,
    issueNumber: 5,
    bodyHash: HASH,
    limits: config.limits,
    ...extra.opts,
  });

test('verdict posted before the timeout counts however late a tick reads it', () => {
  assert.equal(find([verdict({ at: 25 })]).length, 1);
});

test('verdict posted after the launch timeout is ignored', () => {
  assert.equal(find([verdict({ at: 45 })]).length, 0);
});

test('verdict whose author is not the id actsAs is ignored', () => {
  assert.equal(find([verdict({ author: 'someone-else' })]).length, 0);
});

test('kind must fit the launch stage', () => {
  assert.equal(find([verdict({ kind: 'spec' })]).length, 0);
  assert.equal(find([verdict({ kind: 'spec', stage: 'To do' })], { stage: 'To do' }).length, 1);
});

test('no kind counts under a launch stage outside To do / In analysis', () => {
  assert.equal(find([verdict({ stage: 'In Main' })], { stage: 'In Main' }).length, 0);
});

test('a nonce is revealed once: a second verdict with the same nonce never counts, whatever it says', () => {
  const out = find([verdict({ id: 2, at: 10, value: 'down' }), verdict({ id: 3, at: 11, value: 'up' })]);
  assert.equal(out.length, 1);
  assert.equal(out[0].value, 'down', 'the first reveal wins');
});

const claim = ({ id = 7, author = 'pawpet-bot', at = 8, commit = commitOf(NONCE), hash = HASH } = {}) => ({
  id,
  user: { login: author },
  created_at: iso(at),
  body: `<!-- v2:claim agent=cursor-b kind=edit hash=${hash} commit=${commit} -->`,
});
const claims = (comments) =>
  findConfirmedClaims({ comments: [launch(), ...comments], config, engineLogins: ENGINE, limits: config.limits });

test('the launch record publishes the commit, never the nonce (PIPE-V2-D-REV3-011)', () => {
  assert.match(launch().body, new RegExp(`commit=${commitOf(NONCE)}`));
  assert.equal(launch().body.includes(NONCE), false);
});

test('a claim is not confirmed until its run reveals the nonce', () => {
  assert.equal(claims([claim()]).length, 0, 'no verdict yet: the claim is only a promise');
  assert.equal(claims([claim(), verdict({ at: 10 })]).length, 1, 'the reveal confirms it');
});

test('a claim naming a commit nobody revealed, or from another login, is never confirmed', () => {
  assert.equal(claims([claim({ commit: 'f'.repeat(64) }), verdict({ at: 10 })]).length, 0);
  assert.equal(claims([claim({ author: 'pawpet-claude' }), verdict({ at: 10 })]).length, 0);
});

test('a launch recorded before REV3-011 with a plain nonce still verifies', () => {
  const legacy = {
    id: 1,
    user: { login: 'pawpet-engine' },
    created_at: iso(0),
    body: `<!-- v2:launch run=r agent=cursor-b purpose=doorbell stage=In analysis nonce=${NONCE} -->`,
  };
  const out = findVerifiedVerdicts({ comments: [legacy, verdict({ at: 10 })], config, engineLogins: ENGINE, bodyHash: HASH, limits: config.limits });
  assert.equal(out.length, 1);
});

function reviewFacts(edits, claimAt) {
  const request = {
    id: 9,
    user: { login: 'pawpet-engine' },
    created_at: iso(-5),
    updated_at: iso(-5),
    body: buildReviewRequest({ hash: HASH, assigned: 'cursor-b', config }),
  };
  return deriveReviewFacts({
    comments: [request, launch(), claim({ at: claimAt }), verdict({ at: claimAt + 1 })],
    reactionsByComment: {},
    edits,
    bodyAuthor: 'human',
    config,
    engineLogins: ENGINE,
    editors: {},
    issueNumber: 5,
    bodyHash: HASH,
    limits: config.limits,
    now: T0 + 60 * 60000,
  });
}

test('edit claim counts only when it follows the newest edit by the id login', () => {
  assert.equal(reviewFacts([{ editor: 'pawpet-bot', editedAt: iso(5) }], 10).editorAgentId, 'cursor-b');
});

test('edit claim older than a later same-login revert does not count (A/B revert)', () => {
  const edits = [
    { editor: 'pawpet-bot', editedAt: iso(5) },
    { editor: 'pawpet-bot', editedAt: iso(12) },
  ];
  assert.equal(reviewFacts(edits, 10).editorAgentId, null);
});

test('edit claim does not count when the newest editor is a human', () => {
  assert.equal(reviewFacts([{ editor: 'KanopeeKa', editedAt: iso(5) }], 10).editorAgentId, null);
});

test('a verdict needs no key: the nonce of a launched run is its identity (PIPE-V2-D-REV3-010)', () => {
  const out = find([verdict({ at: 10 })]);
  assert.equal(out.length, 1);
  assert.equal(out[0].agentId, 'cursor-b');
});

test('a legacy verdict with a sig= attribute is accepted, and the signature is ignored', () => {
  const legacy = {
    id: 3,
    user: { login: 'pawpet-bot' },
    created_at: iso(12),
    body: `<!-- v2:verdict agent=cursor-b nonce=${NONCE} kind=review hash=${HASH} value=up sig=${'0'.repeat(64)} -->`,
  };
  assert.equal(find([legacy]).length, 1, 'a wrong sig is not checked, so it does not reject the vote');
});

function doneLaunch(stage = 'In Main') {
  return {
    id: 1,
    user: { login: 'pawpet-engine' },
    created_at: iso(0),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'doorbell', stage, nonce: NONCE }),
  };
}

function done({ author = 'pawpet-bot', at = 100, value = 'complete' } = {}) {
  return {
    id: 3,
    user: { login: author },
    created_at: iso(at),
    body: `<!-- v2:verdict agent=cursor-b nonce=${NONCE} kind=done value=${value} -->`,
  };
}

const findDone = (comments, stage) =>
  findVerifiedDoneVerdicts({ comments: [doneLaunch(stage), ...comments], config, engineLogins: ENGINE, limits: config.limits });

test('a done verdict is verified after the launch window and reports its post time', () => {
  const [verified] = findDone([done({ at: 100 })]);
  assert.equal(verified.kind, 'done');
  assert.equal(verified.value, 'complete');
  assert.equal(verified.agentId, 'cursor-b');
  assert.equal(verified.at, Date.parse(iso(100)));
});

test('a done verdict is never a spec or review vote', () => {
  const votes = findVerifiedVerdicts({ comments: [doneLaunch(), done()], config, engineLogins: ENGINE, issueNumber: 5, bodyHash: HASH, limits: config.limits });
  assert.equal(votes.length, 0);
});

test('a done verdict on the wrong stage, from the wrong author, or before its launch is ignored', () => {
  assert.equal(findDone([done()], 'In analysis').length, 0);
  assert.equal(findDone([done({ author: 'someone-else' })]).length, 0);
  assert.equal(findVerifiedDoneVerdicts({ comments: [done({ at: 100 })], config, engineLogins: ENGINE, limits: config.limits }).length, 0);
});

test('a done verdict is counted once per nonce', () => {
  assert.equal(findDone([done({ at: 100 }), done({ at: 120, value: 'handoff' })]).length, 1);
});

test('a done handoff verdict counts for a delivery launch (PIPE-V2-D-HANDOFF-001)', () => {
  const delivery = {
    id: 1,
    user: { login: 'pawpet-engine' },
    created_at: iso(0),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'delivery', stage: IN_PROGRESS, nonce: NONCE }), // pragma: allowlist secret
  };
  const [verified] = findVerifiedDoneVerdicts({
    comments: [delivery, done({ at: 10, value: 'handoff' })],
    config,
    engineLogins: ENGINE,
    limits: config.limits,
  });
  assert.equal(verified?.value, 'handoff');
  assert.equal(verified?.kind, 'done');
});

test('a done verdict does not bind to a closeout or wrong-stage launch', () => {
  const closeout = {
    id: 1,
    user: { login: 'pawpet-engine' },
    created_at: iso(0),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'closeout', stage: IN_PROGRESS, nonce: NONCE }),
  };
  assert.equal(
    findVerifiedDoneVerdicts({ comments: [closeout, done()], config, engineLogins: ENGINE, limits: config.limits }).length,
    0,
  );
  const deliveryWrongStage = {
    id: 1,
    user: { login: 'pawpet-engine' },
    created_at: iso(0),
    body: buildLaunchRecord({ runId: 'r', agent: 'cursor-b', purpose: 'delivery', stage: 'To do', nonce: NONCE }),
  };
  assert.equal(
    findVerifiedDoneVerdicts({ comments: [deliveryWrongStage, done()], config, engineLogins: ENGINE, limits: config.limits })
      .length,
    0,
  );
});

test('a done verdict exposes the PR it names (pr=) and null when the marker has none', () => {
  const withPr = { ...done({ at: 100 }), body: `<!-- v2:verdict agent=cursor-b nonce=${NONCE} kind=done value=complete pr=3150 -->` };
  const [named] = findDone([withPr]);
  assert.equal(named.pr, 3150);
  const [legacy] = findDone([done({ at: 100 })]);
  assert.equal(legacy.pr, null);
});

test('a handoff verdict never exposes a pr= attribute (only complete names the PR it closes)', () => {
  const handoffWithPr = { ...done({ at: 100, value: 'handoff' }), body: `<!-- v2:verdict agent=cursor-b nonce=${NONCE} kind=done value=handoff pr=3150 -->` };
  const [verified] = findDone([handoffWithPr]);
  assert.equal(verified.value, 'handoff');
  assert.equal(verified.pr, null);
});

