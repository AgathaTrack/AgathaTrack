#!/usr/bin/env node
/**
 * GH-04b regression tests for the universal_babysit.sh merge path (production entry point).
 *
 * Each case runs scripts/universal_babysit.sh against a real bare origin and PR checkout, with the
 * stateful fake gh (scripts/test/helpers/merge_coordination_gh_fake.js) on PATH. Assertions cover
 * GitHub mutations (label POST/DELETE, merge PUT, comments), git state, BABYSIT_OUTCOME lines and exit codes.
 *
 * Run: node --test scripts/universal_babysit_merge.test.js
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { test } = require('node:test');
const { makeFixture, outcomes, pr } = require('./test/helpers/merge_coordination_fixture.js');

const MERGE_PUT = /--method PUT repos\/.*\/pulls\/900\/merge/;
const LABEL_POST = /--method POST repos\/.*\/issues\/900\/labels/;
const LABEL_DELETE = /--method DELETE repos\/.*\/issues\/900\/labels\/merge-lease/;

function withFixture(options, body) {
  const f = makeFixture(options);
  try {
    return body(f);
  } finally {
    f.cleanup();
  }
}

function calls(f, pattern) {
  return f.calls().filter((line) => pattern.test(line));
}

test('ordinary remediation (no --merge) never claims or holds merge-lease', () =>
  withFixture({ behind: 1 }, (f) => {
    const r = f.runUniversal([]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(calls(f, LABEL_POST).length, 0, 'no lease POST without --merge');
    assert.equal(calls(f, MERGE_PUT).length, 0, 'no merge without --merge');
    assert.equal(f.mutations().filter((line) => /--method (POST|PUT)|pr ready/.test(line)).length, 0);
  }));

test('merge-ready-only request: no lease, no merge, no merge authority', () =>
  withFixture({ behind: 0 }, (f) => {
    const r = f.runUniversal([]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /READY FOR MERGE/);
    assert.equal(f.readState().prs['900'].merged, undefined);
    assert.equal(calls(f, LABEL_POST).length, 0);
  }));

test('explicit dry-run: no mutation, no sync, no rebase, no push', () =>
  withFixture({ behind: 1 }, (f) => {
    const before = f.head();
    const r = f.runUniversal(['--merge', '--dry-run']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(f.head(), before, 'dry-run must not rebase');
    assert.deepEqual(f.mutations(), []);
    assert.equal(outcomes(r.stdout)[0].outcome, 'dry_run');
  }));

test('another PR holds merge-lease: wait without claiming or rebasing (merge_lease_wait)', () =>
  withFixture(
    { behind: 1, prs: { 800: pr(800, { labels: ['merge-lease'] }) } },
    (f) => {
      const before = f.head();
      const r = f.runUniversal(['--merge']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(outcomes(r.stdout)[0].outcome, 'merge_lease_wait');
      assert.equal(outcomes(r.stdout)[0].holder, 800);
      assert.equal(f.head(), before, 'waiting must not rebase');
      assert.deepEqual(f.mutations(), [], 'waiting must not mutate the label or merge');
    },
  ));

test('clean merge: claim, CI and review gate on the head, recheck, pinned merge, observed MERGED, release', () =>
  withFixture({ behind: 0 }, (f) => {
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 0, r.stderr);
    const [outcome] = outcomes(r.stdout);
    assert.equal(outcome.outcome, 'merge_completed');
    assert.equal(outcome.sha, f.head());
    const lines = f.mutations();
    assert.equal(lines.length, 3, lines.join('\n'));
    assert.match(lines[0], LABEL_POST);
    assert.match(lines[1], MERGE_PUT);
    assert.match(lines[1], new RegExp(`sha=${f.head()}`), 'merge is pinned to the validated SHA');
    assert.match(lines[2], LABEL_DELETE, 'lease released after the merge is observed');
    assert.equal(f.readState().prs['900'].merged, true);
    assert.deepEqual(f.readState().prs['900'].labels, [], 'no lease label left behind');
  }));

test('behind base: one final sync under the lease, then merge pinned to the rebased head', () =>
  withFixture({ behind: 1 }, (f) => {
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /behind base: one final sync under merge-lease/);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
    const rebased = f.head();
    const put = calls(f, MERGE_PUT).at(-1);
    assert.match(put, new RegExp(`sha=${rebased}`));
    const order = f.mutations();
    assert.match(order[0], LABEL_POST, 'the lease is claimed before the rebase');
    assert.match(order.at(-1), LABEL_DELETE);
  }));

test('required CI red after the final rebase: lease released, no merge', () =>
  withFixture(
    {
      behind: 1,
      prs: {
        900: pr(900, {
          statusCheckRollup: [{ name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'FAILURE' }],
        }),
      },
    },
    (f) => {
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'required_ci_failed');
    assert.equal(calls(f, MERGE_PUT).length, 0, 'red CI must never merge');
    assert.match(f.mutations().at(-1), LABEL_DELETE, 'red CI releases the lease');
  }));

test('review corrections required after CI is green: lease released, no merge', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.threads = [
        {
          isResolved: false,
          comments: { nodes: [{ author: { login: 'human-reviewer' }, body: 'fix this', path: 'a.js', line: 1, url: 'https://x' }] },
        },
      ];
      // Calls 1 (triage) and 2 (re-collect) see no threads; the merge-time gate is call 3.
      s.threadsFromCall = 3;
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'review_gate_failed');
    assert.equal(calls(f, MERGE_PUT).length, 0);
    assert.match(f.mutations().at(-1), LABEL_DELETE);
  }));

test('standalone PR head changes after validation: superseded revision, no merge, lease released', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { body: '' }) } }, (f) => {
    f.writeState((s) => {
      // The head moves after the claim, so the recheck (--expect-sha) sees a superseded revision.
      s.faults.flipHeadAfterClaim = 'd'.repeat(40);
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'superseded_revision');
    assert.equal(calls(f, MERGE_PUT).length, 0, 'a stale validation cannot authorize the merge');
    assert.match(f.mutations().at(-1), LABEL_DELETE);
  }));

test('label POST fails (API error): actionable failure, no lease, no merge', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.postLabel = 'error';
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_api_failed');
    assert.equal(calls(f, MERGE_PUT).length, 0);
    // The failed POST may still have applied, so the run removes its own label (absent-label DELETE is fine).
    assert.match(f.mutations().at(-1), LABEL_DELETE);
    assert.equal(f.readState().prs['900'].labels.includes('merge-lease'), false, 'no lease label is left behind');
  }));

test('unconfirmed claim (POST reports success, label not applied): no merge authority', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.postLabel = 'ignore';
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'claim_unconfirmed');
    assert.equal(calls(f, MERGE_PUT).length, 0, 'an unconfirmed claim must not merge');
  }));

test('label read fails during confirmation (authentication): visible failure, no merge', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.failLabelRead = true;
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(calls(f, MERGE_PUT).length, 0);
    assert.match(r.stdout + r.stderr, /HTTP 401|merge preparation stopped/);
  }));

test('CI state unreadable after claim (API failure): lease released, no merge', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.failPullReadAfterClaim = true;
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_api_failed');
    assert.equal(calls(f, MERGE_PUT).length, 0);
    assert.match(f.mutations().at(-1), LABEL_DELETE);
  }));

test('merge refused with 409 (head moved during the merge): superseded revision, lease released', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.mergeResponse = '409';
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'superseded_revision');
    assert.match(f.mutations().at(-1), LABEL_DELETE);
    assert.equal(f.readState().prs['900'].merged, undefined);
  }));

test('merge request refused (405) and nothing merged: merge_api_failed, lease released', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.failMerge = true;
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_api_failed');
    assert.match(f.mutations().at(-1), LABEL_DELETE);
  }));

test('merge response lost after GitHub recorded the merge: observed MERGED, reported as success', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.mergeLostResponse = true;
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 0, r.stdout);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
    assert.equal(f.readState().prs['900'].merged, true);
  }));

test('integration release behind base but mergeable: no rebase, merges while behind', () =>
  withFixture({ behind: 1, headBranch: 'cursor/release-integration-1' }, (f) => {
    const before = f.head();
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 0, r.stdout);
    assert.equal(f.head(), before, 'an integration head is never rebased');
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
    assert.match(calls(f, MERGE_PUT).at(-1), new RegExp(`sha=${before}`));
  }));

test('integration release with conflicts: stops at the preflight, no lease, no rebase', () =>
  withFixture(
    { behind: 1, headBranch: 'cursor/release-integration-1', prs: { 900: pr(900, { headRefName: 'cursor/release-integration-1', mergeable: 'CONFLICTING' }) } },
    (f) => {
      const before = f.head();
      const r = f.runUniversal(['--merge']);
      assert.equal(r.status, 1, r.stdout);
      assert.equal(f.head(), before);
      assert.equal(calls(f, LABEL_POST).length, 0);
      assert.equal(calls(f, MERGE_PUT).length, 0);
    },
  ));

test('different target branch holding the lease does not block this PR', () =>
  withFixture(
    { behind: 0, prs: { 700: pr(700, { baseRefName: 'release', labels: ['merge-lease'] }) } },
    (f) => {
      const r = f.runUniversal(['--merge']);
      assert.equal(r.status, 0, r.stdout);
      assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
    },
  ));

test('a closed holder does not block other PRs', () =>
  withFixture(
    { behind: 0, prs: { 700: pr(700, { state: 'CLOSED', labels: ['merge-lease'] }) } },
    (f) => {
      const r = f.runUniversal(['--merge']);
      assert.equal(r.status, 0, r.stdout);
      assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
    },
  ));

test('a lease that is confirmed as already held by this PR is not removed by this run', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { labels: ['merge-lease'] }) } }, (f) => {
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 0, r.stdout);
    assert.equal(calls(f, LABEL_DELETE).length, 0, 'a label this run did not add is never removed by this run');
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
  }));

test('interruption while holding the lease: the trap releases it, and nothing merges', async () => {
  const f = makeFixture({
    behind: 0,
    prs: {
      900: pr(900, {
        statusCheckRollup: [{ name: 'ci-gate / CI passed', status: 'IN_PROGRESS', conclusion: '' }],
      }),
    },
  });
  try {
    const child = spawn(f.scriptPath('universal_babysit.sh'), ['--pr', '900', '--merge'], {
      cwd: f.work,
      env: f.env({ MERGE_CI_TIMEOUT_MIN: '30', MERGE_CI_INTERVAL_SEC: '1' }),
    });
    let stdout = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
    // Wait until the run is inside the CI wait while holding the lease: a check-runs read after the lease POST.
    const inCiWaitWithLease = () => {
      const lines = f.calls();
      const claim = lines.findIndex((line) => /--method POST .*\/labels/.test(line));
      return claim >= 0 && lines.slice(claim).some((line) => /check-runs/.test(line)) && stdout.includes('merge-lease confirmed');
    };
    const deadline = Date.now() + 60000;
    while (!inCiWaitWithLease()) {
      assert.ok(Date.now() < deadline, `run never reached the CI wait:\n${stdout}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    child.kill('SIGTERM');
    const code = await exited;
    assert.equal(code, 130);
    assert.equal(calls(f, MERGE_PUT).length, 0, 'an interrupted run never merges');
    assert.match(f.mutations().at(-1), LABEL_DELETE, 'the lease is released on interruption');
    assert.equal(f.readState().prs['900'].labels.includes('merge-lease'), false);
    assert.ok(fs.existsSync(f.logPath));
  } finally {
    f.cleanup();
  }
});

test('merge observed as MERGED but the lease label cannot be removed: merge_completed is not reported; lease_release_failed with merged true, exit 1', () =>
  withFixture({ behind: 0 }, (f) => {
    f.writeState((s) => {
      s.faults.deleteLabel = 'error';
    });
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 1, r.stdout);
    const last = outcomes(r.stdout).at(-1);
    assert.equal(last.outcome, 'lease_release_failed');
    assert.equal(last.merged, true);
    assert.equal(f.readState().prs['900'].merged, true, 'the PR itself merged');
  }));

test('standalone PR squash-merges on the validated head and releases the lease', () =>
  withFixture({ behind: 0, prs: { 900: pr(900, { body: '' }) } }, (f) => {
    const r = f.runUniversal(['--merge']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(outcomes(r.stdout).at(-1).outcome, 'merge_completed');
    const [claim, merge, release] = f.mutations();
    assert.match(claim, LABEL_POST);
    assert.match(merge, MERGE_PUT);
    assert.match(merge, /merge_method=squash/);
    assert.match(merge, new RegExp(`sha=${f.head()}`));
    assert.match(release, LABEL_DELETE);
    assert.equal(f.readState().prs['900'].merged, true);
  }));
