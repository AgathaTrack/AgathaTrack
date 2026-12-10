'use strict';

/**
 * Window, PR-counting and comparison tests for the weekly agent usage report (issue #2904).
 * Synthetic data only, no network. Run: node --test scripts/lib/agent_usage_report_window.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const lib = require('./agent_usage_report_lib.js');
const { fetchPullRequests, prItemsFrom, analysePullRequests } = require('./agent_usage_pr_analysis.js');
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
const OUTSIDE = [['2026-11-25T23:59:59Z', 'z', 1000], ['2026-12-03T00:00:00Z', 'z', 2000]];

const pr = (number, created, merged, state = 'closed', title = `PR ${number}`) => ({
  number, title, state, created_at: created, pull_request: { merged_at: merged },
});

test('daily totals are identical for chronological, reversed and shuffled rows, and reconcile to the total', () => {
  const orders = [EVENTS, [...EVENTS].reverse(), [EVENTS[2], EVENTS[0], EVENTS[3], EVENTS[1]]];
  const reports = orders.map((e) => lib.buildReport({ csvText: csvOf(e), ...WINDOW }));
  const days = reports[0].usage.days;
  assert.deepEqual(days.map((d) => d.day), ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  assert.deepEqual(days.map((d) => d.tokens), [150, 0, 200, 0, 0, 0, 400]);
  for (const r of reports) {
    assert.deepEqual(r.usage.days, days);
    assert.equal(days.reduce((a, d) => a + d.tokens, 0), r.usage.totals.tokens);
    assert.equal(r.usage.totals.spanDays, 7);
  }
});

test('zero-usage days at the window edges still get rows', () => {
  const r = lib.buildReport({ csvText: csvOf([EVENTS[2]]), from: '2026-11-27', to: '2026-11-29' });
  assert.deepEqual(r.usage.days.map((d) => [d.day, d.tokens]), [['2026-11-27', 0], ['2026-11-28', 200], ['2026-11-29', 0]]);
});

test('window boundaries are inclusive UTC days and events outside are ignored', () => {
  const r = lib.buildReport({ csvText: csvOf([...EVENTS, ...OUTSIDE]), ...WINDOW });
  assert.equal(r.usage.totals.tokens, 750);
  assert.equal(r.source.eventsInWindow, 4);
  assert.equal(r.source.eventsOutsideWindow, 2);
  assert.deepEqual(r.window, { ...WINDOW, provenance: 'explicit' });
});

test('without --from/--to the window is the CSV min..max UTC day and is labelled inferred', () => {
  const r = lib.buildReport({ csvText: csvOf(EVENTS) });
  assert.deepEqual(r.window, { ...WINDOW, provenance: 'inferred' });
  assert.match(renderMarkdown(r), /window inferred from the CSV/);
});

test('invalid, reversed or lone dates are rejected', () => {
  const csvText = csvOf(EVENTS);
  assert.throws(() => lib.buildReport({ csvText, from: '2026-11-26' }), /given together/);
  assert.throws(() => lib.buildReport({ csvText, to: '2026-11-26' }), /given together/);
  assert.throws(() => lib.buildReport({ csvText, from: '2026-02-30', to: '2026-03-01' }), /--from must be a real calendar date/);
  assert.throws(() => lib.buildReport({ csvText, from: '26-11-26', to: '2026-12-01' }), /--from must be/);
  assert.throws(() => lib.buildReport({ csvText, from: '2026-11-26', to: 'soon' }), /--to must be/);
  assert.throws(() => lib.buildReport({ csvText, from: '2026-12-02', to: '2026-11-26' }), /after --to/);
  assert.throws(() => cli.parseArgs(['--csv', 'a.csv', '--to', '2026-11-26']), /given together/);
});

test('a window with no usage says so and produces no baseline', () => {
  const r = lib.buildReport({ csvText: csvOf(EVENTS), from: '2027-01-01', to: '2027-01-07' });
  assert.equal(r.noUsage, true);
  assert.equal(r.summary, null);
  const md = renderMarkdown(r);
  assert.match(md, /No usage events in this window/);
  assert.ok(!md.includes('## 9. Baseline'));
});

test('CLI writes no JSON baseline for an empty window', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-empty-'));
  try {
    const csv = path.join(dir, 'u.csv');
    fs.writeFileSync(csv, csvOf(EVENTS));
    const json = path.join(dir, 'r.json');
    let out = '';
    cli.main(['--csv', csv, '--from', '2027-01-01', '--to', '2027-01-07', '--json', json], { stdout: { write: (s) => { out += s; } } });
    assert.match(out, /No usage events/);
    assert.ok(!fs.existsSync(json));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ PR counting

const PRS = [
  pr(1, '2026-11-20T10:00:00Z', '2026-11-27T10:00:00Z', 'closed', 'Fix pet tile'), // opened before, merged inside
  pr(2, '2026-12-01T10:00:00Z', '2026-12-03T00:00:00Z', 'closed', 'Add weight chart'), // opened inside, merged after
  pr(3, '2026-11-28T10:00:00Z', null, 'closed', 'Abandoned idea'), // closed unmerged
  pr(4, '2026-11-29T10:00:00Z', '2026-11-29T12:00:00Z', 'closed', 'Pipeline gate fix'), // opened and merged inside
  pr(5, '2026-12-02T23:59:59Z', null, 'open', 'Still open'),
];
const analyse = (items, tokens = 900, window = WINDOW) => analysePullRequests(items, { ...window, totalTokens: tokens });

test('opened counts createdAt, merged counts mergedAt, after-window merges are excluded', () => {
  const a = analyse(PRS);
  assert.equal(a.opened, 4); // 2, 3, 4, 5
  assert.equal(a.merged, 2); // 1 and 4
  assert.equal(a.mergedOpenedEarlier, 1);
  assert.equal(a.closedUnmerged, 1);
  assert.equal(a.open, 1);
  assert.equal(a.tokensPerMergedPr, 450);
  const cats = Object.fromEntries(a.categories.map((c) => [c.category, [c.opened, c.merged]]));
  assert.deepEqual(cats, { product: [3, 1], 'agent-pipeline-infra': [1, 1], sync: [0, 0], deps: [0, 0] });
});

test('a later merge leaves the earlier window unchanged', () => {
  const before = analyse([pr(7, '2026-11-30T10:00:00Z', null, 'open')]);
  const after = analyse([pr(7, '2026-11-30T10:00:00Z', '2026-12-09T10:00:00Z', 'closed')]);
  assert.equal(after.merged, before.merged);
  assert.equal(after.tokensPerMergedPr, before.tokensPerMergedPr);
  assert.equal(after.tokensPerMergedPr, null);
});

test('tokens per merged PR is n/a with no merges and without PR data', () => {
  assert.equal(analyse([PRS[2]]).tokensPerMergedPr, null);
  const noPrs = lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW });
  assert.equal(noPrs.summary.tokensPerMergedPr, null);
  assert.match(renderMarkdown(noPrs), /Not included/);
});

test('a PR in both searches is counted once', () => {
  const a = analyse([PRS[3], PRS[3], PRS[0]]);
  assert.equal(a.opened, 1);
  assert.equal(a.merged, 2);
});

test('near-duplicate titles use the opened set only', () => {
  const items = [
    pr(1, '2026-11-20T10:00:00Z', '2026-11-27T10:00:00Z', 'closed', 'Sync main into integration'),
    pr(2, '2026-11-27T10:00:00Z', '2026-11-27T11:00:00Z', 'closed', 'Sync main into integration (2nd)'),
    pr(3, '2026-11-20T10:00:00Z', '2026-11-28T11:00:00Z', 'closed', 'Sync main into integration (3rd)'),
  ];
  const a = analyse(items);
  assert.equal(a.nearDuplicates.length, 0, 'only PR 2 was opened in the window');
});

test('incomplete PR input is rejected: missing merge field, truncated or incomplete envelope', () => {
  const noMerged = { number: 9, title: 't', state: 'closed', created_at: '2026-11-27T10:00:00Z' };
  assert.throws(() => analyse([noMerged]), /#9: merge date field missing/);
  // explicit null is "not merged" and is accepted; a flat camelCase item works too
  assert.equal(analyse([{ ...noMerged, mergedAt: null }]).opened, 1);
  assert.throws(() => prItemsFrom({ total_count: 3, items: [PRS[0]] }), /truncated, 1 of 3/);
  assert.throws(() => prItemsFrom({ incomplete_results: true, total_count: 1, items: [PRS[0]] }), /incomplete/);
  assert.throws(() => prItemsFrom({ opened: [] }), /both "opened" and "merged"/);
  assert.throws(() => prItemsFrom({ foo: 1 }), /array of PRs/);
  assert.throws(() => analyse([{ ...PRS[0], created_at: undefined }]), /created date/);
  assert.throws(() => analyse([PRS[0], { ...PRS[0], pull_request: { merged_at: '2026-11-28T00:00:00Z' } }]), /different merge dates/);
});

// ------------------------------------- coverage counts distinct PRs (AAT on #2967)

test('offline: duplicate rows do not satisfy total_count (AAT repro: merged total 2, one PR twice)', () => {
  assert.throws(
    () => prItemsFrom({ opened: [], merged: { total_count: 2, items: [PRS[0], PRS[0]] } }),
    /"merged": truncated, 1 of 2 PRs present/,
  );
});

test('offline: the documented input forms are all accepted without total_count, top level and per group', () => {
  assert.equal(prItemsFrom(PRS).items.length, PRS.length);
  assert.equal(prItemsFrom({ items: PRS }).items.length, PRS.length);
  assert.equal(prItemsFrom({ opened: PRS, merged: { items: [PRS[0]] } }).items.length, PRS.length + 1);
});

test('offline: a present total_count must be a non-negative safe integer and match the distinct PRs exactly', () => {
  for (const bad of [-1, 1.5, '2', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => prItemsFrom({ items: [PRS[0]], total_count: bad }), /total_count must be a non-negative integer/, String(bad));
  }
  assert.throws(() => prItemsFrom({ items: [PRS[0], PRS[1]], total_count: 1 }), /2 distinct PRs present but total_count is 1/);
  // duplicate rows are kept for validation but do not inflate coverage
  assert.equal(prItemsFrom({ items: [PRS[0], PRS[0]], total_count: 1 }).items.length, 2);
});

test('offline: a PR in both groups counts once per group and is not a duplicate', () => {
  const both = PRS[3]; // opened and merged inside the window
  const offline = prItemsFrom({ opened: { total_count: 1, items: [both] }, merged: { total_count: 1, items: [both] } });
  const a = analyse(offline.items);
  assert.equal(a.opened, 1);
  assert.equal(a.merged, 1);
});

test('offline: an exact count does not hide conflicting duplicate merge dates', () => {
  const later = { ...PRS[0], pull_request: { merged_at: '2026-11-30T00:00:00Z' } };
  const offline = prItemsFrom({ opened: [], merged: { total_count: 1, items: [PRS[0], later] } });
  assert.equal(offline.items.length, 2, 'raw rows reach validation');
  assert.throws(() => analyse(offline.items), /different merge dates/);
});

// ------------------------------------------------- fetched vs offline agree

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

test('fetched and offline inputs agree for the same complete data, across pages', () => {
  const run = fakeGh(GROUPS, { perPage: 2 });
  const fetched = fetchPullRequests({ ...WINDOW, run, perPage: 2 });
  const csvText = csvOf(EVENTS);
  const viaFetch = lib.buildReport({ csvText, ...WINDOW, prItems: fetched.items, prShape: 'two-groups' });
  const offline = prItemsFrom({ opened: { total_count: GROUPS.opened.length, items: GROUPS.opened }, merged: GROUPS.merged });
  const viaFile = lib.buildReport({ csvText, ...WINDOW, prItems: offline.items, prShape: offline.shape });
  assert.deepEqual(viaFetch.pullRequests, viaFile.pullRequests);
  assert.equal(viaFetch.summary.prsMerged, 2);
  const injected = lib.fetchPrInputs({ csvText, ...WINDOW, run: fakeGh(GROUPS) });
  assert.equal(injected.prFetch.merged.fetched, 2);
  assert.equal(injected.prFetch.opened.totalCount, 4);
});

test('fetching rejects incomplete and over-cap searches with an actionable error', () => {
  assert.throws(() => fetchPullRequests({ ...WINDOW, run: fakeGh(GROUPS, { incomplete: true }) }), /incomplete/);
  const huge = () => JSON.stringify({ total_count: 1500, items: Array.from({ length: 100 }, (_, i) => ({ number: i })) });
  assert.throws(() => fetchPullRequests({ ...WINDOW, run: huge }), /only 1000 can be fetched.*shorter window/);
});

// ------------------------------------------- live pagination counts distinct PRs

/** Runner for the merged search only: `pages[n]` is the JSON body of page n+1; opened search is empty. */
function pagedMerged(pages) {
  return (args) => {
    const q = args.find((a) => a.startsWith('q='));
    if (!q.includes('merged:')) return JSON.stringify({ total_count: 0, items: [] });
    return JSON.stringify(pages[Number(args.find((a) => a.startsWith('page=')).slice(5)) - 1]);
  };
}
const numbered = (n) => pr(n, '2026-11-27T10:00:00Z', '2026-11-27T12:00:00Z', 'closed', `PR ${n}`);

test('live: 101 results with a repeated row on page 2 fail (AAT repro), with no partial success', () => {
  const page1 = { total_count: 101, incomplete_results: false, items: Array.from({ length: 100 }, (_, i) => numbered(i + 1)) };
  const page2 = { total_count: 101, incomplete_results: false, items: [numbered(1)] };
  assert.throws(() => fetchPullRequests({ ...WINDOW, run: pagedMerged([page1, page2]) }), /merged: search matched 101 PRs but only 100 distinct/);
});

test('live: a full overlapping page followed by a page with the missing PR succeeds and reports duplicate rows', () => {
  const A = numbered(1);
  const B = numbered(2);
  const C = numbered(3);
  const pages = [
    { total_count: 3, items: [A, B] },
    { total_count: 3, items: [A, B] }, // full page, all overlap: coverage still short
    { total_count: 3, items: [C] },    // short final page supplies the missing PR
  ];
  const fetched = fetchPullRequests({ ...WINDOW, run: pagedMerged(pages), perPage: 2 });
  assert.equal(fetched.merged.totalCount, 3);
  assert.equal(fetched.merged.distinct, 3);
  assert.equal(fetched.merged.duplicateRows, 2);
  assert.equal(fetched.merged.items.length, 5, 'raw rows are returned for validation');
  assert.equal(analyse(fetched.items).merged, 3);
});

test('live: a total that changes between pages fails, even when the later page count looks satisfied', () => {
  const pages = [
    { total_count: 3, items: [numbered(1), numbered(2)] },
    { total_count: 2, items: [numbered(3)] }, // 3 distinct now >= 2, but the total moved
  ];
  assert.throws(() => fetchPullRequests({ ...WINDOW, run: pagedMerged(pages), perPage: 2 }), /total changed from 3 to 2 while paging/);
});

test('live: total_count is required on every page', () => {
  assert.throws(
    () => fetchPullRequests({ ...WINDOW, run: pagedMerged([{ items: [numbered(1)] }]) }),
    /merged: search page 1 has no valid total_count/,
  );
  const pages = [
    { total_count: 3, items: [numbered(1), numbered(2)] }, // full page, coverage still short, so page 2 is requested
    { items: [numbered(3)] },
  ];
  assert.throws(() => fetchPullRequests({ ...WINDOW, run: pagedMerged(pages), perPage: 2 }), /page 2 has no valid total_count/);
});

test('live: an unchanged total with conflicting duplicate merge dates still fails at analysis', () => {
  const later = { ...numbered(1), pull_request: { merged_at: '2026-11-30T00:00:00Z' } };
  const fetched = fetchPullRequests({ ...WINDOW, run: pagedMerged([{ total_count: 1, items: [numbered(1), later] }]) });
  assert.equal(fetched.merged.distinct, 1);
  assert.throws(() => analyse(fetched.items), /different merge dates/);
});

test('live: the JSON provenance reports distinct PRs and duplicate rows per search', () => {
  const dup = numbered(1);
  const injected = lib.fetchPrInputs({ csvText: csvOf(EVENTS), ...WINDOW, run: pagedMerged([{ total_count: 1, items: [dup, dup] }]) });
  assert.equal(injected.prFetch.merged.totalCount, 1);
  assert.equal(injected.prFetch.merged.fetched, 1);
  assert.equal(injected.prFetch.merged.duplicateRows, 1);
  assert.equal(injected.prFetch.opened.duplicateRows, 0);
});

// ------------------------------------------------------- JSON provenance and comparison

const mk = (from, to, events) => lib.buildReport({ csvText: csvOf(events), from, to, previousName: 'prev.json' });
const week1 = () => mk('2026-11-19', '2026-11-25', [['2026-11-20T10:00:00Z', 'a', 100]]);
const week2 = (previous) => lib.buildReport({ csvText: csvOf(EVENTS), ...WINDOW, previous, previousName: 'prev.json' });

test('JSON records the window, its provenance and the metric version', () => {
  const j = JSON.parse(JSON.stringify(week1()));
  assert.deepEqual(j.window, { from: '2026-11-19', to: '2026-11-25', provenance: 'explicit' });
  assert.equal(j.schema, 'agent-usage-report/v2');
  assert.equal(j.metricsVersion, lib.METRICS_VERSION);
});

test('comparable prior reports get numeric deltas', () => {
  const r = week2(JSON.parse(JSON.stringify(week1())));
  assert.equal(r.previous.available, true);
  assert.equal(r.previous.deltas.tokens.delta, 650);
  assert.equal(r.previous.deltas.tokens.pctChange, 6.5);
  assert.equal(r.previous.deltas.prsMerged.delta, null);
  const md = renderMarkdown(r);
  assert.match(md, /Compared with: prev\.json \(2026-11-19 to 2026-11-25\)/);
  assert.match(md, /\| Metric \| This window \| Previous \| Delta \|/);
});

function unavailable(previous, pattern) {
  const r = week2(previous);
  assert.equal(r.previous.available, false);
  assert.equal(r.previous.deltas, null);
  assert.ok(r.previous.reasons.some((x) => pattern.test(x)), r.previous.reasons.join('|'));
  assert.match(renderMarkdown(r), /Comparison with prev\.json unavailable/);
}

test('legacy and incompatible previous reports are explained, not compared', () => {
  const prev = () => JSON.parse(JSON.stringify(week1()));
  unavailable({ summary: { events: 1, tokens: 1 } }, /legacy or unrecognised/);
  unavailable({ schema: 'agent-usage-report/v1', summary: { events: 1 } }, /legacy or unrecognised/);
  unavailable({ ...prev(), metricsVersion: 1 }, /metric definitions differ/);
  unavailable({ ...prev(), summary: null }, /no baseline summary/);
  unavailable({ ...prev(), window: undefined }, /no recorded window/);
});

test('mismatched, overlapping or inferred windows are explained, not compared', () => {
  const prev = (from, to, ev1 = [['2026-11-20T10:00:00Z', 'a', 100]]) => JSON.parse(JSON.stringify(mk(from, to, ev1)));
  unavailable(prev('2026-11-19', '2026-11-24'), /window lengths differ/);
  unavailable(prev('2026-11-27', '2026-12-03', [['2026-11-28T10:00:00Z', 'a', 1]]), /windows overlap/);
  const inferred = JSON.parse(JSON.stringify(lib.buildReport({ csvText: csvOf([['2026-11-20T10:00:00Z', 'a', 100]]) })));
  unavailable(inferred, /previous window was inferred/);
  const current = lib.buildReport({ csvText: csvOf(EVENTS), previous: prev('2026-11-19', '2026-11-25'), previousName: 'p.json' });
  assert.ok(current.previous.reasons.some((x) => /current window was inferred/.test(x)));
});

// ------------------------------------------------------------------ CLI

test('CLI: CSV-only run, offline two-group PRs and the window reach Markdown and JSON', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-cli-'));
  try {
    const csv = path.join(dir, 'u.csv');
    const prs = path.join(dir, 'p.json');
    fs.writeFileSync(csv, csvOf([...EVENTS, ...OUTSIDE]));
    fs.writeFileSync(prs, JSON.stringify({ opened: GROUPS.opened, merged: GROUPS.merged }));
    const base = ['--csv', csv, '--from', WINDOW.from, '--to', WINDOW.to];
    let csvOnly = '';
    cli.main(base, { stdout: { write: (s) => { csvOnly += s; } } });
    assert.match(csvOnly, /explicit window/);
    assert.match(csvOnly, /Not included/);
    const out = path.join(dir, 'r.md');
    cli.main([...base, '--prs', prs, '--out', out], { stdout: { write: () => {} } });
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'r.json'), 'utf8'));
    assert.equal(json.window.provenance, 'explicit');
    assert.equal(json.summary.tokens, 750);
    assert.equal(json.summary.prsMerged, 2);
    assert.equal(json.usage.days.length, 7);
    assert.ok(json.usage.fast && json.usage.models);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: a PR coverage failure writes neither the Markdown nor the JSON baseline', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-cli-'));
  try {
    const csv = path.join(dir, 'u.csv');
    const prs = path.join(dir, 'p.json');
    const out = path.join(dir, 'r.md');
    fs.writeFileSync(csv, csvOf(EVENTS));
    fs.writeFileSync(prs, JSON.stringify({ opened: [], merged: { total_count: 2, items: [PRS[0], PRS[0]] } }));
    const base = ['--csv', csv, '--from', WINDOW.from, '--to', WINDOW.to];
    assert.throws(() => cli.main([...base, '--prs', prs, '--out', out], { stdout: { write: () => {} } }), /"merged": truncated, 1 of 2/);
    assert.equal(fs.existsSync(out), false, 'no Markdown written');
    assert.equal(fs.existsSync(path.join(dir, 'r.json')), false, 'no JSON baseline written');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Markdown cells escape backslashes before pipes', () => {
  const title = String.raw`Fix a\|b path`;
  const r = lib.buildReport({
    csvText: csvOf(EVENTS), ...WINDOW,
    prItems: [pr(1, '2026-11-27T10:00:00Z', null, 'closed', title), pr(2, '2026-11-27T11:00:00Z', null, 'closed', `${title} (#3)`)],
  });
  assert.ok(renderMarkdown(r).includes(String.raw`Fix a\\\|b path`));
});

test('header-only export: explicit window reports no usage, inferred window fails clearly', () => {
  const csvText = `${HEADER}\n`;
  const r = lib.buildReport({ csvText, ...WINDOW });
  assert.equal(r.noUsage, true);
  assert.equal(r.source.csvDays, null);
  assert.match(renderMarkdown(r), /No usage events in this window/);
  assert.throws(() => lib.buildReport({ csvText }), /no usage rows.*--from and --to/);
});

test('impossible calendar dates in the CSV are rejected, not rolled over', () => {
  assert.throws(() => lib.buildReport({ csvText: csvOf([['2026-02-30T10:00:00Z', 'a', 1]]) }), /row 2: impossible calendar date/);
});

test('concurrency counts every hour of the window, so a quiet week has a low median', () => {
  const r = lib.buildReport({ csvText: csvOf([EVENTS[0]]), ...WINDOW });
  assert.equal(r.usage.concurrency.hours, 7 * 24);
  assert.equal(r.usage.concurrency.medianAllHours, 0);
  assert.equal(r.usage.concurrency.maxAgents, 1);
});
