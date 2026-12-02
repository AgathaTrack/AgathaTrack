'use strict';

/**
 * Weekly Cursor agent usage report: entry point for the CLI and tests.
 *
 *   CSV text  ->  normalizeUsageRows  ->  analyseUsage
 *   PR JSON   ->  analysePullRequests (window = CSV day range unless overridden)
 *   both      ->  buildReport (JSON-serialisable)  ->  renderMarkdown
 *
 * Logic is split across agent_usage_csv.js, agent_usage_analysis.js,
 * agent_usage_pr_analysis.js and agent_usage_report_render.js (each under the
 * 500-line gate). Everything reports tokens only: the export has no cost.
 */

const { parseCsv, normalizeUsageRows } = require('./agent_usage_csv.js');
const { analyseUsage, STANDARD_MODEL } = require('./agent_usage_analysis.js');
const {
  analysePullRequests,
  prItemsFrom,
  fetchPullRequests,
  DEFAULT_REPO,
} = require('./agent_usage_pr_analysis.js');
const { renderMarkdown, METRICS } = require('./agent_usage_report_render.js');

const SCHEMA = 'agent-usage-report/v1';
const DAY_MS = 86_400_000;

/** Inclusive UTC day range covered by the usage rows. */
function dayRangeOf(rows) {
  let from = rows[0].day;
  let to = rows[0].day;
  for (const r of rows) {
    if (r.day < from) from = r.day;
    if (r.day > to) to = r.day;
  }
  return { from, to };
}

/** Flat metrics for baseline comparison. Values are numbers, or null when not available. */
function summarise(usage, prs) {
  const { totals, models, fast, idleWakes, buckets, bursts, concurrency } = usage;
  const tenM = buckets.find((b) => b.key === '10m-plus');
  const nonStandard = models.filter((m) => m.flag !== null);
  return {
    events: totals.events,
    tokens: totals.tokens,
    cloudAgents: totals.cloudAgents,
    tokensPerDayAvg: totals.tokensPerDayAvg,
    cachedShare: totals.breakdown.shares.cached,
    uncachedShare: totals.breakdown.shares.uncached,
    outputShare: totals.breakdown.shares.output,
    flaggedModelEvents: nonStandard.reduce((acc, m) => acc + m.events, 0),
    fastEvents: fast.events,
    fastTokens: fast.tokens,
    fastShare: fast.share,
    tenMPlusEvents: tenM.events,
    tenMPlusTokenShare: tenM.tokenShare,
    idleWakeEvents: idleWakes.events,
    idleWakeTokenShare: idleWakes.tokenShare,
    timerPollers: idleWakes.timerPollers.length,
    launchBursts: bursts.length,
    maxConcurrentAgents: concurrency.maxAgents,
    medianConcurrentAgents: concurrency.medianAllHours,
    prsOpened: prs ? prs.opened : null,
    prsMerged: prs ? prs.merged : null,
    prsClosedUnmerged: prs ? prs.closedUnmerged : null,
    tokensPerMergedPr: prs ? prs.tokensPerMergedPr : null,
    nearDuplicatePairs: prs ? prs.nearDuplicates.length : null,
  };
}

/**
 * Compare this summary with a previous report's summary. Missing or non-numeric
 * values give null deltas so the renderer can print "n/a".
 */
function deltasAgainst(current, previousSummary) {
  const out = {};
  for (const metric of METRICS) {
    const cur = current[metric.key] ?? null;
    const prev = previousSummary[metric.key] ?? null;
    const bothNumbers = typeof cur === 'number' && typeof prev === 'number';
    out[metric.key] = {
      current: cur,
      previous: typeof prev === 'number' ? prev : null,
      delta: bothNumbers ? cur - prev : null,
      pctChange: bothNumbers && prev !== 0 ? (cur - prev) / prev : null,
    };
  }
  return out;
}

/**
 * @param {{
 *   csvText: string, csvName?: string,
 *   prItems?: unknown[] | null, prSource?: string | null, prFetch?: object | null,
 *   prWindow?: { from: string, to: string },
 *   previous?: object | null, previousName?: string | null,
 *   usageOptions?: object
 * }} input
 */
function buildReport(input) {
  const rows = normalizeUsageRows(input.csvText);
  const usage = analyseUsage(rows, input.usageOptions);
  const window = input.prWindow ?? dayRangeOf(rows);

  let prs = null;
  let prSource = null;
  if (input.prItems) {
    prs = analysePullRequests(input.prItems, {
      from: window.from,
      to: window.to,
      totalTokens: usage.totals.tokens,
    });
    prSource = input.prSource ?? 'provided';
  }

  const summary = summarise(usage, prs);
  let previous = null;
  if (input.previous) {
    if (!input.previous.summary || typeof input.previous.summary !== 'object') {
      throw new Error('--previous file has no "summary" object; pass a report written with --json');
    }
    previous = {
      source: input.previousName ?? 'previous',
      deltas: deltasAgainst(summary, input.previous.summary),
    };
  }

  return {
    schema: SCHEMA,
    source: {
      csv: input.csvName ?? 'usage.csv',
      events: rows.length,
      csvDays: dayRangeOf(rows),
      prs: prs
        ? {
          source: prSource,
          repo: input.prRepo ?? DEFAULT_REPO,
          window,
          fetch: input.prFetch ?? null,
        }
        : null,
    },
    usage,
    pullRequests: prs,
    summary,
    previous,
  };
}

/**
 * Fetch PRs for the window and return inputs for buildReport. The window is
 * the CSV day range unless from/to are given.
 */
function fetchPrInputs({ csvText, repo, from, to, run }) {
  const rows = normalizeUsageRows(csvText);
  const csvDays = dayRangeOf(rows);
  const window = { from: from ?? csvDays.from, to: to ?? csvDays.to };
  const fetched = fetchPullRequests({ repo: repo ?? DEFAULT_REPO, from: window.from, to: window.to, run });
  return {
    prItems: fetched.items,
    prSource: `gh api search/issues (${repo ?? DEFAULT_REPO})`,
    prRepo: repo ?? DEFAULT_REPO,
    prWindow: window,
    prFetch: { query: fetched.query, totalCount: fetched.totalCount, fetched: fetched.items.length, truncated: fetched.truncated },
  };
}

module.exports = {
  buildReport,
  fetchPrInputs,
  summarise,
  deltasAgainst,
  dayRangeOf,
  renderMarkdown,
  parseCsv,
  normalizeUsageRows,
  prItemsFrom,
  analyseUsage,
  STANDARD_MODEL,
  SCHEMA,
  DAY_MS,
};
