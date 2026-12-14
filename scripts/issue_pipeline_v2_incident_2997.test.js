'use strict';

/**
 * Regression tests for issue #2997 (doorbell launch–verdict race).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { findVerifiedVerdicts } = require('./issue_pipeline_v2_verdict');
const { planRounds } = require('./issue_pipeline_v2_round_plan');
const { decideInAnalysis } = require('./issue_pipeline_v2_decide');
const { commitOf } = require('./issue_pipeline_v2_secrets');
const { loadConfig } = require('./issue_pipeline_v2_config');
const {
  buildLaunchPendingV2,
  buildLaunchConfirmedV2,
  buildLaunchFailedV2,
} = require('./issue_pipeline_v2_doorbell_launch');
const { buildReviewRequest } = require('./issue_pipeline_v2_review');

const config = loadConfig();
const ENGINE = config.engine.logins;
const NONCE = 'ab'.repeat(16);
const COMMIT = commitOf(NONCE);
const HASH = 'cafecafe'.repeat(4).slice(0, 32);

const iso = (ms) => new Date(ms).toISOString();
const T_PENDING = Date.parse('2026-12-14T18:37:36.000Z');
const T_VERDICT = Date.parse('2026-12-14T18:37:36.500Z');
const T_CONFIRM = Date.parse('2026-12-14T18:37:56.000Z');

const comment = (id, login, ms, body, updatedMs = ms) => ({
  id,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(updatedMs),
  body,
});

test('#2997 R2/R3: early verdict counts after v2 confirmation (before fix: dropped at confirm time)', () => {
  const comments = [
    comment(
      1,
      ENGINE[0],
      T_PENDING,
      buildLaunchPendingV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }),
    ),
    comment(
      2,
      'pawpet-bot',
      T_VERDICT,
      `<!-- v2:verdict agent=cursor-a nonce=${NONCE} kind=review hash=${HASH} value=up -->`,
    ),
    comment(
      3,
      ENGINE[0],
      T_CONFIRM,
      buildLaunchConfirmedV2({ runId: 'run-r3', agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }),
    ),
    comment(4, ENGINE[0], T_PENDING - 60000, buildReviewRequest({ hash: HASH, assigned: 'cursor-a', config })),
  ];
  const verified = findVerifiedVerdicts({
    comments,
    config,
    engineLogins: ENGINE,
    bodyHash: HASH,
    limits: config.limits,
    kinds: ['review'],
  });
  assert.equal(verified.length, 1, 'verdict must count once launch is confirmed');
  assert.equal(verified[0].value, 'up');
});

test('#2997 R1: failed run body edit is unattributed agent brand, not human', () => {
  const bodyEditAt = Date.parse('2026-12-14T18:33:46.000Z');
  const comments = [
    comment(
      1,
      ENGINE[0],
      T_PENDING - 120000,
      buildLaunchPendingV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }),
    ),
    comment(
      2,
      ENGINE[0],
      T_CONFIRM - 60000,
      buildLaunchFailedV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE, reason: 'model-rejected' }),
    ),
    comment(3, ENGINE[0], T_PENDING - 180000, buildReviewRequest({ hash: 'h0', assigned: 'cursor-a', config })),
  ];
  const edits = [{ editor: 'pawpet-bot', editedAt: iso(bodyEditAt) }];
  const out = planRounds({
    comments,
    config,
    engineLogins: ENGINE,
    editors: {},
    edits,
    bodyAuthor: 'KanopeeKa',
    bodyHash: HASH,
    issueNumber: 2997,
    limits: config.limits,
    now: Date.parse('2026-12-14T20:00:00Z'),
  });
  assert.equal(out.bodyProvenance.unattributed, true);
  assert.equal(out.bodyProvenance.brand, 'cursor');
  assert.equal(out.bodyProvenance.human, false);
});

test('verdict while pending only is not counted', () => {
  const comments = [
    comment(1, ENGINE[0], T_PENDING, buildLaunchPendingV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE })),
    comment(
      2,
      'pawpet-bot',
      T_VERDICT,
      `<!-- v2:verdict agent=cursor-a nonce=${NONCE} kind=review hash=${HASH} value=up -->`,
    ),
    comment(4, ENGINE[0], T_PENDING - 60000, buildReviewRequest({ hash: HASH, assigned: 'cursor-a', config })),
  ];
  const verified = findVerifiedVerdicts({
    comments,
    config,
    engineLogins: ENGINE,
    bodyHash: HASH,
    limits: config.limits,
    kinds: ['review'],
  });
  assert.equal(verified.length, 0);
});