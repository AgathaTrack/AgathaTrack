'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLaunchRecord } = require('../issue_pipeline_v2_launch');
const { classifyMergeCloseoutEligibility } = require('./pipeline_delivery_closeout_evidence');

const ENGINE = ['pawpet-engine'];
const iso = (ms) => new Date(ms).toISOString();
const comment = (id, login, ms, body) => ({
  id,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(ms),
  body,
});

const MERGED_AT = '2026-12-14T20:22:00Z';
const MERGED_MS = Date.parse(MERGED_AT);
const HOUR = 3600000;
const SHIP_LABELS = ['ship-issue', 'delivery-issue'];
const deliveredComment = (id, ms, pr) =>
  comment(id, 'pawpet-engine', ms, `<!-- v2:delivered pr=${pr} -->`);

test('ship-issue owner adoption comment makes owner-orchestrated closeout eligible', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(
          1,
          'KanopeeKa',
          MERGED_MS - HOUR,
          'Option 1 for closure :\n(1) engine adoption comment + tick to post v2:delivered / move In Main;',
        ),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-eligible',
  );
});

test('closeout adoption: legacy option-1 adoption created at or after merge does not authorize closeout', () => {
  for (const at of [MERGED_MS, MERGED_MS + HOUR]) {
    assert.equal(
      classifyMergeCloseoutEligibility({
        comments: [comment(1, 'KanopeeKa', at, 'Option 1 for closure')],
        engineLogins: ENGINE,
        mergedAt: MERGED_AT,
        pullNumber: 3100,
        issueNumber: 3096,
        labels: SHIP_LABELS,
        ownerAssignee: 'KanopeeKa',
      }),
      'confirmed-premature',
    );
  }
});

test('closeout adoption: stale legacy adoption before a prior v2:delivered does not authorize a later merge', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', MERGED_MS - 5 * HOUR, 'Option 1 for closure'),
        deliveredComment(2, MERGED_MS - 4 * HOUR, 3050),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-premature',
  );
});

test('closeout adoption: legacy adoption after the newest v2:delivered authorizes the next merge', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', MERGED_MS - 5 * HOUR, 'Option 1 for closure'),
        deliveredComment(2, MERGED_MS - 4 * HOUR, 3050),
        comment(3, 'KanopeeKa', MERGED_MS - HOUR, 'Option 1 for closure'),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-eligible',
  );
});

test('closeout adoption: pr= marker bound to a different PR is refused, even when created before this merge', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(
          1,
          'KanopeeKa',
          MERGED_MS - HOUR,
          'Proceed <!-- v2:ship-closeout-adoption pr=3099 -->',
        ),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-premature',
  );
});

test('closeout adoption: pr= marker bound to this PR is eligible with no time bound', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(
          1,
          'KanopeeKa',
          MERGED_MS - 5 * HOUR,
          'Proceed <!-- v2:ship-closeout-adoption pr=3100 -->',
        ),
        deliveredComment(2, MERGED_MS - 4 * HOUR, 3050),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-eligible',
  );
});

test('closeout adoption: malformed pr= marker fails closed', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', MERGED_MS - HOUR, 'x <!-- v2:ship-closeout-adoption pr=abc -->'),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-premature',
  );
});

test('closeout adoption: unset owner assignee fails closed (no hardcoded KanopeeKa fallback)', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', MERGED_MS - HOUR, 'Proceed <!-- v2:ship-closeout-adoption pr=3100 -->'),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
    }),
    'confirmed-premature',
  );
});

test('closeout adoption: unknown pull number fails closed for owner adoption', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', MERGED_MS - HOUR, 'Proceed <!-- v2:ship-closeout-adoption pr=3100 -->'),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-premature',
  );
});

test('ship-issue owner negated option-1 line does not authorize closeout', () => {
  const mergedAt = '2026-12-14T20:22:00Z';
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', mergedAt, 'I do not approve Option 1 for closure'),
      ],
      engineLogins: ENGINE,
      mergedAt,
      issueNumber: 3096,
      labels: ['ship-issue', 'delivery-issue'],
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-premature',
  );
});

test('ship-closeout-adoption hidden marker authorizes closeout', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, 'KanopeeKa', MERGED_MS - HOUR, 'Proceed <!-- v2:ship-closeout-adoption -->'),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      labels: SHIP_LABELS,
      ownerAssignee: 'KanopeeKa',
    }),
    'confirmed-eligible',
  );
});

test('engine delivery launch before a prior v2:delivered does not authorize a later merge', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, ENGINE[0], MERGED_MS - 5 * HOUR, buildLaunchRecord({ runId: 'r0', agent: 'cursor-a', purpose: 'delivery' })),
        deliveredComment(2, MERGED_MS - 4 * HOUR, 3050),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      engineDeliveryPr: true,
    }),
    'confirmed-premature',
  );
});

test('hand-driven PR merge without engine delivery scope is premature even with an earlier delivery launch', () => {
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(1, ENGINE[0], MERGED_MS - HOUR, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      issueNumber: 3096,
      engineDeliveryPr: false,
    }),
    'confirmed-premature',
  );
});

test('closeout launch merge marker authorizes without a fresh delivery launch', () => {
  const mergeSha = 'a'.repeat(40);
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [
        comment(
          1,
          ENGINE[0],
          MERGED_MS - HOUR,
          buildLaunchRecord({
            runId: 'r1',
            agent: 'cursor-a',
            purpose: 'closeout',
            closeout: { mergeSha, hash: 'b'.repeat(64), repair: false },
          }),
        ),
      ],
      engineLogins: ENGINE,
      mergedAt: MERGED_AT,
      pullNumber: 3100,
      mergeSha,
      issueNumber: 3096,
    }),
    'confirmed-eligible',
  );
});
