'use strict';

/**
 * Usage-event analysis for the weekly agent usage report (tokens only; the
 * Cursor export carries no cost). Input rows come from normalizeUsageRows().
 */

const { median } = require('./agent_usage_csv.js');

const MILLION = 1_000_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const STANDARD_MODEL = 'composer-2.5';
const NO_AGENT_LABEL = '(no cloud agent: IDE/local)';

const SIZE_BUCKETS = [
  { key: 'under-1m', label: 'Under 1M', min: 0, max: MILLION },
  { key: '1m-5m', label: '1M to under 5M', min: MILLION, max: 5 * MILLION },
  { key: '5m-10m', label: '5M to under 10M', min: 5 * MILLION, max: 10 * MILLION },
  { key: '10m-plus', label: '10M and over', min: 10 * MILLION, max: Infinity },
];

const DEFAULTS = {
  idleOutputBelow: 1000,
  burstWindowMin: 15,
  burstMinAgents: 4,
  pollerMinEvents: 10,
  pollerGapMinMin: 25,
  pollerGapMaxMin: 35,
  largeEventTokens: 10 * MILLION,
};

const share = (part, whole) => (whole > 0 ? part / whole : 0);
const sum = (items, pick) => items.reduce((acc, item) => acc + pick(item), 0);
const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

/** Minutes between consecutive timestamps (input need not be sorted). */
function gapsMinutes(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) gaps.push((sorted[i] - sorted[i - 1]) / 60_000);
  return gaps;
}

function sortedTimes(events) {
  return events.map((e) => e.at).sort((a, b) => a - b);
}

function utcDaysBetween(firstDay, lastDay) {
  const days = [];
  for (let t = Date.parse(`${firstDay}T00:00:00Z`); t <= Date.parse(`${lastDay}T00:00:00Z`); t += DAY_MS) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** Inclusive UTC day range of the rows: only the fallback when no window is given. */
function rangeOf(rows) {
  let from = rows[0].day;
  let to = rows[0].day;
  for (const r of rows) {
    if (r.day < from) from = r.day;
    if (r.day > to) to = r.day;
  }
  return { from, to };
}

function totalsOf(rows, total, breakdown, window) {
  const times = sortedTimes(rows);
  const agentIds = new Set(rows.map((r) => r.agentId).filter(Boolean));
  const days = utcDaysBetween(window.from, window.to);
  const nonCloud = rows.filter((r) => r.agentId === '');
  return {
    events: rows.length,
    tokens: total,
    groups: new Set(rows.map((r) => r.agentId)).size,
    cloudAgents: agentIds.size,
    nonCloudEvents: nonCloud.length,
    nonCloudTokens: sum(nonCloud, (r) => r.total),
    firstAt: iso(times[0]),
    lastAt: iso(times[times.length - 1]),
    spanDays: days.length,
    tokensPerDayAvg: total / days.length,
    breakdown,
  };
}

function tokenBreakdown(rows, total) {
  const cached = sum(rows, (r) => r.cacheRead);
  const uncached = sum(rows, (r) => r.inputNoCacheWrite);
  const output = sum(rows, (r) => r.output);
  const residual = total - cached - uncached - output;
  return {
    cachedTokens: cached,
    uncachedTokens: uncached,
    outputTokens: output,
    residualTokens: residual,
    inputWithCacheWriteTokens: sum(rows, (r) => r.inputCacheWrite),
    shares: {
      cached: share(cached, total),
      uncached: share(uncached, total),
      output: share(output, total),
      residual: share(residual, total),
    },
  };
}

/** One row per UTC day of the window (zero-filled), independent of row order. */
function tokensPerDay(rows, window) {
  const days = utcDaysBetween(window.from, window.to);
  const byDay = groupBy(rows, (r) => r.day);
  return days.map((day) => {
    const evs = byDay.get(day) ?? [];
    const tokens = sum(evs, (e) => e.total);
    return { day, events: evs.length, tokens, mTokens: tokens / MILLION };
  });
}

function byModel(rows, total) {
  return [...groupBy(rows, (r) => r.model)]
    .map(([model, evs]) => {
      let flag = null;
      if (/fast/i.test(model)) flag = 'banned-fast';
      else if (model !== STANDARD_MODEL) flag = 'non-standard';
      const tokens = sum(evs, (e) => e.total);
      const times = sortedTimes(evs);
      return {
        model,
        events: evs.length,
        tokens,
        share: share(tokens, total),
        maxModeEvents: evs.filter((e) => e.maxMode).length,
        flag,
        firstAt: iso(times[0]),
        lastAt: iso(times[times.length - 1]),
      };
    })
    .sort((a, b) => b.tokens - a.tokens || a.model.localeCompare(b.model));
}

function fastSummary(rows, total) {
  const fast = rows.filter((r) => /fast/i.test(r.model));
  const times = sortedTimes(fast);
  const tokens = sum(fast, (e) => e.total);
  return {
    events: fast.length,
    tokens,
    share: share(tokens, total),
    firstAt: iso(times[0]) ?? null,
    lastAt: iso(times[times.length - 1]) ?? null,
  };
}

function agentStats(agentId, evs, total) {
  const times = sortedTimes(evs);
  const tokens = sum(evs, (e) => e.total);
  return {
    agentId,
    label: agentId || NO_AGENT_LABEL,
    isCloudAgent: agentId !== '',
    events: evs.length,
    tokens,
    share: share(tokens, total),
    firstAt: iso(times[0]),
    lastAt: iso(times[times.length - 1]),
    medianGapMin: median(gapsMinutes(times)),
    models: [...new Set(evs.map((e) => e.model))].sort(),
  };
}

function byAgent(rows, total) {
  const list = [...groupBy(rows, (r) => r.agentId)]
    .map(([agentId, evs]) => agentStats(agentId, evs, total))
    .sort((a, b) => b.tokens - a.tokens || a.agentId.localeCompare(b.agentId));
  let cumulative = 0;
  for (const agent of list) {
    cumulative += agent.tokens;
    agent.cumulativeShare = share(cumulative, total);
  }
  return list;
}

function sizeBuckets(rows, total) {
  return SIZE_BUCKETS.map((bucket) => {
    const evs = rows.filter((r) => r.total >= bucket.min && r.total < bucket.max);
    const tokens = sum(evs, (e) => e.total);
    return {
      key: bucket.key,
      label: bucket.label,
      events: evs.length,
      eventShare: share(evs.length, rows.length),
      tokens,
      tokenShare: share(tokens, total),
    };
  });
}

function idleWakes(rows, total, opts) {
  const idle = rows.filter((r) => r.output < opts.idleOutputBelow);
  const byAgentRows = [...groupBy(idle, (r) => r.agentId)]
    .map(([agentId, evs]) => {
      const times = sortedTimes(evs);
      const medianGapMin = median(gapsMinutes(times));
      const timerPoller = agentId !== ''
        && evs.length >= opts.pollerMinEvents
        && medianGapMin !== null
        && medianGapMin >= opts.pollerGapMinMin
        && medianGapMin <= opts.pollerGapMaxMin;
      return {
        agentId,
        label: agentId || NO_AGENT_LABEL,
        events: evs.length,
        tokens: sum(evs, (e) => e.total),
        medianGapMin,
        timerPoller,
      };
    })
    .sort((a, b) => b.events - a.events || a.agentId.localeCompare(b.agentId));
  const tokens = sum(idle, (e) => e.total);
  return {
    outputBelow: opts.idleOutputBelow,
    events: idle.length,
    tokens,
    tokenShare: share(tokens, total),
    byAgent: byAgentRows,
    timerPollers: byAgentRows.filter((a) => a.timerPoller).map((a) => a.agentId),
  };
}

function launchBursts(rows, opts) {
  const starts = [...groupBy(rows.filter((r) => r.agentId !== ''), (r) => r.agentId)]
    .map(([agentId, evs]) => ({
      agentId,
      firstAt: Math.min(...evs.map((e) => e.at)),
      tokens: sum(evs, (e) => e.total),
      models: [...new Set(evs.map((e) => e.model))].sort(),
    }))
    .sort((a, b) => a.firstAt - b.firstAt || a.agentId.localeCompare(b.agentId));

  const windowMs = opts.burstWindowMin * 60_000;
  const bursts = [];
  let i = 0;
  while (i < starts.length) {
    let j = i;
    while (j + 1 < starts.length && starts[j + 1].firstAt - starts[i].firstAt <= windowMs) j++;
    if (j - i + 1 >= opts.burstMinAgents) {
      const members = starts.slice(i, j + 1);
      bursts.push({
        startAt: iso(starts[i].firstAt),
        endAt: iso(starts[j].firstAt),
        agentCount: members.length,
        tokens: sum(members, (m) => m.tokens),
        models: [...new Set(members.flatMap((m) => m.models))].sort(),
        agents: members.map((m) => ({
          agentId: m.agentId,
          firstAt: iso(m.firstAt),
          tokens: m.tokens,
          models: m.models,
        })),
      });
      i = j + 1;
    } else {
      i++;
    }
  }
  return bursts;
}

function concurrency(rows) {
  const cloud = rows.filter((r) => r.agentId !== '');
  if (cloud.length === 0) {
    return { hours: 0, maxAgents: 0, maxHour: null, medianAllHours: null, medianActiveHours: null, activeHours: 0 };
  }
  const activeByHour = new Map();
  for (const r of cloud) {
    if (!activeByHour.has(r.hour)) activeByHour.set(r.hour, new Set());
    activeByHour.get(r.hour).add(r.agentId);
  }
  const hourKeys = [...activeByHour.keys()].sort();
  const first = Date.parse(`${hourKeys[0]}:00:00Z`);
  const last = Date.parse(`${hourKeys[hourKeys.length - 1]}:00:00Z`);
  const counts = [];
  let maxAgents = 0;
  let maxHour = null;
  for (let t = first; t <= last; t += HOUR_MS) {
    const hour = new Date(t).toISOString().slice(0, 13);
    const count = activeByHour.get(hour)?.size ?? 0;
    counts.push(count);
    if (count > maxAgents) {
      maxAgents = count;
      maxHour = hour;
    }
  }
  return {
    hours: counts.length,
    maxAgents,
    maxHour,
    medianAllHours: median(counts),
    medianActiveHours: median(counts.filter((c) => c > 0)),
    activeHours: counts.filter((c) => c > 0).length,
  };
}

/**
 * Analyse normalised usage rows.
 * @param {ReturnType<typeof import('./agent_usage_csv.js').normalizeUsageRows>} rows
 * @param {Partial<typeof DEFAULTS> & { window?: { from: string, to: string } }} [options]
 * `window` (inclusive UTC days) sets the daily rows; rows must already be inside it.
 */
function analyseUsage(rows, options = {}) {
  if (rows.length === 0) throw new Error('No usage rows to analyse');
  const { window: givenWindow, ...rest } = options;
  const opts = { ...DEFAULTS, ...rest };
  const window = givenWindow ?? rangeOf(rows);
  const total = sum(rows, (r) => r.total);
  const breakdown = tokenBreakdown(rows, total);
  const largeEvents = rows
    .filter((r) => r.total >= opts.largeEventTokens)
    .sort((a, b) => b.total - a.total || a.at - b.at)
    .map((r) => ({
      at: iso(r.at),
      agentId: r.agentId,
      label: r.agentId || NO_AGENT_LABEL,
      model: r.model,
      tokens: r.total,
      share: share(r.total, total),
    }));
  return {
    rules: {
      idleOutputBelow: opts.idleOutputBelow,
      burstWindowMin: opts.burstWindowMin,
      burstMinAgents: opts.burstMinAgents,
      pollerMinEvents: opts.pollerMinEvents,
      pollerGapMinMin: opts.pollerGapMinMin,
      pollerGapMaxMin: opts.pollerGapMaxMin,
      largeEventTokens: opts.largeEventTokens,
    },
    totals: totalsOf(rows, total, breakdown, window),
    days: tokensPerDay(rows, window),
    models: byModel(rows, total),
    fast: fastSummary(rows, total),
    agents: byAgent(rows, total),
    buckets: sizeBuckets(rows, total),
    largeEvents,
    idleWakes: idleWakes(rows, total, opts),
    bursts: launchBursts(rows, opts),
    concurrency: concurrency(rows),
  };
}

module.exports = { analyseUsage, utcDaysBetween, DEFAULTS, SIZE_BUCKETS, STANDARD_MODEL, NO_AGENT_LABEL, MILLION };
