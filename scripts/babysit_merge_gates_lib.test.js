/**
 * GH-04b unit tests for the claim, remote-gate, compare, CI-state and recheck decisions.
 * The entry-point behaviour is covered by babysit_merge_preflight_coordination.test.js.
 */
const assert = require('node:assert/strict');
const {
  MERGE_LEASE_LABEL,
  evaluateBehindBase,
  evaluateClaimWinner,
  evaluateRemoteGates,
} = require('./lib/babysit_merge_preflight_lib.js');
const {
  behindCountFromCompare,
  evaluateMergeRecheck,
  summarizeCiRollup,
} = require('./lib/babysit_merge_recheck_lib.js');

// GH-04b: unconfirmed acquisition never authorizes merge-side effects (exit 3, not a win).
{
  const holders = [{ number: 900, labels: [{ name: MERGE_LEASE_LABEL }] }];
  const empty = evaluateClaimWinner(900, []);
  assert.equal(empty.won, false, 'an empty holder list is not a win');
  assert.equal(empty.exitCode, 3);
  assert.equal(empty.reason, 'claim_unconfirmed');
  assert.equal(
    evaluateClaimWinner(900, holders, { ownLabelPresent: false }).reason,
    'claim_unconfirmed',
    'no direct label read is not a win',
  );
  assert.equal(
    evaluateClaimWinner(900, [{ number: 700, labels: [{ name: MERGE_LEASE_LABEL }] }], {
      ownLabelPresent: true,
    }).reason,
    'claim_unconfirmed',
    'an incomplete list is unconfirmed, not contention',
  );
  const sole = evaluateClaimWinner(900, holders, { ownLabelPresent: true });
  assert.equal(sole.won, true);
  assert.equal(sole.reason, 'sole_lease_holder');
  const lost = evaluateClaimWinner(
    900,
    [...holders, { number: 700, labels: [{ name: MERGE_LEASE_LABEL }] }],
    { ownLabelPresent: true },
  );
  assert.equal(lost.won, false);
  assert.equal(lost.exitCode, 2, 'contention is a wait, not an error');
  assert.equal(lost.reason, 'concurrent_claim_lost');
}

// GH-04b: behind-count comes from the compare response; a malformed response is an error, never "not behind".
assert.equal(behindCountFromCompare({ behind_by: 3, ahead_by: 1 }), 3);
assert.equal(behindCountFromCompare({ behind_by: 0 }), 0);
assert.equal(behindCountFromCompare('2'), 2, 'raw --jq output is accepted');
for (const bad of [null, {}, { behind_by: 'x' }, { behind_by: -1 }, 'null', '']) {
  assert.throws(() => behindCountFromCompare(bad), undefined, `malformed compare must throw: ${JSON.stringify(bad)}`);
}

// GH-04b: remote gates decide before any behind-base question. A held lease needs no base comparison.
{
  assert.equal(
    evaluateRemoteGates({ prNumber: 20, leaseHolder: { number: 15 }, headRefName: 'feature' }).reason,
    'merge_lease_held',
  );
  assert.equal(
    evaluateRemoteGates({ prNumber: 20, leaseHolder: { number: 15 }, leaseStale: true }).lease_stale,
    true,
    'stale is a diagnostic on the wait',
  );
  assert.equal(evaluateRemoteGates({ prNumber: 20, hasDoNotMerge: true }).reason, 'do_not_merge');
  assert.equal(evaluateRemoteGates({ prNumber: 20 }), null, 'no remote block: the base decision follows');
  assert.equal(
    evaluateBehindBase({ behindBase: true, headRefName: 'feature', mergeable: 'MERGEABLE' }).reason,
    'behind_base',
  );
  assert.equal(evaluateBehindBase({ behindBase: false }), null);
  assert.equal(
    evaluateBehindBase({ behindBase: true, headRefName: 'cursor/x-integration-1', mergeable: 'MERGEABLE' }),
    null,
    'a clean integration release merges while behind',
  );
}

// GH-04b: required CI is red on any failure, pending while anything is incomplete or unregistered, green only when all pass.
assert.equal(
  summarizeCiRollup([
    { name: 'a', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'b', status: 'COMPLETED', conclusion: 'FAILURE' },
  ]).state,
  'red',
);
assert.deepEqual(summarizeCiRollup([{ name: 'b', status: 'COMPLETED', conclusion: 'TIMED_OUT' }]).failing, ['b']);
assert.equal(summarizeCiRollup([{ name: 'a', status: 'IN_PROGRESS', conclusion: '' }]).state, 'pending');
assert.equal(summarizeCiRollup([]).state, 'pending', 'checks not registered yet after a push are not green');
assert.equal(summarizeCiRollup(null).state, 'pending');
assert.equal(
  summarizeCiRollup([
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'a', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 's', status: 'COMPLETED', conclusion: 'SKIPPED' },
  ]).state,
  'green',
);
assert.equal(
  summarizeCiRollup([
    { name: 'delivery', status: 'COMPLETED', conclusion: 'CANCELLED' },
    { name: 'delivery', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ]).state,
  'green',
  'superseded cancelled delivery does not keep --ci-state red',
);
assert.equal(
  summarizeCiRollup([{ name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'CANCELLED' }]).state,
  'red',
  'lone cancelled gate fails summarizeCiRollup',
);
assert.equal(
  summarizeCiRollup([{ name: 'Docs gate', status: 'COMPLETED', conclusion: 'SUCCESS' }]).state,
  'pending',
  'subset green without umbrella ci-gate is not merge-green',
);
assert.deepEqual(
  summarizeCiRollup([{ name: 'Docs gate', status: 'COMPLETED', conclusion: 'SUCCESS' }]).missingRequired,
  ['ci-gate / CI passed'],
);
assert.equal(
  summarizeCiRollup([
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'Docs gate', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ]).state,
  'green',
  'umbrella plus other green checks is merge-green',
);
assert.equal(
  summarizeCiRollup([
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SKIPPED' },
    { name: 'Docs gate', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ]).state,
  'red',
  'skipped umbrella does not satisfy merge gate',
);
assert.equal(
  summarizeCiRollup([
    { name: 'ci-gate / CI passed', status: 'IN_PROGRESS', conclusion: '' },
    { name: 'Docs gate', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ]).state,
  'pending',
  'in-progress umbrella stays pending, not red',
);

// GH-04b: merge-time recheck. Every check must pass; a closed PR is obsolete, a moved head is superseded.
{
  const base = { prNumber: 20, expectedSha: 'abc', holders: [{ number: 20, labels: [{ name: MERGE_LEASE_LABEL }] }] };
  const open = {
    state: 'OPEN',
    isDraft: false,
    headRefOid: 'abc',
    mergeable: 'MERGEABLE',
    labels: [{ name: MERGE_LEASE_LABEL }],
  };
  assert.equal(evaluateMergeRecheck({ ...base, pr: open }).allowed, true);
  assert.equal(evaluateMergeRecheck({ ...base, pr: { ...open, state: 'CLOSED' } }).reason, 'obsolete_pr');
  assert.equal(evaluateMergeRecheck({ ...base, pr: { ...open, headRefOid: 'def' } }).reason, 'superseded_revision');
  assert.equal(
    evaluateMergeRecheck({ ...base, pr: { ...open, labels: [] } }).reason,
    'merge_lease_held',
    'without its own label a PR does not own the lease',
  );
  assert.equal(evaluateMergeRecheck({ ...base, pr: { ...open, mergeable: 'UNKNOWN' } }).reason, 'not_mergeable');
  assert.equal(evaluateMergeRecheck({ ...base, pr: open, hasDoNotMerge: true }).reason, 'do_not_merge');
  assert.equal(evaluateMergeRecheck({ ...base, pr: { ...open, isDraft: true } }).reason, 'draft');
  assert.equal(
    evaluateMergeRecheck({ ...base, pr: open, expectedSha: '' }).reason,
    'superseded_revision',
    'no validated SHA never authorizes a merge',
  );
}

console.log('babysit_merge_gates_lib.test.js: ok');
