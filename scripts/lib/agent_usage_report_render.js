'use strict';

/**
 * Markdown rendering for the weekly agent usage report. Input is the object
 * built by buildReport() in agent_usage_report_lib.js. Output is deterministic.
 */

const NO_AGENT_LABEL = '(no cloud agent: IDE/local)';

/** Baseline metrics shown in section 9 and compared by --previous. */
const METRICS = [
  { key: 'events', label: 'Events', format: 'int' },
  { key: 'tokens', label: 'Tokens', format: 'tokens' },
  { key: 'cloudAgents', label: 'Distinct cloud agents', format: 'int' },
  { key: 'tokensPerDayAvg', label: 'Tokens per day (average)', format: 'tokens' },
  { key: 'cachedShare', label: 'Cache-read share of tokens', format: 'pct' },
  { key: 'uncachedShare', label: 'Uncached-input share of tokens', format: 'pct' },
  { key: 'outputShare', label: 'Output share of tokens', format: 'pct' },
  { key: 'flaggedModelEvents', label: 'Events on a flagged model', format: 'int' },
  { key: 'fastEvents', label: 'Fast-SKU events (hard flag)', format: 'int' },
  { key: 'fastTokens', label: 'Fast-SKU tokens', format: 'tokens' },
  { key: 'fastShare', label: 'Fast-SKU share of tokens', format: 'pct' },
  { key: 'tenMPlusEvents', label: 'Events of 10M or more', format: 'int' },
  { key: 'tenMPlusTokenShare', label: 'Token share of 10M-or-more events', format: 'pct' },
  { key: 'idleWakeEvents', label: 'Idle wakes (output under 1k)', format: 'int' },
  { key: 'idleWakeTokenShare', label: 'Idle-wake token share', format: 'pct' },
  { key: 'timerPollers', label: 'Timer pollers', format: 'int' },
  { key: 'launchBursts', label: 'Launch bursts', format: 'int' },
  { key: 'maxConcurrentAgents', label: 'Max agents active in one hour', format: 'int' },
  { key: 'medianConcurrentAgents', label: 'Median agents active per hour (all hours)', format: 'dec1' },
  { key: 'prsOpened', label: 'PRs opened', format: 'int' },
  { key: 'prsMerged', label: 'PRs merged', format: 'int' },
  { key: 'prsClosedUnmerged', label: 'PRs closed unmerged', format: 'int' },
  { key: 'tokensPerMergedPr', label: 'Tokens per merged PR', format: 'tokens' },
  { key: 'nearDuplicatePairs', label: 'Near-duplicate PR title pairs', format: 'int' },
];

function plural(n, word) {
  return `${fmtInt(n)} ${word}${n === 1 ? '' : 's'}`;
}

function fmtInt(n) {
  if (n == null) return 'n/a';
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function fmtM(tokens) {
  return tokens == null ? 'n/a' : `${(tokens / 1e6).toFixed(1)}M`;
}
function fmtPct(x) {
  return x == null ? 'n/a' : `${(x * 100).toFixed(1)}%`;
}
function fmtDec(x) {
  return x == null ? 'n/a' : x.toFixed(1);
}
function fmtTime(iso) {
  return iso ? iso.slice(0, 16).replace('T', ' ') : '-';
}
function fmtMin(x) {
  return x == null ? '-' : x.toFixed(1);
}
function fmtValue(value, format) {
  if (format === 'pct') return fmtPct(value);
  if (format === 'tokens') return fmtM(value);
  if (format === 'dec1') return fmtDec(value);
  return fmtInt(value);
}
function fmtDelta(delta, format) {
  if (delta == null) return 'n/a';
  const sign = delta > 0 ? '+' : '';
  if (format === 'pct') return `${sign}${(delta * 100).toFixed(1)} pp`;
  if (format === 'tokens') return `${sign}${(delta / 1e6).toFixed(1)}M`;
  if (format === 'dec1') return `${sign}${delta.toFixed(1)}`;
  return `${sign}${fmtInt(delta)}`;
}

/** Escape a value for a Markdown table cell. */
function cell(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |`;
  const rule = `|${headers.map(() => '---').join('|')}|`;
  return [head, rule, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)];
}

function prRef(repo, number) {
  return `${repo}#${number}`;
}

function flagLines(report) {
  const { usage, pullRequests: pr } = report;
  const lines = [];
  const fast = usage.fast;
  if (fast.events > 0) {
    lines.push(`- **HARD FLAG: banned fast SKU.** \`composer-2.5-fast\` or another "fast" model: ${plural(fast.events, 'event')}, ${fmtM(fast.tokens)} tokens (${fmtPct(fast.share)} of tokens), last event ${fmtTime(fast.lastAt)} UTC.`);
  } else {
    lines.push('- No fast-SKU events.');
  }
  const others = usage.models.filter((m) => m.flag === 'non-standard');
  if (others.length > 0) {
    const list = others.map((m) => `\`${m.model}\` (${plural(m.events, 'event')}, ${fmtM(m.tokens)})`).join(', ');
    lines.push(`- **FLAG: non-standard model(s).** Not \`composer-2.5\`: ${list}.`);
  } else {
    lines.push('- All events on `composer-2.5` or a banned-fast model (see above).');
  }
  const tenM = usage.buckets.find((b) => b.key === '10m-plus');
  lines.push(`- Events of 10M or more: ${fmtInt(tenM.events)}, holding ${fmtPct(tenM.tokenShare)} of tokens (section 4).`);
  const pollers = usage.idleWakes.timerPollers;
  lines.push(pollers.length > 0
    ? `- **Timer pollers:** ${pollers.map((a) => `\`${a}\``).join(', ')} (section 5).`
    : '- Timer pollers: none detected (section 5).');
  lines.push(`- Launch bursts: ${usage.bursts.length} (section 6).`);
  if (pr) {
    lines.push(`- Near-duplicate PR title pairs: ${pr.nearDuplicates.length} (section 8).`);
  } else {
    lines.push('- Pull requests: not included (section 8).');
  }
  return lines;
}

function totalsSection(report) {
  const { totals: t } = report.usage;
  const b = t.breakdown;
  const lines = [
    '## 1. Totals', '',
    ...table(['Metric', 'Value'], [
      ['Events', fmtInt(t.events)],
      ['Tokens', fmtInt(t.tokens)],
      ['Groups (distinct Cloud Agent IDs, incl. empty)', fmtInt(t.groups)],
      ['Distinct cloud agents', fmtInt(t.cloudAgents)],
      ['IDE/local events (empty agent ID)', `${fmtInt(t.nonCloudEvents)} events, ${fmtM(t.nonCloudTokens)} tokens`],
      ['First event (UTC)', fmtTime(t.firstAt)],
      ['Last event (UTC)', fmtTime(t.lastAt)],
      ['Days in span', fmtInt(t.spanDays)],
      ['Tokens per day (average)', fmtM(t.tokensPerDayAvg)],
    ]),
    '',
    '**Token shares** (of total tokens; the components need not add to 100%):', '',
    ...table(['Component', 'Tokens', 'Share'], [
      ['Cache read (cached)', fmtInt(b.cachedTokens), fmtPct(b.shares.cached)],
      ['Input w/o cache write (uncached)', fmtInt(b.uncachedTokens), fmtPct(b.shares.uncached)],
      ['Output', fmtInt(b.outputTokens), fmtPct(b.shares.output)],
      ['Other (total minus the three above)', fmtInt(b.residualTokens), fmtPct(b.shares.residual)],
    ]),
    '',
    `Input w/ cache write, for reference only: ${fmtInt(b.inputWithCacheWriteTokens)} tokens (not added to the shares; the export does not define its relation to the other columns).`,
    '',
    '### Tokens per day (UTC)', '',
    ...table(['Day', 'Events', 'Tokens (M)'], report.usage.days.map((d) => [d.day, fmtInt(d.events), d.mTokens.toFixed(1)])),
  ];
  return lines;
}

function modelsSection(report) {
  const rows = report.usage.models.map((m) => [
    `\`${m.model}\``,
    fmtInt(m.events),
    fmtM(m.tokens),
    fmtPct(m.share),
    fmtInt(m.maxModeEvents),
    m.flag === 'banned-fast' ? '**HARD FLAG: banned fast SKU**' : m.flag === 'non-standard' ? '**FLAG: non-standard**' : '-',
    fmtTime(m.firstAt),
    fmtTime(m.lastAt),
  ]);
  return [
    '## 2. By model', '',
    ...table(['Model', 'Events', 'Tokens', 'Share', 'Max Mode events', 'Flag', 'First (UTC)', 'Last (UTC)'], rows),
  ];
}

function agentsSection(report) {
  const rows = report.usage.agents.map((a, i) => [
    String(i + 1),
    a.isCloudAgent ? `\`${a.agentId}\`` : a.label,
    fmtInt(a.events),
    fmtM(a.tokens),
    fmtPct(a.share),
    fmtPct(a.cumulativeShare),
    fmtTime(a.firstAt),
    fmtTime(a.lastAt),
    fmtMin(a.medianGapMin),
    a.models.join(', '),
  ]);
  return [
    '## 3. By agent', '',
    'Sorted by tokens. Median gap is between consecutive events of the same agent. Ties and gaps use UTC timestamps.', '',
    ...table(['#', 'Agent', 'Events', 'Tokens', 'Share', 'Cumulative', 'First (UTC)', 'Last (UTC)', 'Median gap (min)', 'Models'], rows),
  ];
}

function bucketsSection(report) {
  const { buckets, largeEvents } = report.usage;
  const large = largeEvents.length === 0
    ? ['None.']
    : table(['At (UTC)', 'Agent', 'Model', 'Tokens (M)', 'Share of tokens'],
      largeEvents.map((e) => [fmtTime(e.at), e.agentId ? `\`${e.agentId}\`` : e.label, `\`${e.model}\``, (e.tokens / 1e6).toFixed(2), fmtPct(e.share)]));
  return [
    '## 4. Event size buckets', '',
    'Edges: exactly 1M is in "1M to under 5M", exactly 5M in "5M to under 10M", exactly 10M in "10M and over".', '',
    ...table(['Bucket', 'Events', 'Event share', 'Tokens (M)', 'Token share'],
      buckets.map((b) => [b.label, fmtInt(b.events), fmtPct(b.eventShare), fmtM(b.tokens), fmtPct(b.tokenShare)])),
    '',
    '### Every event of 10M or more', '',
    ...large,
  ];
}

function idleSection(report) {
  const idle = report.usage.idleWakes;
  const r = report.usage.rules;
  const rows = idle.byAgent.map((a) => [
    a.agentId ? `\`${a.agentId}\`` : a.label,
    fmtInt(a.events),
    fmtM(a.tokens),
    fmtMin(a.medianGapMin),
    a.timerPoller ? '**TIMER POLLER**' : '-',
  ]);
  return [
    '## 5. Idle wakes', '',
    `Idle wake = event with output under ${fmtInt(idle.outputBelow)} tokens: ${fmtInt(idle.events)} events, ${fmtM(idle.tokens)} tokens (${fmtPct(idle.tokenShare)} of tokens).`,
    `Timer poller = a cloud agent with ${r.pollerMinEvents} or more idle wakes whose median gap is ${r.pollerGapMinMin} to ${r.pollerGapMaxMin} minutes. A heuristic.`, '',
    ...(rows.length === 0 ? ['None.'] : table(['Agent', 'Idle wakes', 'Tokens', 'Median gap (min)', 'Timer poller'], rows)),
  ];
}

function burstsSection(report) {
  const bursts = report.usage.bursts;
  const r = report.usage.rules;
  const lines = [
    '## 6. Launch bursts', '',
    `Burst = ${r.burstMinAgents} or more new cloud agents (first event) within ${r.burstWindowMin} minutes. Windows are taken greedily from the earliest first event. A heuristic.`, '',
  ];
  if (bursts.length === 0) return [...lines, 'None.'];
  const summary = bursts.map((b, i) => [
    String(i + 1), fmtTime(b.startAt), fmtTime(b.endAt), fmtInt(b.agentCount), fmtM(b.tokens), b.models.join(', '),
  ]);
  const detail = bursts.flatMap((b, i) => b.agents.map((a) => [
    String(i + 1), `\`${a.agentId}\``, fmtTime(a.firstAt), fmtM(a.tokens), a.models.join(', '),
  ]));
  return [
    ...lines,
    ...table(['Burst', 'Start (UTC)', 'End (UTC)', 'New agents', 'Tokens', 'Models'], summary),
    '',
    '### Agents in each burst', '',
    ...table(['Burst', 'Agent', 'First event (UTC)', 'Tokens (agent total)', 'Models'], detail),
  ];
}

function concurrencySection(report) {
  const c = report.usage.concurrency;
  return [
    '## 7. Concurrency', '',
    'Distinct cloud agents with at least one event in a UTC hour. Hours with no events inside the span count as 0 in the all-hours median.', '',
    ...table(['Metric', 'Value'], [
      ['Hours in span', fmtInt(c.hours)],
      ['Hours with any cloud-agent event', fmtInt(c.activeHours)],
      ['Max agents in one hour', c.maxHour ? `${fmtInt(c.maxAgents)} (${c.maxHour}:00 UTC)` : fmtInt(c.maxAgents)],
      ['Median agents per hour (all hours)', fmtDec(c.medianAllHours)],
      ['Median agents per hour (active hours only)', fmtDec(c.medianActiveHours)],
    ]),
  ];
}

function prSection(report) {
  const pr = report.pullRequests;
  if (!pr) {
    return ['## 8. Pull requests', '', 'Not included. Run with `--prs <file.json>` or `--fetch-prs`.'];
  }
  const repo = report.source.prs.repo;
  const f = report.source.prs.fetch;
  const lines = [
    '## 8. Pull requests', '',
    `Window: ${pr.window.from} to ${pr.window.to} (UTC, inclusive; ${report.window.provenance}). Opened = \`createdAt\` in the window; merged = \`mergedAt\` in the window (PRs opened earlier count, merges after the window do not). Source: ${report.source.prs.source} (${report.source.prs.shape}).`,
    pr.excludedOutsideWindow > 0 ? `${fmtInt(pr.excludedOutsideWindow)} PRs in the input were neither opened nor merged in the window and were excluded.` : '',
    f ? `Fetched ${fmtInt(f.opened.fetched)} of ${fmtInt(f.opened.totalCount)} opened and ${fmtInt(f.merged.fetched)} of ${fmtInt(f.merged.totalCount)} merged PRs (complete).` : '',
    '',
    ...table(['Metric', 'Value'], [
      ['PRs opened (created in window)', fmtInt(pr.opened)],
      ['Merged (merged in window)', fmtInt(pr.merged)],
      ['  of which opened before the window', fmtInt(pr.mergedOpenedEarlier)],
      ['Opened, closed unmerged', fmtInt(pr.closedUnmerged)],
      ['Opened, still open', fmtInt(pr.open)],
      ['Tokens per merged PR', pr.tokensPerMergedPr == null ? 'n/a' : fmtInt(Math.round(pr.tokensPerMergedPr))],
    ]),
    '',
    pr.tokensPerMergedPrNote, '',
    `### Categories (heuristic)`, '',
    pr.categoryNote, '',
    ...table(['Category', 'Opened', 'Merged'], pr.categories.map((c) => [c.category, fmtInt(c.opened), fmtInt(c.merged)])),
    '',
    `### Near-duplicate titles (heuristic; opened PRs; normalised token Jaccard of ${pr.duplicateThreshold} or more)`, '',
    'Titles are normalised first: "(#123)" and everything from "Refs" onwards are dropped, then punctuation. A heuristic.', '',
  ];
  if (pr.nearDuplicates.length === 0) {
    lines.push('None.');
  } else {
    lines.push(...table(['Similarity', 'PR A', 'PR B'], pr.nearDuplicates.map((p) => [
      p.similarity.toFixed(2),
      `${prRef(repo, p.a.number)} ${p.a.title}`,
      `${prRef(repo, p.b.number)} ${p.b.title}`,
    ])));
  }
  return lines;
}

function baselineSection(report) {
  const { summary, previous } = report;
  const compared = previous && previous.available;
  const headers = compared ? ['Metric', 'This window', 'Previous', 'Delta'] : ['Metric', 'This window'];
  const rows = METRICS.map((m) => {
    const value = fmtValue(summary[m.key], m.format);
    if (!compared) return [m.label, value];
    const d = previous.deltas[m.key];
    return [m.label, value, fmtValue(d.previous, m.format), fmtDelta(d.delta, m.format)];
  });
  const pw = previous?.window;
  return [
    '## 9. Baseline', '',
    `Window ${report.window.from} to ${report.window.to} (UTC, ${report.window.provenance}). The \`--json\` output is next window's \`--previous\` input.`, '',
    ...(compared ? [`Compared with: ${previous.source} (${pw.from} to ${pw.to}). Share deltas are in percentage points.`, ''] : []),
    ...(previous && !compared
      ? [`**Comparison with ${previous.source} unavailable:**`, ...previous.reasons.map((r) => `- ${r}`), '']
      : []),
    ...(compared && previous.prReasons?.length
      ? ['**PR figures not compared** (usage deltas above still apply):', ...previous.prReasons.map((r) => `- ${r}`), '']
      : []),
    ...table(headers, rows),
  ];
}

function notesSection(report) {
  const { source, usage } = report;
  const lines = [
    '## Data notes', '',
    '- Timestamps, days and hours are UTC.',
    `- Events with an empty agent ID (IDE/local): ${fmtInt(usage.totals.nonCloudEvents)}. They count toward totals, model and size sections, but not toward agents, bursts or concurrency.`,
    '- Token totals use the "Total Tokens" column. Shares use the three named components; the "Other" row is the remainder.',
    '- The Cursor export has no cost column, so no cost is reported.',
    `- Source CSV: \`${source.csv}\` (${fmtInt(source.csvEvents)} rows, ${fmtInt(source.eventsInWindow)} in the window, ${fmtInt(source.eventsOutsideWindow)} outside it and ignored).`,
    '- The operator supplies a complete export for the window; the report cannot detect a partial export.',
  ];
  if (source.prs?.fetch) {
    lines.push(`- PR searches: \`${source.prs.fetch.opened.query}\` and \`${source.prs.fetch.merged.query}\`.`);
  }
  return lines;
}

/**
 * @param {object} report output of buildReport()
 * @returns {string} Markdown
 */
function renderMarkdown(report) {
  const { source, usage, window } = report;
  const title = `# Agent usage report: ${window.from} to ${window.to} (UTC, ${window.provenance === 'explicit' ? 'explicit window' : 'window inferred from the CSV'})`;
  if (report.noUsage) {
    return [
      title, '',
      `**No usage events in this window.** The CSV has ${fmtInt(source.csvEvents)} rows${source.csvDays ? ` (${source.csvDays.from} to ${source.csvDays.to})` : ''}, none inside ${window.from} to ${window.to}.`,
      'No usage sections or baseline were generated, since zero-usage figures would make a misleading baseline. Check the export dates and the `--from`/`--to` window.', '',
    ].join('\n');
  }
  const header = [
    title, '',
    `Source: \`${source.csv}\`, ${fmtInt(usage.totals.events)} events in the window. PRs: ${source.prs ? source.prs.source : 'not included'}.`, '',
    'Tokens only. The export has no cost (every row is "Included"). Heuristics are marked as such.', '',
    '## Flags', '',
    ...flagLines(report), '',
  ];
  const sections = [
    totalsSection(report), modelsSection(report), agentsSection(report), bucketsSection(report),
    idleSection(report), burstsSection(report), concurrencySection(report), prSection(report),
    baselineSection(report), notesSection(report),
  ];
  return `${[...header, ...sections.flatMap((s) => [...s, ''])].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

module.exports = { renderMarkdown, METRICS, NO_AGENT_LABEL, fmtInt, fmtM, fmtPct };
