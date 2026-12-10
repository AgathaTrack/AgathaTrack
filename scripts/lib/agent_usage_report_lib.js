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
  PR_COVERAGE_VERSION,
} = require('./agent_usage_pr_analysis.js');
const { renderMarkdown, METRICS } = require('./agent_usage_report_render.js');

const SCHEMA = 'agent-usage-report/v2';
/** Bump when a metric's definition changes: reports with different versions are never compared. */
const METRICS_VERSION = 2;
/** Metrics that come from PR input. They are compared only when both baselines have PR coverage version 2 or later. */
const PR_METRIC_KEYS = new Set(['prsOpened', 'prsMerged', 'prsClosedUnmerged', 'tokensPerMergedPr', 'nearDuplicatePairs']);
const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertDay(value, flag) {
  const ok = DAY_RE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!ok) throw new Error(`${flag} must be a real calendar date as YYYY-MM-DD (UTC), got "${value}"`);
}

/** Inclusive UTC day range covered by the usage rows. */
function dayRangeOf(rows) {
  if (rows.length === 0) return null;
  let from = rows[0].day;
  let to = rows[0].day;
  for (const r of rows) {
    if (r.day < from) from = r.day;
    if (r.day > to) to = r.day;
  }
  return { from, to };
}

/**
 * The one reporting window used for usage and PRs. --from and --to are inclusive UTC days and come together;
 * without them the window is the CSV's min..max UTC day and is labelled "inferred".
 */
function resolveWindow(rows, from, to) {
  if ((from == null) !== (to == null)) throw new Error('--from and --to must be given together');
  if (from == null && rows.length === 0) {
    throw new Error('the CSV has no usage rows, so no window can be inferred; pass --from and --to');
  }
  if (from == null) return { ...dayRangeOf(rows), provenance: 'inferred' };
  assertDay(from, '--from');
  assertDay(to, '--to');
  if (from > to) throw new Error(`--from ${from} is after --to ${to}`);
  return { from, to, provenance: 'explicit' };
}

function windowDays(w) {
  return Math.round((Date.parse(`${w.to}T00:00:00Z`) - Date.parse(`${w.from}T00:00:00Z`)) / DAY_MS) + 1;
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
 * Whether a previous report can be compared with this one. Returns the reasons it cannot, or none.
 * Needs the same schema and metric definitions, explicit windows on both sides, equal length, no overlap.
 */
function comparisonProblems(current, previous) {
  const reasons = [];
  if (!previous || previous.schema !== SCHEMA || previous.metricsVersion == null) {
    return [`previous report is legacy or unrecognised (schema ${previous?.schema ?? 'none'}); it has no window or metric version`];
  }
  if (previous.metricsVersion !== METRICS_VERSION) {
    reasons.push(`metric definitions differ (previous v${previous.metricsVersion}, current v${METRICS_VERSION})`);
  }
  if (!previous.summary || typeof previous.summary !== 'object') {
    reasons.push('previous report has no baseline summary (it had no usage in its window)');
  }
  const pw = previous.window;
  const cw = current.window;
  if (!pw || !DAY_RE.test(pw.from ?? '') || !DAY_RE.test(pw.to ?? '')) {
    reasons.push('previous report has no recorded window');
  } else {
    if (pw.provenance !== 'explicit') reasons.push('previous window was inferred from the CSV, not given with --from/--to');
    if (cw.provenance !== 'explicit') reasons.push('current window was inferred from the CSV, not given with --from/--to');
    if (windowDays(pw) !== windowDays(cw)) reasons.push(`window lengths differ (previous ${windowDays(pw)} days, current ${windowDays(cw)} days)`);
    if (pw.from <= cw.to && cw.from <= pw.to) reasons.push(`windows overlap (previous ${pw.from} to ${pw.to}, current ${cw.from} to ${cw.to})`);
  }
  return reasons;
}

/**
 * Reasons the PR figures cannot be compared, or none. Usage deltas are unaffected by these reasons. The previous
 * baseline must record PR coverage version 2: a baseline written before the coverage fix may have undercounted
 * merges, so it is not used for PR deltas until it is regenerated.
 */
function prComparisonProblems(current, previous) {
  if (!current.pullRequests) return [];
  if (!previous.pullRequests) {
    return ['previous baseline has no PR data (it was written without --prs or --fetch-prs), so PR figures are not compared'];
  }
  if ((previous.pullRequests.coverageVersion ?? 1) < PR_COVERAGE_VERSION) {
    return ['previous baseline was written before the PR coverage fix and may undercount merges; PR figures are not compared until it is regenerated'];
  }
  return [];
}

/** Numeric deltas for metrics that are numbers on both sides; null otherwise (rendered "n/a"). PR metrics need prComparable. */
function deltasAgainst(current, previousSummary, prComparable = true) {
  const out = {};
  for (const metric of METRICS) {
    const cur = current[metric.key] ?? null;
    const prev = PR_METRIC_KEYS.has(metric.key) && !prComparable ? null : previousSummary[metric.key] ?? null;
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
 *   csvText: string, csvName?: string, from?: string, to?: string,
 *   prItems?: unknown[] | null, prGroups?: object | null, prShape?: string, prSource?: string | null, prFetch?: object | null, prRepo?: string,
 *   previous?: object | null, previousName?: string | null,
 *   usageOptions?: object
 * }} input
 */
function buildReport(input) {
  const allRows = normalizeUsageRows(input.csvText);
  const window = resolveWindow(allRows, input.from, input.to);
  const rows = allRows.filter((r) => r.day >= window.from && r.day <= window.to);
  const source = {
    csv: input.csvName ?? 'usage.csv',
    csvEvents: allRows.length,
    eventsInWindow: rows.length,
    eventsOutsideWindow: allRows.length - rows.length,
    csvDays: dayRangeOf(allRows),
  };
  if (rows.length === 0) {
    return { schema: SCHEMA, metricsVersion: METRICS_VERSION, window, noUsage: true, source, usage: null, pullRequests: null, summary: null, previous: null };
  }

  const usage = analyseUsage(rows, { ...input.usageOptions, window });
  let prs = null;
  if (input.prItems) {
    prs = analysePullRequests(input.prItems, {
      from: window.from, to: window.to, totalTokens: usage.totals.tokens, groups: input.prGroups ?? null,
    });
  }
  const summary = summarise(usage, prs);

  let previous = null;
  if (input.previous) {
    const draft = { window };
    const reasons = comparisonProblems(draft, input.previous);
    const prReasons = prComparisonProblems({ pullRequests: prs }, input.previous);
    previous = {
      source: input.previousName ?? 'previous',
      window: input.previous.window ?? null,
      available: reasons.length === 0,
      reasons,
      prReasons,
      deltas: reasons.length === 0 ? deltasAgainst(summary, input.previous.summary, prReasons.length === 0) : null,
    };
  }

  return {
    schema: SCHEMA,
    metricsVersion: METRICS_VERSION,
    window,
    noUsage: false,
    source: {
      ...source,
      prs: prs
        ? { source: input.prSource ?? 'provided', shape: input.prShape ?? 'single-list', repo: input.prRepo ?? DEFAULT_REPO, fetch: input.prFetch ?? null }
        : null,
    },
    usage,
    pullRequests: prs,
    summary,
    previous,
  };
}

/** Fetch PRs for the window (opened and merged searches) and return inputs for buildReport. */
function fetchPrInputs({ csvText, repo, from, to, run }) {
  const window = resolveWindow(normalizeUsageRows(csvText), from, to);
  const repoName = repo ?? DEFAULT_REPO;
  const fetched = fetchPullRequests({ repo: repoName, from: window.from, to: window.to, run });
  const describe = (g) => ({ query: g.query, totalCount: g.totalCount, fetched: g.distinct, duplicateRows: g.duplicateRows });
  return {
    prItems: fetched.items,
    prGroups: { opened: fetched.opened.items, merged: fetched.merged.items },
    prShape: 'two-groups',
    prSource: `gh api search/issues (${repoName})`,
    prRepo: repoName,
    prFetch: { opened: describe(fetched.opened), merged: describe(fetched.merged) },
  };
}

module.exports = {
  buildReport,
  fetchPrInputs,
  summarise,
  deltasAgainst,
  comparisonProblems,
  resolveWindow,
  dayRangeOf,
  renderMarkdown,
  parseCsv,
  normalizeUsageRows,
  prItemsFrom,
  analyseUsage,
  STANDARD_MODEL,
  SCHEMA,
  METRICS_VERSION,
  DAY_MS,
};
