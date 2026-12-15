'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assessSecondaryControls, waiverCoversHead } = require('./secondary_review_controls');

test('waiverCoversHead respects expiry', () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  assert.equal(waiverCoversHead({ approved: true, head_sha: 'a'.repeat(40), expires_at: past }, 'a'.repeat(40)), false);
  const future = new Date(Date.now() + 3_600_000).toISOString();
  assert.equal(
    waiverCoversHead(
      { approved: true, head_sha: 'a'.repeat(40), expires_at: future, waiver_run_id: '12345' },
      'a'.repeat(40),
    ),
    true,
  );
  assert.equal(
    waiverCoversHead({ approved: true, head_sha: 'a'.repeat(40), expires_at: future }, 'a'.repeat(40)),
    false,
  );
  assert.equal(waiverCoversHead({ approved: true, expires_at: future }, 'a'.repeat(40)), false);
});

test('assessSecondaryControls passes without markers under mode off', () => {
  const res = assessSecondaryControls({ pull: { head: { sha: 'b'.repeat(40) } }, issueComments: [] });
  assert.equal(res.blocked, false);
});