#!/usr/bin/env node
/**
 * Tests for scripts/lib/babysit_merge_preflight_lib.js
 */
const assert = require('node:assert/strict');
const {
  evaluateMergePreflight,
  evaluateClaimWinner,
  findAllLeaseHolders,
  findCompetingGreenPrs,
  findLeaseHolder,
  isBaseHot,
  isLabelAlreadyAbsent,
  isLeaseStale,
  canClaimMergeLease,
  isCheckRollupItemGreen,
  isPrCiGreen,
  leaseLabelApiArgs,
  MERGE_LEASE_LABEL,
  parsePrNumber,
  parsePrUrlRepo,
  prRefCheckoutMismatch,
} = require('./lib/babysit_merge_preflight_lib.js');

const NOW = Date.parse('2026-09-22T12:00:00.000Z');

assert.equal(isPrCiGreen([{ state: 'SUCCESS' }, { state: 'SKIPPED' }]), true);
assert.equal(isPrCiGreen([{ state: 'SUCCESS' }, { state: 'FAILURE' }]), false);
assert.equal(isPrCiGreen([]), false);

assert.equal(
  isPrCiGreen([
    {
      __typename: 'CheckRun',
      status: 'COMPLETED',
      conclusion: 'SUCCESS',
    },
    {
      __typename: 'CheckRun',
      status: 'COMPLETED',
      conclusion: 'SKIPPED',
    },
  ]),
  true,
  'native gh CheckRun shape is green when all conclusions succeed',
);
assert.equal(
  isPrCiGreen([
    { status: 'COMPLETED', conclusion: 'SUCCESS' },
    { status: 'QUEUED', conclusion: '' },
  ]),
  false,
  'queued checks are not green',
);
assert.equal(
  isCheckRollupItemGreen({ status: 'COMPLETED', conclusion: 'FAILURE' }),
  false,
);
assert.equal(
  isCheckRollupItemGreen({ status: 'COMPLETED', conclusion: 'CANCELLED' }),
  false,
  'lone cancelled conclusion is not green',
);
assert.equal(
  isPrCiGreen([
    { name: 'delivery', status: 'COMPLETED', conclusion: 'CANCELLED' },
    { name: 'delivery', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ]),
  true,
  'cancelled run ignored when the same check name also succeeded',
);
assert.equal(
  isPrCiGreen([
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'CANCELLED' },
  ]),
  false,
  'lone cancelled required gate stays red',
);

assert.equal(
  isBaseHot('2026-09-22T11:55:00.000Z', NOW, 10),
  true,
  'base pushed 5m ago is hot',
);
assert.equal(
  isBaseHot('2026-09-22T11:40:00.000Z', NOW, 10),
  false,
  'base pushed 20m ago is not hot',
);

assert.equal(isLeaseStale('2026-09-22T11:00:00.000Z', NOW, 45), true);
assert.equal(isLeaseStale('2026-09-22T11:30:00.000Z', NOW, 45), false);

{
  const openPrs = [
    { number: 10, labels: [{ name: MERGE_LEASE_LABEL }], url: 'https://x/10' },
    { number: 11, labels: [] },
  ];
  const holder = findLeaseHolder(openPrs);
  assert.equal(holder.number, 10);
  assert.deepEqual(findAllLeaseHolders(openPrs).map((pr) => pr.number), [10]);
}

{
  const openPrs = [
    { number: 20, labels: [{ name: MERGE_LEASE_LABEL }], url: 'https://x/20' },
    { number: 15, labels: [{ name: MERGE_LEASE_LABEL }], url: 'https://x/15' },
  ];
  const won = evaluateClaimWinner(20, openPrs);
  assert.equal(won.won, false);
  assert.equal(won.reason, 'concurrent_claim_lost');
  assert.equal(won.holder.number, 15);
  const kept = evaluateClaimWinner(15, openPrs);
  assert.equal(kept.won, true);
  assert.equal(kept.reason, 'won_concurrent_claim');
}

{
  const openPrs = [
    {
      number: 8,
      mergeable: 'MERGEABLE',
      statusCheckRollup: [{ state: 'SUCCESS' }],
    },
    {
      number: 12,
      mergeable: 'MERGEABLE',
      statusCheckRollup: [{ state: 'FAILURE' }],
    },
  ];
  const competing = findCompetingGreenPrs(openPrs, { prNumber: 9 });
  assert.deepEqual(competing.map((pr) => pr.number), [8]);
}

{
  const openPrs = [
    {
      number: 8,
      mergeable: 'MERGEABLE',
      statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }],
    },
    {
      number: 12,
      mergeable: 'MERGEABLE',
      statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'FAILURE' }],
    },
  ];
  const competing = findCompetingGreenPrs(openPrs, { prNumber: 9 });
  assert.deepEqual(
    competing.map((pr) => pr.number),
    [8],
    'findCompetingGreenPrs accepts native gh rollup shape',
  );
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    behindBase: true,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.exitCode, 1);
  assert.equal(result.reason, 'behind_base');
  assert.equal(result.action, 'rebase');
}

{
  const result = evaluateMergePreflight({
    prNumber: 2269,
    behindBase: true,
    headRefName: 'cursor/execute-plan-process-integration-prc1-3ca5',
    mergeable: 'MERGEABLE',
  });
  assert.equal(result.allowed, true);
  assert.equal(result.exitCode, 0);
  assert.equal(result.reason, 'clear');
}

{
  const result = evaluateMergePreflight({
    prNumber: 2269,
    behindBase: true,
    headRefName: 'cursor/execute-plan-process-integration-prc1-3ca5',
    mergeable: 'CONFLICTING',
  });
  assert.equal(result.allowed, false);
  assert.equal(result.exitCode, 4);
  assert.equal(result.reason, 'integration_conflict');
  assert.equal(result.action, 'resolve_on_release');
}

{
  const result = evaluateMergePreflight({
    prNumber: 2269,
    behindBase: true,
    headRefName: 'cursor/execute-plan-process-integration-prc1-3ca5',
    mergeable: 'UNKNOWN',
  });
  assert.equal(result.allowed, false);
  assert.equal(result.exitCode, 1);
  assert.equal(result.reason, 'integration_mergeability_unknown');
  assert.equal(result.action, 'recheck_mergeable');
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    leaseHolder: { number: 15, url: 'https://x/15' },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.exitCode, 2);
  assert.equal(result.reason, 'merge_lease_held');
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    behindBase: true,
    leaseHolder: { number: 15, url: 'https://x/15' },
  });
  assert.equal(result.exitCode, 2);
  assert.equal(result.reason, 'merge_lease_held');
  assert.equal(result.action, 'wait');
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    leaseHolder: { number: 20 },
  });
  assert.equal(result.allowed, true);
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    baseHot: true,
    competingGreenPrs: [{ number: 18, url: 'https://x/18' }],
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'fifo_yield');
  assert.equal(result.yield_to.number, 18);
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    baseHot: true,
    competingGreenPrs: [{ number: 25, url: 'https://x/25' }],
  });
  assert.equal(result.allowed, true);
  assert.equal(result.reason, 'clear');
}

{
  const result = evaluateMergePreflight({
    prNumber: 20,
    hasDoNotMerge: true,
  });
  assert.equal(result.exitCode, 3);
  assert.equal(result.reason, 'do_not_merge');
}

assert.equal(canClaimMergeLease({ allowed: true, reason: 'clear' }), true);
assert.equal(canClaimMergeLease({ allowed: false, reason: 'behind_base' }), true);
assert.equal(canClaimMergeLease({ allowed: false, reason: 'merge_lease_held' }), false);

assert.equal(parsePrNumber(2188), '2188');
assert.equal(parsePrNumber(' 2303 '), '2303');
assert.equal(
  parsePrNumber('https://github.com/AgathaTrack/AgathaTrack/pull/2303'),
  '2303',
);
assert.equal(
  parsePrNumber('https://github.com/AgathaTrack/AgathaTrack/pull/2303/files'),
  '2303',
);
assert.equal(parsePrNumber('cursor/some-head'), null);

const CHECKOUT = 'AgathaTrack/AgathaTrack';
assert.equal(
  prRefCheckoutMismatch('https://github.com/AgathaTrack/AgathaTrack/pull/2303', CHECKOUT),
  null,
);
assert.equal(
  prRefCheckoutMismatch(
    'https://github.com/AgathaTrack/AgathaTrack/pull/2303/files',
    CHECKOUT,
  ),
  null,
);
assert.equal(prRefCheckoutMismatch('2303', CHECKOUT), null);
assert.equal(prRefCheckoutMismatch('cursor/some-head', CHECKOUT), null);
assert.equal(
  prRefCheckoutMismatch('https://github.com/other/repo/pull/123', 'other/repo'),
  null,
);
assert.equal(
  prRefCheckoutMismatch('https://github.com/other/repo/pull/123', CHECKOUT),
  'PR URL targets other/repo#123; this checkout is AgathaTrack/AgathaTrack',
);
assert.equal(
  prRefCheckoutMismatch('https://github.com/other/repo/issues/2188', ''),
  'PR URL targets other/repo#2188; this checkout is (unknown)',
);

{
  const add = leaseLabelApiArgs(2188, 'add');
  assert.deepEqual(add, [
    'api',
    '--method',
    'POST',
    'repos/{owner}/{repo}/issues/2188/labels',
    '-f',
    'labels[]=merge-lease',
  ]);
  assert.equal(add.includes('edit'), false);
}

{
  const remove = leaseLabelApiArgs('2303', 'remove');
  assert.equal(remove[0], 'api');
  assert.equal(remove[2], 'DELETE');
  assert.equal(
    remove[3],
    'repos/{owner}/{repo}/issues/2303/labels/merge-lease',
  );
}

assert.equal(
  isLabelAlreadyAbsent('gh: Label does not exist (HTTP 404)\n', ''),
  true,
);
assert.equal(
  isLabelAlreadyAbsent('', '{"message":"Not Found","status":"404"}'),
  false,
);
assert.throws(() => leaseLabelApiArgs('https://github.com/x/y/pull/1', 'add'));
assert.throws(() => leaseLabelApiArgs(1, 'rename'));

// Scheme-less foreign refs must be refused too (#2188 follow-up).
for (const ref of [
  'github.com/other/repo/pull/123',
  'www.github.com/other/repo/pull/123',
  'other/repo/pull/123',
  'https://github.com/other/repo/pull/123/',
]) {
  assert.notEqual(
    prRefCheckoutMismatch(ref, CHECKOUT),
    null,
    `foreign ref must be refused: ${ref}`,
  );
}
assert.equal(
  prRefCheckoutMismatch('github.com/AgathaTrack/AgathaTrack/pull/2303', CHECKOUT),
  null,
);
assert.deepEqual(parsePrUrlRepo('github.com/o/r/issues/7'), {
  owner: 'o',
  repo: 'r',
  number: '7',
});
assert.equal(parsePrUrlRepo('cursor/some-head'), null);
assert.equal(parsePrUrlRepo('2303'), null);

// main() with a fake gh on PATH: a foreign ref must exit 3 before any label call
// (no label mutation), and a same-repo ref must reach the labels API. The checkout is read over
// REST (`gh api repos/{owner}/{repo}`), never `gh repo view` (GraphQL).
{
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'babysit-fake-gh-'));
  const log = path.join(dir, 'gh.log');
  fs.writeFileSync(
    path.join(dir, 'gh'),
    [
      '#!/bin/sh',
      `echo "$@" >> "${log}"`,
      'if [ "$1" = repo ]; then echo "gh: GitHub GraphQL is not available from Claude Code sessions" >&2; exit 1; fi',
      'if [ "$1" = api ] && [ "$2" = "repos/{owner}/{repo}" ]; then echo \'{"full_name":"AgathaTrack/AgathaTrack"}\'; exit 0; fi',
      'exit 0',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  const script = path.join(__dirname, 'babysit_merge_preflight.mjs');
  const run = (ref) =>
    spawnSync(process.execPath, [script, '--release', '--pr', ref], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}` },
    });
  const calls = () =>
    fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [];

  for (const ref of [
    'github.com/other/repo/pull/123',
    'https://github.com/other/repo/pull/123',
  ]) {
    fs.rmSync(log, { force: true });
    const result = run(ref);
    assert.equal(result.status, 3, `foreign ref must exit 3: ${ref}\n${result.stderr}`);
    assert.equal(
      calls().some((line) => line.startsWith('api ') && line.includes('/labels')),
      false,
      `foreign ref must not reach the labels API: ${ref}`,
    );
  }

  fs.rmSync(log, { force: true });
  const same = run('github.com/AgathaTrack/AgathaTrack/pull/5');
  assert.equal(same.status, 0, `same-repo ref must release: ${same.stderr}`);
  assert.ok(
    calls().includes(
      'api --method DELETE repos/{owner}/{repo}/issues/5/labels/merge-lease',
    ),
    `same-repo ref must DELETE the lease label on #5; calls=${calls()}`,
  );
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('babysit_merge_preflight.test.js: ok');
