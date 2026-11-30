import assert from 'node:assert/strict';
import test from 'node:test';

import {
  collectMetrics,
  formatMetricsMarkdown,
  nextScorecardBlock,
  normalizeTitle,
  THRESHOLDS,
} from './scorecard-lib.mjs';

test('normalizeTitle collapses whitespace and case', () => {
  assert.equal(normalizeTitle('  Foo   Bar  '), 'foo bar');
});

test('collectMetrics reports zero Flutter unowned when shards check passes', () => {
  const m = collectMetrics();
  assert.equal(m.flutter.unowned, 0);
  assert.equal(m.flutter.multiOwned, 0);
  assert.ok(m.flutter.active > 0);
  assert.equal(m.thresholds.flutterDomainCoveragePct, THRESHOLDS.flutterDomainCoveragePct);
  assert.equal(m.bdd.gatePct, Math.round(THRESHOLDS.bddGateRatio * 100));
});

test('formatMetricsMarkdown includes domain gate threshold', () => {
  const m = collectMetrics();
  const md = formatMetricsMarkdown(m);
  assert.match(md, new RegExp(`${THRESHOLDS.flutterDomainCoveragePct}%`));
  assert.match(md, /68%/);
});

test('nextScorecardBlock leaves the block alone when only the generation date differs', () => {
  const m = collectMetrics();
  const stored = `\n${formatMetricsMarkdown({ ...m, generatedAt: '2000-01-01' })}\n`;
  assert.equal(nextScorecardBlock(stored, m), null);
});

test('nextScorecardBlock rewrites the block with today’s date when a metric changes', () => {
  const m = collectMetrics();
  const stored = `\n${formatMetricsMarkdown({ ...m, generatedAt: '2000-01-01' })}\n`;
  const changed = { ...m, flutter: { ...m.flutter, active: m.flutter.active + 1 } };
  const next = nextScorecardBlock(stored, changed);
  assert.ok(next.includes(`| Flutter unit/widget (active CI) | ${m.flutter.active + 1} |`));
  assert.ok(next.includes(`(${m.generatedAt})`));
});

test('nextScorecardBlock rewrites a block that has no metrics table', () => {
  const m = collectMetrics();
  assert.notEqual(nextScorecardBlock('\nno table here\n', m), null);
});
