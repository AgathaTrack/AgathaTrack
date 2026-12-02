#!/usr/bin/env node
/**
 * Tests for e2e_debug_status.mjs
 */
import assert from 'node:assert/strict';
import {
  buildForceRecord,
  decideRemedialPrAction,
  evaluatePreflight,
  excludeOwnClaim,
  isMainPreUatGateBlocking,
  isRemedialBranch,
  issueMatchesE2eDebugSession,
  mergeBlockingPrs,
  prTouchesE2eFiles,
  remedialBranchCreateError,
  selectOpenRemedialPrs,
  SESSION_START_MARKER,
  toPrSummary,
  validateForceArgs,
} from './e2e_debug_status.mjs';

assert.equal(isRemedialBranch('cursor/preuat-fix-abc12345-6bba'), true);
assert.equal(isRemedialBranch('cursor/preuat-fix-e959f6d6-49c7'), true);
assert.equal(isRemedialBranch('cursor/preuat-fix-14c6c5b6-2600'), true);
assert.equal(isRemedialBranch('cursor/preuat-fix-ab-2600'), false);
assert.equal(isRemedialBranch('cursor/other-branch-6bba'), false);
// Detection gap: a remedial branch named for the /e2e-debug session was invisible to the guard.
assert.equal(isRemedialBranch('cursor/e2e-debug-solo-remedial-6030'), true);

assert.equal(prTouchesE2eFiles([{ path: 'e2e/playwright/tests/foo.spec.ts' }]), true);
assert.equal(prTouchesE2eFiles([{ filename: 'e2e/playwright/tests/foo.spec.ts' }]), true);
assert.equal(prTouchesE2eFiles([{ path: 'flutter_app/lib/main.dart' }]), false);

assert.equal(isMainPreUatGateBlocking({ status: 'completed', conclusion: 'success' }), false);
assert.equal(isMainPreUatGateBlocking({ status: 'completed', conclusion: 'failure' }), true);
assert.equal(isMainPreUatGateBlocking({ status: 'in_progress', conclusion: null }), true);

{
  const result = evaluatePreflight({
    remedialPrs: [],
    busyIssues: [],
    join: false,
    force: false,
    remedialBranch: null,
  });
  assert.equal(result.safe_to_start, true);
  assert.equal(result.reason, 'clear');
}

{
  const pr = {
    number: 42,
    url: 'https://github.com/example/pr/42',
    headRefName: 'cursor/preuat-fix-deadbeef-6bba',
    updatedAt: '2026-08-23T00:00:00Z',
  };
  const result = evaluatePreflight({
    remedialPrs: [pr],
    busyIssues: [],
    join: false,
    force: false,
    remedialBranch: null,
  });
  assert.equal(result.safe_to_start, false);
  assert.equal(result.reason, 'open_remedial_pr');
  assert.equal(result.recommended_action, 'join_existing_pr');
}

{
  const e2ePr = {
    number: 55,
    url: 'https://github.com/example/pr/55',
    headRefName: 'cursor/workspace-nav-e2e-8c14',
    updatedAt: '2026-08-23T00:00:00Z',
    title: 'fix(e2e): shard drift',
  };
  const result = evaluatePreflight({
    remedialPrs: [],
    e2eTouchingPrs: [e2ePr],
    mainPreUatBlocking: true,
    busyIssues: [],
    join: false,
    force: false,
    remedialBranch: null,
  });
  assert.equal(result.safe_to_start, false);
  assert.equal(result.reason, 'open_e2e_pr_while_main_red');
  assert.equal(result.blockers[0].type, 'open_e2e_pr_while_main_red');
}

{
  const e2ePr = {
    number: 55,
    url: 'https://github.com/example/pr/55',
    headRefName: 'cursor/workspace-nav-e2e-8c14',
    updatedAt: '2026-08-23T00:00:00Z',
    title: 'fix(e2e): shard drift',
  };
  const result = evaluatePreflight({
    remedialPrs: [],
    e2eTouchingPrs: [e2ePr],
    mainPreUatBlocking: false,
    busyIssues: [],
    join: false,
    force: false,
    remedialBranch: null,
  });
  assert.equal(result.safe_to_start, true);
  assert.equal(result.reason, 'clear');
}

{
  const merged = mergeBlockingPrs(
    [{ number: 1, headRefName: 'cursor/preuat-fix-deadbeef-6bba' }],
    [{ number: 2, headRefName: 'cursor/foo-e2e-8c14' }],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged.find((pr) => pr.number === 1)?.blocker_kind, 'remedial_branch');
}

{
  const pr = {
    number: 42,
    url: 'https://github.com/example/pr/42',
    headRefName: 'cursor/preuat-fix-deadbeef-6bba',
    updatedAt: '2026-08-23T00:00:00Z',
  };
  const result = evaluatePreflight({
    remedialPrs: [pr],
    busyIssues: [],
    join: true,
    force: false,
    remedialBranch: 'cursor/preuat-fix-deadbeef-6bba',
  });
  assert.equal(result.safe_to_start, true);
  assert.equal(result.reason, 'join_existing_remedial_pr');
}

{
  const issue = {
    number: 99,
    url: 'https://github.com/example/issues/99',
    title: '[e2e-debug] pre-UAT remedial',
    updatedAt: '2026-08-23T00:00:00Z',
  };
  const result = evaluatePreflight({
    remedialPrs: [],
    busyIssues: [issue],
    join: false,
    force: false,
    remedialBranch: null,
  });
  assert.equal(result.safe_to_start, false);
  assert.equal(result.reason, 'e2e_debug_in_progress');
}

{
  const issue = {
    number: 99,
    url: 'https://github.com/example/issues/99',
    title: '[e2e-debug] pre-UAT remedial',
    updatedAt: '2026-08-23T00:00:00Z',
  };
  const result = evaluatePreflight({
    remedialPrs: [],
    busyIssues: [issue],
    join: false,
    force: true,
    remedialBranch: null,
  });
  assert.equal(result.safe_to_start, true);
  assert.equal(result.reason, 'clear');
}

{
  assert.equal(
    issueMatchesE2eDebugSession({ labels: [{ name: 'e2e-debug' }], title: '[execute-plan] foo' }),
    true,
  );
  assert.equal(
    issueMatchesE2eDebugSession({ labels: [{ name: 'busy' }], title: '[execute-plan] foo' }, true),
    true,
  );
  assert.equal(
    issueMatchesE2eDebugSession({ labels: [{ name: 'busy' }], title: '[execute-plan] foo' }, false),
    false,
  );
  assert.equal(SESSION_START_MARKER, '/e2e-debug session start');
}

// --- One remedial PR per failure wave: the --create-pr decision, on REST-shaped PR data. ---

/** A PR as GET repos/{owner}/{repo}/pulls returns it. */
function restPr({ number, ref, state = 'open', merged_at = null }) {
  return {
    number,
    state,
    merged_at,
    draft: false,
    title: `remedial ${number}`,
    html_url: `https://github.com/AgathaTrack/AgathaTrack/pull/${number}`,
    updated_at: '2026-12-02T13:21:32Z',
    head: { ref },
  };
}

function decideCreate({ openPrs, remedialBranch, join = false, force = false, busyIssues = [] }) {
  const preflight = evaluatePreflight({
    remedialPrs: selectOpenRemedialPrs(openPrs.map(toPrSummary)),
    e2eTouchingPrs: [],
    mainPreUatBlocking: true,
    busyIssues,
    join,
    force,
    remedialBranch,
  });
  return decideRemedialPrAction({ preflight, force, join });
}

{
  // --join with nothing open: refused, not silently turned into a create.
  const decision = decideCreate({
    openPrs: [],
    remedialBranch: 'cursor/preuat-fix-aaaaaaaa-6bba',
    join: true,
  });
  assert.equal(decision.action, 'refuse');
  assert.equal(decision.exit_code, 2);
  assert.equal(decision.reason, 'no_open_remedial_pr_to_join');
}

{
  // --join --force with nothing open: still refused, never a create with no title or body.
  const decision = decideCreate({
    openPrs: [],
    remedialBranch: 'cursor/preuat-fix-aaaaaaaa-6bba',
    join: true,
    force: true,
    busyIssues: [],
  });
  assert.equal(decision.action, 'refuse');
  assert.equal(decision.reason, 'no_open_remedial_pr_to_join');
}

{
  // First failure in a session: nothing open, so a PR is created.
  const decision = decideCreate({
    openPrs: [],
    remedialBranch: 'cursor/preuat-fix-aaaaaaaa-6bba',
  });
  assert.equal(decision.action, 'create');
  assert.equal(decision.exit_code, 0);
}

{
  // Second failure in the same session while that PR is still open: refused without --join.
  const decision = decideCreate({
    openPrs: [restPr({ number: 2900, ref: 'cursor/preuat-fix-3a3521bd-ac0c' })],
    remedialBranch: 'cursor/preuat-fix-56d2e860-6bba',
  });
  assert.equal(decision.action, 'refuse');
  assert.equal(decision.exit_code, 2);
  assert.equal(decision.reason, 'open_remedial_pr');
}

{
  // Same case when the open PR is on the user's /e2e-debug-named branch: it must also block.
  const decision = decideCreate({
    openPrs: [restPr({ number: 2905, ref: 'cursor/e2e-debug-solo-remedial-6030' })],
    remedialBranch: 'cursor/preuat-fix-56d2e860-6bba',
  });
  assert.equal(decision.action, 'refuse');
  assert.equal(decision.reason, 'open_remedial_pr');
}

{
  // --join with the open PR's own branch: joins, creates nothing, exit 0.
  const decision = decideCreate({
    openPrs: [restPr({ number: 2900, ref: 'cursor/preuat-fix-3a3521bd-ac0c' })],
    remedialBranch: 'cursor/preuat-fix-3a3521bd-ac0c',
    join: true,
  });
  assert.equal(decision.action, 'join');
  assert.equal(decision.exit_code, 0);
}

{
  // --join with a different branch than the open PR's: refused, so the agent cannot fork a second PR.
  const decision = decideCreate({
    openPrs: [restPr({ number: 2900, ref: 'cursor/preuat-fix-3a3521bd-ac0c' })],
    remedialBranch: 'cursor/preuat-fix-56d2e860-6bba',
    join: true,
  });
  assert.equal(decision.action, 'refuse');
  assert.equal(decision.reason, 'join_branch_mismatch');
}

{
  // A merged or closed remedial PR does not block a new wave.
  const openRemedial = selectOpenRemedialPrs([
    toPrSummary(restPr({ number: 2898, ref: 'cursor/preuat-fix-56d2e860-6bba', state: 'closed', merged_at: '2026-12-02T09:17:00Z' })),
    toPrSummary(restPr({ number: 2896, ref: 'cursor/preuat-fix-e3f21998-6bba', state: 'closed' })),
  ]);
  assert.deepEqual(openRemedial, []);
  const decision = decideCreate({
    openPrs: [
      restPr({ number: 2898, ref: 'cursor/preuat-fix-56d2e860-6bba', state: 'closed', merged_at: '2026-12-02T09:17:00Z' }),
    ],
    remedialBranch: 'cursor/preuat-fix-66ac825e-ac0c',
  });
  assert.equal(decision.action, 'create');
}

{
  // The caller's own claim does not block its own PR creation.
  const ownClaim = { number: 2902, url: 'https://github.com/AgathaTrack/AgathaTrack/issues/2902', title: '[e2e-debug] x', updatedAt: '2026-12-02T00:00:00Z', labels: [] };
  assert.deepEqual(excludeOwnClaim([ownClaim], 2902), []);
  assert.deepEqual(excludeOwnClaim([ownClaim], 2999), [ownClaim]);
  const decision = decideRemedialPrAction({
    preflight: evaluatePreflight({
      remedialPrs: [],
      busyIssues: excludeOwnClaim([ownClaim], 2902),
      join: false,
      force: false,
      remedialBranch: 'cursor/preuat-fix-aaaaaaaa-6bba',
    }),
  });
  assert.equal(decision.action, 'create');
}

{
  // A branch the guard cannot see must not be used to open a PR.
  assert.notEqual(remedialBranchCreateError('feature/unrelated'), null);
  assert.equal(remedialBranchCreateError('cursor/e2e-debug-solo-remedial-6030'), null);
  assert.equal(remedialBranchCreateError('cursor/preuat-fix-3a3521bd-ac0c'), null);
}

{
  // --force needs a real reason; the reason is recorded in the force record.
  assert.notEqual(validateForceArgs({ force: true, reason: null }), null);
  assert.notEqual(validateForceArgs({ force: true, reason: '   ' }), null);
  assert.notEqual(validateForceArgs({ force: true, reason: 'too short' }), null);
  assert.equal(validateForceArgs({ force: true, reason: 'Claim is stale after a crash' }), null);
  assert.equal(validateForceArgs({ force: false, reason: null }), null);

  const record = buildForceRecord({
    reason: 'Claim is stale after a crash',
    at: '2026-12-02T14:00:00.000Z',
    overridden: ['open_remedial_pr#2900'],
  });
  assert.match(record, /^## e2e-debug --force override/);
  assert.match(record, /- reason: Claim is stale after a crash/);
  assert.match(record, /- overridden_blockers: open_remedial_pr#2900/);
}

{
  // --force bypasses the open-PR check and is still reported as a create.
  const decision = decideCreate({
    openPrs: [restPr({ number: 2900, ref: 'cursor/preuat-fix-3a3521bd-ac0c' })],
    remedialBranch: 'cursor/preuat-fix-56d2e860-6bba',
    force: true,
  });
  assert.equal(decision.action, 'create');
}

console.log('e2e_debug_status tests passed');
