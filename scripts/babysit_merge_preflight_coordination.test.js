#!/usr/bin/env node
/**
 * GH-04b regression tests for the merge preflight entry point (babysit_merge_preflight.sh).
 *
 * Each case runs the real script against a real bare origin and PR checkout, with the stateful fake gh
 * on PATH (scripts/test/helpers/merge_coordination_gh_fake.js). Covers remote-first ordering, claim
 * confirmation, concurrent claims, stale-lease diagnostics, release idempotence, merge-time recheck
 * and required-CI state.
 *
 * Run: node --test scripts/babysit_merge_preflight_coordination.test.js
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { makeFixture, pr } = require('./test/helpers/merge_coordination_fixture.js');

const LABEL_POST = /--method POST repos\/.*\/issues\/900\/labels/;
const LABEL_DELETE = /--method DELETE repos\/.*\/issues\/900\/labels\/merge-lease/;
const FRESH = () => new Date().toISOString();
const STALE = '2020-01-01T00:00:00Z';

function withFixture(options, body) {
  const f = makeFixture(options);
  try {
    return body(f);
  } finally {
    f.cleanup();
  }
}

function json(result) {
  return JSON.parse(result.stdout);
}

function labelsOf(f, number = 900) {
  return f.readState().prs[String(number)].labels;
}

test('lease held by another PR with a dirty worktree: exit 2 (wait), no git or compare work', () =>
  withFixture({ behind: 1, prs: { 800: pr(800, { labels: ['merge-lease'], updatedAt: FRESH() }) } }, (f) => {
    fs.writeFileSync(path.join(f.work, 'uncommitted.txt'), 'local work\n');
    const head = f.head();
    const r = f.runPreflight(['--json']);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(json(r).reason, 'merge_lease_held');
    assert.equal(
      f.calls().some((line) => /compare\//.test(line)),
      false,
      'remote gates decide before any base comparison',
    );
    assert.equal(f.head(), head, 'nothing rebased or switched');
    assert.ok(fs.existsSync(path.join(f.work, 'uncommitted.txt')), 'nothing discarded');
  }));

test('FIFO yield while behind base: exit 2 (wait), not a rebase instruction', () =>
  withFixture(
    { behind: 1, prs: { 600: pr(600), } },
    (f) => {
      f.writeState((s) => {
        s.baseTipDate = FRESH();
      });
      const r = f.runPreflight(['--json']);
      assert.equal(r.status, 2, r.stderr);
      assert.equal(json(r).reason, 'fifo_yield');
      assert.equal(f.calls().some((line) => /compare\//.test(line)), false);
    },
  ));

test('behind base with a clean worktree: exit 1 from the remote comparison, checkout untouched', () =>
  withFixture({ behind: 1 }, (f) => {
    const branch = execFileSync('git', ['branch', '--show-current'], { cwd: f.work, encoding: 'utf8' }).trim();
    const head = f.head();
    const r = f.runPreflight(['--json']);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(json(r).reason, 'behind_base');
    assert.equal(json(r).behind_base, true);
    assert.ok(f.calls().some((line) => /compare\/main\.\.\.feature/.test(line)), 'behind is read from compare');
    assert.equal(f.head(), head);
    assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: f.work, encoding: 'utf8' }).trim(), branch);
  }));

test('no competing holder: claim is confirmed by a direct read and the lease is recorded as owned', () =>
  withFixture({ behind: 0 }, (f) => {
    const r = f.runPreflight(['--claim', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const payload = json(r);
    assert.equal(payload.claimed, true);
    assert.equal(payload.owned, true);
    assert.equal(payload.claim_result, 'sole_lease_holder');
    assert.ok(labelsOf(f).includes('merge-lease'));
    assert.equal(f.mutations().filter((line) => LABEL_POST.test(line)).length, 1);
  }));

test('concurrent claim: the lowest PR number keeps the lease; the loser removes only its own label', () =>
  withFixture({ behind: 0, prs: { 700: pr(700, { labels: ['merge-lease'], updatedAt: STALE }) } }, (f) => {
    // PR 900 is above the stale holder 700. --force overrides the stale holder's gate, the claim is
    // confirmed by the tie-break, and PR 900 loses. The holder 700 keeps its label.
    const r = f.runPreflight(['--claim', '--force', '--json']);
    assert.equal(r.status, 2, r.stderr);
    const payload = json(r);
    assert.equal(payload.reason, 'concurrent_claim_lost');
    assert.equal(payload.released_own_label, true);
    assert.equal(payload.lease_holder.number, 700);
    assert.deepEqual(labelsOf(f, 700), ['merge-lease'], 'another PR lease is never removed');
    assert.equal(labelsOf(f).includes('merge-lease'), false, 'the loser released its own label');
  }));

test('concurrent claim: a lower-numbered claimant wins and keeps its label', () =>
  withFixture({ behind: 0, prNumber: 600, prs: { 700: pr(700, { labels: ['merge-lease'], updatedAt: STALE }) } }, (f) => {
    const r = f.runPreflight(['--claim', '--force', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const payload = json(r);
    assert.equal(payload.claimed, true);
    assert.equal(payload.claim_result, 'won_concurrent_claim');
    assert.ok(f.readState().prs['600'].labels.includes('merge-lease'), 'the winner keeps its label');
    assert.deepEqual(labelsOf(f, 700), ['merge-lease'], 'the other PR label is untouched');
  }));

test('empty holder response after the claim: never claimed, own label removed, exit 3', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.postLabel = 'ignore';
    });
    const r = f.runPreflight(['--claim', '--json']);
    assert.equal(r.status, 3, r.stderr);
    const payload = json(r);
    assert.equal(payload.claimed, false);
    assert.equal(payload.reason, 'claim_unconfirmed');
    assert.equal(payload.confirm_attempts, 2, 'bounded confirmation attempts');
    assert.equal(labelsOf(f).includes('merge-lease'), false);
    assert.ok(f.mutations().some((line) => LABEL_DELETE.test(line)), 'the unconfirmed label is removed');
  }));

test('label POST fails (API error): exit 3, no claim, nothing reported as acquired', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.postLabel = 'error';
    });
    const r = f.runPreflight(['--claim', '--json']);
    assert.equal(r.status, 3);
    assert.match(r.stderr, /HTTP 500/);
    assert.equal(r.stdout.trim(), '', 'no claim payload on an API failure');
  }));

test('label read fails after the POST (authentication): exit 3 and the unconfirmed label is removed', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.failLabelRead = true;
    });
    const r = f.runPreflight(['--claim', '--json']);
    assert.equal(r.status, 3);
    assert.match(r.stderr, /HTTP 401/);
    assert.equal(labelsOf(f).includes('merge-lease'), false, 'no label left behind after a failed confirmation');
  }));

test('existing fresh holder: claim refused without a label mutation, and --force does not override a fresh lease', () =>
  withFixture({ behind: 0, prs: { 700: pr(700, { labels: ['merge-lease'], updatedAt: FRESH() }) } }, (f) => {
    const plain = f.runPreflight(['--claim', '--json']);
    assert.equal(plain.status, 2);
    assert.equal(json(plain).reason, 'merge_lease_held');
    const forced = f.runPreflight(['--claim', '--force', '--json']);
    assert.equal(forced.status, 2, 'a fresh holder is never taken over');
    assert.equal(f.mutations().length, 0);
  }));

test('stale holder: diagnosed, not taken over without --force', () =>
  withFixture({ behind: 0, prs: { 700: pr(700, { labels: ['merge-lease'], updatedAt: STALE }) } }, (f) => {
    const r = f.runPreflight(['--json']);
    assert.equal(r.status, 2);
    assert.equal(json(r).lease_stale, true, 'stale is reported as a diagnostic');
    const claim = f.runPreflight(['--claim', '--json']);
    assert.equal(claim.status, 2);
    assert.equal(f.mutations().length, 0, 'no takeover without an explicit --force');
  }));

test('stale lower-numbered holder: --force still loses the tie-break and says which holder to release', () =>
  withFixture({ behind: 0, prs: { 700: pr(700, { labels: ['merge-lease'], updatedAt: STALE }) } }, (f) => {
    const r = f.runPreflight(['--claim', '--force', '--json']);
    assert.equal(r.status, 2);
    assert.equal(json(r).stale_holder.number, 700, 'the operator sees the stale holder to release');
    assert.deepEqual(labelsOf(f, 700), ['merge-lease']);
  }));

test('stale higher-numbered holder: --force takes over under the existing tie-break', () =>
  withFixture({ behind: 0, prs: { 1000: pr(1000, { labels: ['merge-lease'], updatedAt: STALE }) } }, (f) => {
    const r = f.runPreflight(['--claim', '--force', '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(json(r).claimed, true);
    assert.ok(labelsOf(f).includes('merge-lease'));
  }));

test('an existing label on this PR is confirmed, not claimed: the run does not remove it on loss', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }) } }, (f) => {
    const r = f.runPreflight(['--claim', '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(json(r).owned, false);
    assert.equal(f.mutations().filter((line) => LABEL_POST.test(line)).length, 0, 'no second POST');
  }));

test('release is idempotent: a second release succeeds with the label already absent', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }) } }, (f) => {
    const first = f.runPreflight(['--release', '--json']);
    const second = f.runPreflight(['--release', '--json']);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(json(first).already_absent, false);
    assert.equal(json(second).already_absent, true);
  }));

test('release fails visibly on an API error (no silent success)', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }) } }, (f) => {
    f.writeState((s) => {
      s.faults.deleteLabel = 'error';
    });
    const r = f.runPreflight(['--release']);
    assert.equal(r.status, 3);
    assert.match(r.stderr, /HTTP 500/);
  }));

test('recheck: a closed PR is obsolete and must not be merged', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { state: 'CLOSED', labels: ['merge-lease'] }) } }, (f) => {
    const r = f.runPreflight(['--recheck', '--expect-sha', f.head(), '--json']);
    assert.equal(r.status, 3);
    assert.equal(json(r).reason, 'obsolete_pr');
  }));

test('recheck: a moved head is a superseded revision, even with the lease held', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }) } }, (f) => {
    const stale = 'a'.repeat(40);
    const r = f.runPreflight(['--recheck', '--expect-sha', stale, '--json']);
    assert.equal(r.status, 1);
    assert.equal(json(r).reason, 'superseded_revision');
  }));

test('recheck: a lower-numbered holder means this PR does not own the lease at merge time', () =>
  withFixture(
    { behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }), 700: pr(700, { labels: ['merge-lease'], updatedAt: FRESH() }) } },
    (f) => {
      const r = f.runPreflight(['--recheck', '--expect-sha', f.head(), '--json']);
      assert.equal(r.status, 2);
      assert.equal(json(r).reason, 'merge_lease_held');
      assert.equal(json(r).holder.number, 700);
    },
  ));

test('recheck: this PR without its own label does not own the lease', () =>
  withFixture({ behind: 0 }, (f) => {
    const r = f.runPreflight(['--recheck', '--expect-sha', f.head(), '--json']);
    assert.equal(r.status, 2);
    assert.equal(json(r).reason, 'merge_lease_held');
  }));

test('recheck: an unknown mergeability is not merged (recheck, exit 1)', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'], mergeable: 'UNKNOWN' }) } }, (f) => {
    const r = f.runPreflight(['--recheck', '--expect-sha', f.head(), '--json']);
    assert.equal(r.status, 1);
    assert.equal(json(r).reason, 'not_mergeable');
  }));

test('recheck: a clear PR passes with exit 0', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }) } }, (f) => {
    const r = f.runPreflight(['--recheck', '--expect-sha', f.head(), '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(json(r).reason, 'clear');
  }));

test('recheck: Refs #n into main without (#n) in the title is blocked (delivery title rule)', () =>
  withFixture(
    {
      behind: 0,
      prs: {
        900: pr(900, {
          labels: ['merge-lease'],
          title: 'Ship feature',
          body: 'Refs #3207',
        }),
      },
    },
    (f) => {
      const r = f.runPreflight(['--recheck', '--expect-sha', f.head(), '--json']);
      assert.equal(r.status, 3, r.stderr);
      assert.equal(json(r).delivery_guard.reason, 'delivery_title_rule');
    },
  ));

test('ci-state: green is exit 0, red names the failing check (exit 1), empty rollup is pending (exit 2)', () => {
  withFixture({ behind: 0 }, (f) => {
    const r = f.runPreflight(['--ci-state', '--json']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(json(r).ci, 'green');
  });
  withFixture({ behind: 0, prs: { 900: pr(900, { statusCheckRollup: [{ name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }] }) } }, (f) => {
    const r = f.runPreflight(['--ci-state', '--json']);
    assert.equal(r.status, 1);
    assert.deepEqual(json(r).failing, ['ci']);
  });
  withFixture({ behind: 0, prs: { 900: pr(900, { statusCheckRollup: [] }) } }, (f) => {
    const r = f.runPreflight(['--ci-state', '--json']);
    assert.equal(r.status, 2, 'checks not registered after a push are not green');
  });
});

test('ci-state: an unreadable rollup is an error, never green', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.failPullRead = true;
    });
    const r = f.runPreflight(['--ci-state', '--json']);
    assert.equal(r.status, 3);
    assert.equal(r.stdout.trim(), '');
  }));

test('--json prints exactly one JSON document in every mode', () =>
  withFixture({ behind: 1 }, (f) => {
    for (const flags of [['--json'], ['--claim', '--json'], ['--release', '--json']]) {
      const r = f.runPreflight(flags);
      assert.doesNotThrow(() => JSON.parse(r.stdout), `${flags.join(' ')} must print one document: ${r.stdout}`);
    }
  }));

test('holder list at the 100-PR limit is incomplete: claim fails closed (exit 3), no label written', () => {
  const extra = {};
  for (let n = 2000; n < 2099; n += 1) {
    extra[n] = pr(n);
  }
  withFixture({ behind: 0, prs: extra }, (f) => {
    const r = f.runPreflight(['--claim', '--json']);
    assert.equal(r.status, 3, r.stdout || r.stderr);
    assert.match(r.stderr, /holder_list_truncated/);
    assert.equal(f.calls().some((line) => LABEL_POST.test(line)), false, 'no label POST on an incomplete holder set');
  });
});
