'use strict';

/**
 * PR comparison and group-membership tests for the weekly agent usage report (issue #2904, review of #2972).
 * Synthetic data only, no network. Run: node --test scripts/lib/agent_usage_report_comparison.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const lib = require('./agent_usage_report_lib.js');
const { prItemsFrom } = require('./agent_usage_pr_analysis.js');
const { renderMarkdown } = require('./agent_usage_report_render.js');
const cli = require('../agent_usage_report.js');

const HEADER = 'Date,Cloud Agent ID,Automation ID,Kind,Model,Max Mode,Input (w/ Cache Write),Input (w/o Cache Write),Cache Read,Output Tokens,Total Tokens,Cost';
const ev = (date, agent, total) => `${date},${agent},,Included,composer-2.5,No,0,0,${total},0,${total},Included`;
const csvOf = (events) => `${HEADER}\n${events.map((e) => ev(...e)).join('\n')}\n`;

// 2026-11-26..12-02 window: events on 11-26, 11-28 and 12-02; 11-27, 11-29..12-01 are zero days.
const EVENTS = [
  ['2026-11-26T08:00:00Z', 'a', 100],
  ['2026-11-26T23:59:59Z', 'a', 50],
  ['2026-11-28T10:00:00Z', 'b', 200],
  ['2026-12-02T23:59:59Z', 'b', 400],
];
const WINDOW = { from: '2026-11-26', to: '2026-12-02' };

const pr = (number, created, merged, state = 'closed', title = `PR ${number}`) => ({
  number, title, state, created_at: created, pull_request: { merged_at: merged },
});

const PRS = [
  pr(1, '2026-11-20T10:00:00Z', '2026-11-27T10:00:00Z', 'closed', 'Fix pet tile'), // opened before, merged inside
  pr(2, '2026-12-01T10:00:00Z', '2026-12-03T00:00:00Z', 'closed', 'Add weight chart'), // opened inside, merged after
  pr(3, '2026-11-28T10:00:00Z', null, 'closed', 'Abandoned idea'), // closed unmerged
  pr(4, '2026-11-29T10:00:00Z', '2026-11-29T12:00:00Z', 'closed', 'Pipeline gate fix'), // opened and merged inside
  pr(5, '2026-12-02T23:59:59Z', null, 'open', 'Still open'),
];

function fakeGh(groups, { perPage = 100, incomplete = false } = {}) {
  return (args) => {
    const q = args.find((a) => a.startsWith('q='));
    const page = Number(args.find((a) => a.startsWith('page=')).slice(5));
    const all = q.includes('merged:') ? groups.merged : groups.opened;
    return JSON.stringify({
      total_count: all.length,
      incomplete_results: incomplete,
      items: all.slice((page - 1) * perPage, page * perPage),
    });
  };
}

const GROUPS = {
  opened: PRS.filter((p) => ['2026-11-28', '2026-11-29', '2026-12-01', '2026-12-02'].includes(p.created_at.slice(0, 10))),
  merged: [PRS[0], PRS[3]],
};

// ------------------------------------------ PR comparison and group membership (review of #2972)

const { PR_COVERAGE_VERSION } = require('./agent_usage_pr_analysis.js');
const withPrs = (items, extra = {}) => lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, prItems: items, prShape: 'single-list', ...extra });
const baselineOf = (report) => JSON.parse(JSON.stringify(report));
const priorWeek = (prItems) => baselineOf(lib.buildReport({
  csvText: csvOf([['2026-11-20T10:00:00Z', 'a', 100]]), from: '2026-11-19', to: '2026-11-25', prItems, prShape: 'single-list', previousName: 'prev.json',
}));

test('the PR coverage version is recorded in the baseline JSON', () => {
  assert.equal(baselineOf(withPrs(PRS)).pullRequests.coverageVersion, PR_COVERAGE_VERSION);
});

test('a baseline from before the coverage fix keeps usage deltas but suppresses PR deltas', () => {
  const legacy = priorWeek(PRS);
  delete legacy.pullRequests.coverageVersion;
  const r = withPrs(PRS, { previous: legacy, previousName: 'prev.json' });
  assert.equal(r.previous.available, true);
  assert.equal(r.previous.deltas.tokens.delta, 650);
  assert.equal(r.previous.deltas.prsMerged.delta, null);
  assert.equal(r.previous.deltas.prsMerged.previous, null, 'the pre-fix PR count is not shown as a comparison value');
  assert.equal(r.previous.deltas.tokensPerMergedPr.delta, null);
  assert.match(r.previous.prReasons[0], /before the PR coverage fix/);
  assert.match(renderMarkdown(r), /\*\*PR figures not compared\*\*/);
});

test('a regenerated baseline with the current coverage version gives numeric PR deltas', () => {
  const r = withPrs(PRS, { previous: priorWeek(PRS), previousName: 'prev.json' });
  assert.deepEqual(r.previous.prReasons, []);
  assert.equal(typeof r.previous.deltas.prsMerged.delta, 'number');
  assert.doesNotMatch(renderMarkdown(r), /PR figures not compared/);
});

test('a previous baseline without PR data compares usage only and says why PR figures are missing', () => {
  const prev = baselineOf(lib.buildReport({ csvText: csvOf([['2026-11-20T10:00:00Z', 'a', 100]]), from: '2026-11-19', to: '2026-11-25' }));
  const r = withPrs(PRS, { previous: prev, previousName: 'prev.json' });
  assert.equal(r.previous.available, true);
  assert.equal(r.previous.deltas.tokens.delta, 650);
  assert.equal(r.previous.deltas.prsMerged.delta, null);
  assert.match(r.previous.prReasons[0], /no PR data/);
});

test('two-group input: a merged PR outside the window is rejected, not silently dropped', () => {
  const offline = prItemsFrom({ opened: [], merged: { total_count: 2, items: [PRS[0], PRS[1]] } }); // PR 2 merged 2026-12-03
  assert.throws(
    () => lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, prItems: offline.items, prShape: offline.shape, prGroups: offline.groups }),
    /"merged": #2 was merged 2026-12-03T00:00:00Z, outside the window/,
  );
});

test('two-group input: an opened PR created outside the window is rejected', () => {
  const offline = prItemsFrom({ opened: { total_count: 1, items: [PRS[0]] }, merged: [] }); // PR 1 created 2026-11-20
  assert.throws(
    () => lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, prItems: offline.items, prShape: offline.shape, prGroups: offline.groups }),
    /"opened": #1 was created 2026-11-20T10:00:00Z, outside the window/,
  );
});

test('two-group input: a PR listed as merged that is not merged is rejected', () => {
  const open = pr(6, '2026-11-28T10:00:00Z', null, 'open', 'Still open');
  const offline = prItemsFrom({ opened: [], merged: [open] });
  assert.throws(
    () => lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, prItems: offline.items, prShape: offline.shape, prGroups: offline.groups }),
    /"merged": #6 is not merged, outside the window/,
  );
});

test('single-list input still accepts PRs outside the window; they are filtered out', () => {
  assert.equal(withPrs(PRS).summary.prsMerged, 2);
});

test('fetched groups pass membership when every row is inside the window', () => {
  const csvText = csvOf(EVENTS);
  const injected = lib.fetchPrInputs({ csvText, ...WINDOW, run: fakeGh(GROUPS) });
  const r = lib.buildReport({ csvText, ...WINDOW, prItems: injected.prItems, prShape: injected.prShape, prGroups: injected.prGroups });
  assert.equal(r.summary.prsMerged, 2);
});

test('CLI: an offline group PR outside the window writes neither output file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-cli-'));
  try {
    const csv = path.join(dir, 'u.csv');
    const prs = path.join(dir, 'p.json');
    const out = path.join(dir, 'r.md');
    fs.writeFileSync(csv, csvOf(EVENTS));
    fs.writeFileSync(prs, JSON.stringify({ opened: [], merged: { total_count: 2, items: [PRS[0], PRS[1]] } }));
    assert.throws(
      () => cli.main(['--csv', csv, '--from', WINDOW.from, '--to', WINDOW.to, '--prs', prs, '--out', out], { stdout: { write: () => {} } }),
      /"merged": #2 was merged/,
    );
    assert.equal(fs.existsSync(out), false);
    assert.equal(fs.existsSync(path.join(dir, 'r.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------- conflicting dates for the same PR across groups (review of #2972)

const sameMerge = '2026-11-29T00:00:00Z';
const asOpened = pr(1, '2026-11-27T10:00:00Z', null, 'open', 'Dup PR');
const asMergedConflicting = pr(1, '2026-11-20T10:00:00Z', sameMerge, 'closed', 'Dup PR'); // created outside the window

test('the same PR in both groups with different creation dates is rejected at analysis', () => {
  const offline = prItemsFrom({ opened: { total_count: 1, items: [asOpened] }, merged: { total_count: 1, items: [asMergedConflicting] } });
  assert.throws(
    () => lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, prItems: offline.items, prShape: offline.shape, prGroups: offline.groups }),
    /#1: appears twice with different created dates/,
  );
});

test('CLI: conflicting creation dates for one PR across groups write neither output file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-cli-'));
  try {
    const csv = path.join(dir, 'u.csv');
    const prs = path.join(dir, 'p.json');
    const out = path.join(dir, 'r.md');
    fs.writeFileSync(csv, csvOf(EVENTS));
    fs.writeFileSync(prs, JSON.stringify({ opened: { total_count: 1, items: [asOpened] }, merged: { total_count: 1, items: [asMergedConflicting] } }));
    assert.throws(
      () => cli.main(['--csv', csv, '--from', WINDOW.from, '--to', WINDOW.to, '--prs', prs, '--out', out], { stdout: { write: () => {} } }),
      /#1: appears twice with different created dates/,
    );
    assert.equal(fs.existsSync(out), false, 'no Markdown written');
    assert.equal(fs.existsSync(path.join(dir, 'r.json')), false, 'no JSON baseline written');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the same PR in both groups with the same instant written two ways is accepted and counted once per group', () => {
  const sameInstant = pr(1, '2026-11-27T10:00:00.000Z', sameMerge, 'closed', 'Dup PR');
  const openedMerged = pr(1, '2026-11-27T10:00:00Z', sameMerge, 'closed', 'Dup PR');
  const offline = prItemsFrom({ opened: { total_count: 1, items: [openedMerged] }, merged: { total_count: 1, items: [sameInstant] } });
  const r = lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, prItems: offline.items, prShape: offline.shape, prGroups: offline.groups });
  assert.equal(r.summary.prsOpened, 1);
  assert.equal(r.summary.prsMerged, 1);
});
