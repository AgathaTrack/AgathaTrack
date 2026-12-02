'use strict';

/**
 * Tests for the weekly agent usage report. Synthetic rows only: no real export
 * and no network. Run: node --test scripts/lib/agent_usage_report_lib.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const lib = require('./agent_usage_report_lib.js');
const { parseCsv, normalizeUsageRows } = require('./agent_usage_csv.js');
const { analyseUsage } = require('./agent_usage_analysis.js');
const { categorise, titleTokens, jaccard, analysePullRequests, fetchPullRequests, nearDuplicatePairs } = require('./agent_usage_pr_analysis.js');
const { renderMarkdown } = require('./agent_usage_report_render.js');
const cli = require('../agent_usage_report.js');

const BASE = Date.parse('2026-11-26T00:00:00Z');
const MIN = 60_000;
const at = (minutes) => new Date(BASE + minutes * MIN).toISOString();
const FIXTURES = path.join(__dirname, '..', 'test', 'fixtures', 'agent-usage');

const HEADER = ['Date', 'Cloud Agent ID', 'Automation ID', 'Kind', 'Model', 'Max Mode',
  'Input (w/ Cache Write)', 'Input (w/o Cache Write)', 'Cache Read', 'Output Tokens', 'Total Tokens', 'Cost'];

function quote(value) {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Build a CSV from event objects; `total` defaults to cacheRead + output + inputNoCache. */
function csvOf(events, header = HEADER) {
  const lines = [header.join(',')];
  for (const e of events) {
    const row = {
      Date: e.date ?? at(e.min ?? 0),
      'Cloud Agent ID': e.agent ?? '',
      'Automation ID': '',
      Kind: 'Included',
      Model: e.model ?? 'composer-2.5',
      'Max Mode': e.maxMode ?? 'No',
      'Input (w/ Cache Write)': e.inputCacheWrite ?? 0,
      'Input (w/o Cache Write)': e.inputNoCacheWrite ?? 0,
      'Cache Read': e.cacheRead ?? 0,
      'Output Tokens': e.output ?? 0,
      'Total Tokens': e.total ?? (e.cacheRead ?? 0) + (e.output ?? 0) + (e.inputNoCacheWrite ?? 0),
      Cost: 'Included',
    };
    lines.push(header.map((h) => quote(row[h] ?? '')).join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** Events for one agent at a fixed gap; output is small by default (an idle wake). */
function series(agent, startMin, gapMin, count, extra = {}) {
  return Array.from({ length: count }, (_, i) => ({
    agent, min: startMin + i * gapMin, total: 100_000, cacheRead: 99_000, output: 100, ...extra,
  }));
}

function usageOf(events, options) {
  return analyseUsage(normalizeUsageRows(csvOf(events)), options);
}

const bucket = (usage, key) => usage.buckets.find((b) => b.key === key);

// ---------------------------------------------------------------- CSV parsing

test('parseCsv handles quoted commas, doubled quotes, CRLF, BOM and embedded newlines', () => {
  const records = parseCsv('﻿a,"b, c","say ""hi"""\r\n1,"line\nbreak",3\r\n');
  assert.deepEqual(records, [['a', 'b, c', 'say "hi"'], ['1', 'line\nbreak', '3']]);
});

test('parseCsv drops blank lines and rejects an unterminated quote', () => {
  assert.deepEqual(parseCsv('a,b\n\n\nc,d\n'), [['a', 'b'], ['c', 'd']]);
  assert.throws(() => parseCsv('a,"open\n'), /unterminated quoted field/);
});

test('normalizeUsageRows reads quoted thousands-separated tokens and empty agent IDs', () => {
  const rows = normalizeUsageRows(csvOf([
    { agent: 'bc-1', total: '1,234,567', cacheRead: 1_234_567, output: 0 },
    { agent: '', total: 500, cacheRead: 500 },
  ]));
  assert.equal(rows[0].total, 1_234_567);
  assert.equal(rows[0].agentId, 'bc-1');
  assert.equal(rows[1].agentId, '');
});

test('normalizeUsageRows accepts reordered columns and "YYYY-MM-DD HH:MM UTC" timestamps', () => {
  const header = ['Total Tokens', 'Model', 'Date', 'Cloud Agent ID', 'Output Tokens', 'Cache Read',
    'Input (w/o Cache Write)', 'Input (w/ Cache Write)'];
  const text = `${header.join(',')}\n500,"model, quoted",2026-11-30 00:24 UTC,bc-9,0,500,0,0\n`;
  const [row] = normalizeUsageRows(text);
  assert.equal(row.at, Date.parse('2026-11-30T00:24:00Z'));
  assert.equal(row.model, 'model, quoted');
  assert.equal(row.total, 500);
});

test('normalizeUsageRows fails loudly on a missing column or an unreadable date', () => {
  assert.throws(() => normalizeUsageRows('Date,Model\n2026-11-26T00:00:00Z,x\n'), /total tokens/);
  const bad = csvOf([{ date: 'Nov 26th-ish', total: 1, cacheRead: 1 }]);
  assert.throws(() => normalizeUsageRows(bad), /row 2: unrecognised Date/);
});

// -------------------------------------------------------------- size buckets

test('size buckets: exact 1M, 5M and 10M fall into the upper bucket', () => {
  const totals = [999_999, 1_000_000, 4_999_999, 5_000_000, 9_999_999, 10_000_000];
  const usage = usageOf(totals.map((total, i) => ({ agent: `a${i}`, min: i, total, cacheRead: total })));
  assert.equal(bucket(usage, 'under-1m').events, 1);
  assert.equal(bucket(usage, '1m-5m').events, 2);
  assert.equal(bucket(usage, '5m-10m').events, 2);
  assert.equal(bucket(usage, '10m-plus').events, 1);
  assert.deepEqual(usage.largeEvents.map((e) => e.tokens), [10_000_000]);
});

// --------------------------------------------------------------- timer pollers

test('timer pollers: 10+ idle wakes with median gap 25 to 35 min, edges included', () => {
  const events = [
    ...series('poll-30', 0, 30, 12),
    ...series('fast-5', 0, 5, 12),
    ...series('edge-25', 0, 25, 10),
    ...series('edge-35', 0, 35, 10),
    ...series('edge-36', 0, 36, 10),
    ...series('few-30', 0, 30, 9),
    ...series('busy-30', 0, 30, 12, { output: 5000 }),
    ...series('', 0, 30, 12),
  ];
  const { idleWakes } = usageOf(events);
  assert.deepEqual([...idleWakes.timerPollers].sort(), ['edge-25', 'edge-35', 'poll-30']);
  const row = idleWakes.byAgent.find((a) => a.agentId === 'poll-30');
  assert.equal(row.medianGapMin, 30);
  assert.equal(row.events, 12);
});

test('idle wakes are output under 1,000 tokens; 1,000 exactly is not idle', () => {
  const usage = usageOf([
    { agent: 'x', min: 0, output: 999, total: 10 },
    { agent: 'x', min: 1, output: 1000, total: 10 },
  ]);
  assert.equal(usage.idleWakes.events, 1);
});

// ---------------------------------------------------------------- bursts

test('launch bursts: 4 new agents within 15 min (inclusive edge) is a burst', () => {
  const events = [0, 5, 10, 15].map((min, i) => ({ agent: `new${i}`, min, total: 1000, cacheRead: 1000 }));
  const { bursts } = usageOf(events);
  assert.equal(bursts.length, 1);
  assert.equal(bursts[0].agentCount, 4);
  assert.deepEqual(bursts[0].agents.map((a) => a.agentId), ['new0', 'new1', 'new2', 'new3']);
});

test('launch bursts: three agents, or four spread beyond 15 min, are not a burst', () => {
  const three = [0, 5, 10].map((min, i) => ({ agent: `t${i}`, min, total: 1000, cacheRead: 1000 }));
  const spread = [0, 6, 12, 18].map((min, i) => ({ agent: `s${i}`, min, total: 1000, cacheRead: 1000 }));
  assert.equal(usageOf(three).bursts.length, 0);
  assert.equal(usageOf(spread).bursts.length, 0);
  assert.equal(usageOf([0, 5, 10, 16].map((min, i) => ({ agent: `o${i}`, min, total: 1, cacheRead: 1 }))).bursts.length, 0);
});

test('launch bursts ignore IDE/local rows', () => {
  const ide = [0, 1, 2, 3].map((min) => ({ agent: '', min, total: 1000, cacheRead: 1000 }));
  assert.equal(usageOf(ide).bursts.length, 0);
});

// ------------------------------------------------------------ model flags

test('fast SKU is a hard flag, other models are flagged, composer-2.5 is not', () => {
  const usage = usageOf([
    { agent: 'f1', min: 0, model: 'fast-sku-example', total: 1_000_000, cacheRead: 1_000_000 },
    { agent: 'f2', min: 100, model: 'fast-sku-example', total: 1_000_000, cacheRead: 1_000_000 },
    { agent: 'o', min: 50, model: 'other-model', total: 1000, cacheRead: 1000 },
    { agent: 'c', min: 60, model: 'composer-2.5', total: 1000, cacheRead: 1000 },
  ]);
  const flags = Object.fromEntries(usage.models.map((m) => [m.model, m.flag]));
  assert.deepEqual(flags, { 'fast-sku-example': 'banned-fast', 'other-model': 'non-standard', 'composer-2.5': null });
  assert.equal(usage.fast.events, 2);
  assert.equal(usage.fast.lastAt, at(100));
  const summary = lib.summarise(usage, null);
  assert.equal(summary.flaggedModelEvents, 3);
  assert.equal(summary.fastEvents, 2);
  assert.match(renderMarkdown(lib.buildReport({ csvText: csvOf([{ agent: 'f', model: 'fast-sku-example', total: 5, cacheRead: 5 }]) })), /HARD FLAG: banned fast SKU/);
});

// ------------------------------------------------------------- agents / IDE

test('empty agent ID: counted in totals and as a group, not as a cloud agent', () => {
  const events = [
    { agent: '', min: 0, total: 500, cacheRead: 500 },
    { agent: '', min: 30, total: 700, cacheRead: 700 },
    { agent: 'bc-1', min: 60, total: 1000, cacheRead: 1000 },
    ...series('', 0, 30, 10),
  ];
  const { totals, agents } = usageOf(events);
  assert.equal(totals.cloudAgents, 1);
  assert.equal(totals.groups, 2);
  assert.equal(totals.nonCloudEvents, 12);
  assert.equal(totals.tokens, 500 + 700 + 1000 + 10 * 100_000);
  const ide = agents.find((a) => a.agentId === '');
  assert.equal(ide.isCloudAgent, false);
  assert.equal(ide.label, '(no cloud agent: IDE/local)');
});

test('agents: cumulative share, median gap and models per agent', () => {
  const { agents } = usageOf([
    { agent: 'big', min: 0, total: 900, cacheRead: 900 },
    { agent: 'small', min: 10, total: 100, cacheRead: 100 },
    { agent: 'small', min: 40, total: 100, cacheRead: 100, model: 'other' },
  ]);
  assert.deepEqual(agents.map((a) => a.agentId), ['big', 'small']);
  assert.equal(agents[1].cumulativeShare, 1);
  assert.equal(agents[1].medianGapMin, 30);
  assert.deepEqual(agents[1].models, ['composer-2.5', 'other']);
});

test('concurrency: max and median distinct agents per UTC hour, empty hours counted', () => {
  const usage = usageOf([
    { agent: 'A', min: 0, total: 1, cacheRead: 1 },
    { agent: 'B', min: 10, total: 1, cacheRead: 1 },
    { agent: 'A', min: 65, total: 1, cacheRead: 1 },
    { agent: '', min: 70, total: 1, cacheRead: 1 },
    { agent: 'C', min: 185, total: 1, cacheRead: 1 },
  ]);
  const c = usage.concurrency;
  assert.equal(c.hours, 4);
  assert.equal(c.maxAgents, 2);
  assert.equal(c.maxHour, '2026-11-26T00');
  assert.equal(c.medianAllHours, 1);
  assert.equal(c.medianActiveHours, 1);
  assert.equal(c.activeHours, 3);
});

test('daily totals are zero-filled between the first and last day', () => {
  const usage = usageOf([
    { agent: 'a', min: 0, total: 10, cacheRead: 10 },
    { agent: 'a', min: 24 * 60 * 2, total: 20, cacheRead: 20 },
  ]);
  assert.deepEqual(usage.days.map((d) => [d.day, d.tokens]), [['2026-11-26', 10], ['2026-11-27', 0], ['2026-11-28', 20]]);
});

// --------------------------------------------------------- PR analysis

test('categories are a title-keyword heuristic with a fixed precedence', () => {
  assert.equal(categorise('Sync main into ship-issue integration (2nd pass)'), 'sync');
  assert.equal(categorise('merge commit from main'), 'sync');
  assert.equal(categorise('feat -> integration'), 'sync');
  assert.equal(categorise('Bump foo to 2.0'), 'deps');
  assert.equal(categorise('Pipeline babysit gate'), 'agent-pipeline-infra');
  assert.equal(categorise('Pet tile shows weight'), 'product');
});

test('title normalisation drops "(#123)" and "Refs ..." then punctuation', () => {
  assert.deepEqual([...titleTokens('Add pet weight chart (#150) Refs #140')].sort(), ['add', 'chart', 'pet', 'weight']);
  assert.deepEqual([...titleTokens('Sync main into ship-issue integration (2nd pass)')].sort(),
    ['2nd', 'integration', 'into', 'issue', 'main', 'pass', 'ship', 'sync']);
});

test('near-duplicates: the sync pair and the (#123) pair are flagged, unrelated titles are not', () => {
  const pairs = nearDuplicatePairs([
    { number: 1, title: 'Sync main into ship-issue integration (2nd pass)' },
    { number: 2, title: 'Sync main into ship-issue integration (3rd pass)' },
    { number: 3, title: 'Add pet weight chart (#150) Refs #140' },
    { number: 4, title: 'Add pet weight chart (#151)' },
    { number: 5, title: 'Calendar timezone fix for vets' },
  ]);
  assert.equal(pairs.length, 2);
  const sync = pairs.find((p) => p.a.number === 1);
  assert.equal(sync.b.number, 2);
  // Shared: sync main into ship issue integration pass (7). Union: 9. 7/9 = 0.78.
  assert.ok(Math.abs(sync.similarity - 7 / 9) < 1e-12);
  assert.equal(pairs.find((p) => p.a.number === 3).similarity, 1);
});

test('Jaccard: identical sets are 1, disjoint are 0, empty pair is 0, 0.6 boundary is inclusive', () => {
  assert.equal(jaccard(new Set(['a']), new Set(['a'])), 1);
  assert.equal(jaccard(new Set(['a']), new Set(['b'])), 0);
  assert.equal(jaccard(new Set(), new Set()), 0);
  // 3 shared of 6 in union: 0.5, below the threshold.
  assert.equal(nearDuplicatePairs([
    { number: 1, title: 'a b c d' },
    { number: 2, title: 'a b c e f' },
  ]).length, 0);
  // 3 shared of 5 in union: exactly 0.6, which counts (>=).
  const exact = nearDuplicatePairs([
    { number: 1, title: 'a b c d' },
    { number: 2, title: 'a b c e' },
  ]);
  assert.equal(exact.length, 1);
  assert.equal(exact[0].similarity, 0.6);
});

test('analysePullRequests: outcomes, window filter, tokens per merged PR, categories', () => {
  const items = [
    { number: 1, title: 'Sync main', state: 'closed', created_at: '2026-11-26T08:00:00Z', pull_request: { merged_at: '2026-11-26T09:00:00Z' } },
    { number: 2, title: 'Fix pet tile', state: 'closed', created_at: '2026-11-26T08:00:00Z', pull_request: { merged_at: null } },
    { number: 3, title: 'Bump dep', state: 'open', created_at: '2026-11-27T08:00:00Z', pull_request: { merged_at: null } },
    { number: 4, title: 'Outside window', state: 'closed', created_at: '2026-12-02T08:00:00Z', pull_request: { merged_at: '2026-12-02T09:00:00Z' } },
    { number: 5, title: 'Pipeline gate', state: 'closed', created_at: '2026-11-27T08:00:00Z', pull_request: { merged_at: '2026-11-27T09:00:00Z' } },
  ];
  const pr = analysePullRequests(items, { from: '2026-11-26', to: '2026-11-27', totalTokens: 1000 });
  assert.equal(pr.opened, 4);
  assert.equal(pr.merged, 2);
  assert.equal(pr.closedUnmerged, 1);
  assert.equal(pr.open, 1);
  assert.equal(pr.excludedOutsideWindow, 1);
  assert.equal(pr.tokensPerMergedPr, 500);
  const byName = Object.fromEntries(pr.categories.map((c) => [c.category, [c.opened, c.merged]]));
  assert.deepEqual(byName, { product: [1, 0], 'agent-pipeline-infra': [1, 1], sync: [1, 1], deps: [1, 0] });
});

test('fetchPullRequests pages per_page=100 until a short page, with the repo and created range', () => {
  const calls = [];
  const page1 = { total_count: 105, items: Array.from({ length: 100 }, (_, i) => ({ number: i + 1 })) };
  const page2 = { total_count: 105, items: Array.from({ length: 5 }, (_, i) => ({ number: 101 + i })) };
  const run = (args) => {
    calls.push(args);
    return JSON.stringify(args.includes('page=2') ? page2 : page1);
  };
  const result = fetchPullRequests({ from: '2026-11-26', to: '2026-12-02', run });
  assert.equal(result.items.length, 105);
  assert.equal(result.truncated, false);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].slice(0, 3), ['api', '-X', 'GET']);
  assert.ok(calls[0].includes('search/issues'));
  assert.ok(calls[0].includes('per_page=100'));
  assert.ok(calls[0].includes('q=repo:AgathaTrack/AgathaTrack is:pr created:2026-11-26..2026-12-02'));
});

test('fetchPullRequests reports truncation when the page cap stops early', () => {
  const run = () => JSON.stringify({ total_count: 1500, items: Array.from({ length: 100 }, (_, i) => ({ number: i })) });
  const result = fetchPullRequests({ from: '2026-11-26', to: '2026-12-02', run, maxPages: 2 });
  assert.equal(result.items.length, 200);
  assert.equal(result.truncated, true);
});

// ------------------------------------------------- report, render, baseline

test('full report on the synthetic fixtures has every required section', () => {
  const report = lib.buildReport({
    csvText: fs.readFileSync(path.join(FIXTURES, 'sample-usage.csv'), 'utf8'),
    csvName: 'sample-usage.csv',
    prItems: lib.prItemsFrom(JSON.parse(fs.readFileSync(path.join(FIXTURES, 'sample-prs.json'), 'utf8'))),
    prSource: 'file sample-prs.json',
  });
  const md = renderMarkdown(report);
  for (const heading of ['## Flags', '## 1. Totals', '## 2. By model', '## 3. By agent', '## 4. Event size buckets',
    '## 5. Idle wakes', '## 6. Launch bursts', '## 7. Concurrency', '## 8. Pull requests', '## 9. Baseline', '## Data notes']) {
    assert.ok(md.includes(heading), `missing ${heading}`);
  }
  assert.equal(report.summary.events, 12);
  assert.equal(report.summary.tokens, 31_588_700);
  assert.equal(report.summary.prsMerged, 4);
  assert.ok(md.includes('Heuristic: category is inferred from title keywords only'));
  assert.ok(md.includes('AgathaTrack/AgathaTrack#203'), 'PR refs are qualified, never bare');
});

test('PR titles with a pipe are escaped in Markdown tables', () => {
  const report = lib.buildReport({
    csvText: csvOf([{ agent: 'a', min: 0, total: 5, cacheRead: 5 }]),
    prItems: [
      { number: 9, title: 'Fix A | B table', state: 'closed', created_at: '2026-11-26T01:00:00Z', pull_request: { merged_at: null } },
      { number: 10, title: 'Fix A | B table (#3)', state: 'closed', created_at: '2026-11-26T02:00:00Z', pull_request: { merged_at: null } },
    ],
  });
  const md = renderMarkdown(report);
  assert.ok(md.includes('Fix A \\| B table'), 'pipe in a title must not split the table cell');
  assert.ok(md.includes('| 1.00 |'));
});

test('--previous: deltas against a previous summary; missing metrics give n/a', () => {
  const csvText = csvOf([{ agent: 'a', min: 0, total: 2_000_000, cacheRead: 2_000_000 }]);
  const previous = { summary: { events: 1, tokens: 1_000_000, cloudAgents: 1 } };
  const report = lib.buildReport({ csvText, previous, previousName: 'last-week.json' });
  assert.equal(report.previous.deltas.events.delta, 0);
  assert.equal(report.previous.deltas.tokens.delta, 1_000_000);
  assert.equal(report.previous.deltas.tokens.pctChange, 1);
  assert.equal(report.previous.deltas.fastEvents.delta, null);
  const md = renderMarkdown(report);
  assert.ok(md.includes('Compared with: last-week.json'));
  assert.ok(md.includes('| Metric | This week | Previous | Delta |'));
});

test('--previous without a summary object is rejected', () => {
  assert.throws(() => lib.buildReport({ csvText: csvOf([{ min: 0, total: 1, cacheRead: 1 }]), previous: { nope: true } }),
    /no "summary" object/);
});

test('PR window defaults to the CSV day range and is end-inclusive', () => {
  const report = lib.buildReport({
    csvText: csvOf([
      { agent: 'a', min: 0, total: 1, cacheRead: 1 },
      { agent: 'a', min: 24 * 60, total: 1, cacheRead: 1 },
    ]),
    prItems: [
      { number: 1, title: 'on last day', state: 'closed', created_at: '2026-11-27T23:59:00Z', pull_request: { merged_at: null } },
      { number: 2, title: 'next day', state: 'closed', created_at: '2026-11-28T00:00:00Z', pull_request: { merged_at: null } },
    ],
  });
  assert.equal(report.pullRequests.opened, 1);
  assert.equal(report.pullRequests.excludedOutsideWindow, 1);
});

// ----------------------------------------------------------- CLI

test('CLI argument parsing rejects bad combinations', () => {
  assert.throws(() => cli.parseArgs([]), /--csv is required/);
  assert.throws(() => cli.parseArgs(['--csv', 'a.csv', '--prs', 'p.json', '--fetch-prs']), /either --prs or --fetch-prs/);
  assert.throws(() => cli.parseArgs(['--csv', 'a.csv', '--bogus']), /unknown argument/);
  assert.throws(() => cli.parseArgs(['--csv']), /needs a value/);
  assert.throws(() => cli.parseArgs(['--csv', 'a.csv', '--from', '2026-11-26']), /only apply to PR selection/);
  assert.equal(cli.jsonPathFor('out/report.md'), 'out/report.json');
});

test('CLI end to end on fixtures writes Markdown and JSON next to each other', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-'));
  try {
    const out = path.join(dir, 'week.md');
    let captured = '';
    const code = cli.main(
      ['--csv', path.join(FIXTURES, 'sample-usage.csv'), '--prs', path.join(FIXTURES, 'sample-prs.json'), '--out', out],
      { stdout: { write: (s) => { captured += s; } } },
    );
    assert.equal(code, 0);
    assert.match(captured, /wrote .*week\.md and .*week\.json/);
    const md = fs.readFileSync(out, 'utf8');
    assert.ok(md.startsWith('# Agent usage report: 2026-11-26 to 2026-12-01 (UTC)'));
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'week.json'), 'utf8'));
    assert.equal(json.schema, 'agent-usage-report/v1');
    assert.equal(json.summary.events, 12);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI runs as a script with --help and reports errors on stderr with exit 1', () => {
  const script = path.join(__dirname, '..', 'agent_usage_report.js');
  const help = execFileSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.match(help, /Usage: node scripts\/agent_usage_report\.js/);
  let failure = null;
  try {
    execFileSync(process.execPath, [script, '--csv', path.join(FIXTURES, 'missing.csv')], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    failure = err;
  }
  assert.ok(failure, 'expected a non-zero exit');
  assert.equal(failure.status, 1);
  assert.match(failure.stderr, /agent_usage_report: ENOENT/);
});
