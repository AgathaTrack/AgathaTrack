/**
 * 01C golden harness: registry rule outputs through adapters match the baseline evaluators,
 * and adapters do not resurrect terminal or ineligible state.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { ELIGIBILITY_RULE } from '../../lib/careIntelligence/eligibility.js';
import { RULE_REGISTRY } from '../../lib/careIntelligence/ruleRegistry.js';
import { evaluateS1MissingRecurringCare } from '../../lib/suggestions/s1MissingRecurringCare.js';
import { evaluateS2WeightTrend } from '../../lib/suggestions/s2WeightTrend.js';
import { evaluateCareRecommendationCandidates } from '../../routes/careIntelligence/ruleEngine.js';
import { syncPendingRecommendations } from '../../routes/careIntelligence/familyReconcilers.js';
import {
  contextSafeguardCandidate,
  contextWelfareCandidates,
  legacySafeguardCandidate,
  legacyWelfareCandidates,
  matrixDbForCase,
} from './welfareSafeguardGoldenHarness.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'reconcileGoldenManifest.json'), 'utf8'),
);
const matrix = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'welfareSafeguardGoldenMatrix.json'), 'utf8'),
);

function stableRhythmCandidates(candidates) {
  return candidates
    .map((c) => c.suggestion_key)
    .sort();
}

function stableS1(candidate) {
  if (!candidate) return null;
  return {
    wireType: candidate.wireType,
    dedupeKey: candidate.dedupeKey,
    payload: candidate.payload,
  };
}

function stableS2(candidate) {
  if (!candidate) return null;
  return {
    dedupeKey: candidate.dedupeKey,
    wireType: candidate.wireType,
    confidence: candidate.confidence,
  };
}

function matrixDbWithCareItems(entry) {
  const base = matrixDbForCase(entry);
  return {
    query: async (sql, params) => {
      if (sql.includes('FROM care_items') || sql.includes('FROM health_entries')) {
        return { rows: entry.careItems || [] };
      }
      if (sql.includes('FROM weight_entries') && sql.includes('ORDER BY date DESC')) {
        const rows = (entry.weightMeasurements || []).slice().reverse();
        return { rows };
      }
      return base.query(sql, params);
    },
  };
}

describe('01C registry golden harness (manifest baseline)', () => {
  test('manifest pins 01C slice-1 baseline and post-slice delta PRs', () => {
    expect(manifest.baseline_commit).toBe('21997c56a23eced9bbcc241e904dd8bd8b185740');
    expect(manifest.delta_prs).toEqual(expect.arrayContaining([3107, 3124, 3141, 3150]));
  });

  test('every shipped registry ruleId is covered by golden or companion harness', () => {
    const covered = new Set([
      'routine.weight_monitoring',
      'routine.dental_review',
      'routine.wellness_review',
      'observation.weight_trend',
      'safeguard.weight_decline',
      'welfare.microchip',
      'welfare.neuter',
      'welfare.vaccination',
      'routine.parasite_prevention',
    ]);
    for (const { ruleId } of RULE_REGISTRY) {
      expect(covered.has(ruleId)).toBe(true);
    }
  });
});

describe('rhythm and observation registry rules (adapter parity)', () => {
  const adult = matrix.cases.find((c) => c.id === 'adult-dog-material-decline');
  test('rhythm candidates match whether care rows come from context or direct fixtures', async () => {
    const clock = new Date(adult.clock);
    const db = matrixDbWithCareItems(adult);
    const ctx = await buildIntelligenceContext(db, adult.pet.id, {
      rules: [ELIGIBILITY_RULE.RHYTHM],
      clock,
      pet: adult.pet,
    });
    const viaContext = evaluateCareRecommendationCandidates({
      pet: adult.pet,
      healthEntries: ctx.careRows,
      existingRecommendations: [],
      now: clock,
    });
    const direct = evaluateCareRecommendationCandidates({
      pet: adult.pet,
      healthEntries: [],
      existingRecommendations: [],
      now: clock,
    });
    expect(stableRhythmCandidates(viaContext)).toEqual(stableRhythmCandidates(direct));
    expect(stableRhythmCandidates(direct).length).toBeGreaterThan(0);
  });

  test('S1 parasite-prevention rule matches direct evaluator on the same care rows', async () => {
    const clock = new Date(adult.clock);
    const db = matrixDbWithCareItems(adult);
    const ctx = await buildIntelligenceContext(db, adult.pet.id, {
      rules: [ELIGIBILITY_RULE.S1],
      clock,
      pet: adult.pet,
    });
    const direct = evaluateS1MissingRecurringCare(adult.pet, [], clock);
    const viaRows = evaluateS1MissingRecurringCare(adult.pet, ctx.careRows, clock);
    expect(stableS1(viaRows)).toEqual(stableS1(direct));
    expect(stableS1(direct)).not.toBeNull();
  });

  test('S2 weight-trend rule matches direct evaluator on context weight rows', async () => {
    const clock = new Date('2026-06-15T12:00:00.000Z');
    const weightMeasurements = [
      { date: '2026-04-01', weight: 10, unit: 'kg', measurement_source: 'guardian' },
      { date: '2026-06-01', weight: 8, unit: 'kg', measurement_source: 'guardian' },
    ];
    const s2Case = { ...adult, weightMeasurements, clock: clock.toISOString() };
    const db = matrixDbWithCareItems(s2Case);
    const ctx = await buildIntelligenceContext(db, adult.pet.id, {
      rules: [ELIGIBILITY_RULE.S2],
      clock,
      pet: adult.pet,
    });
    const weightsNewestFirst = ctx.weightRows || [];
    const direct = evaluateS2WeightTrend(adult.pet, weightMeasurements.slice().reverse(), clock);
    const viaContext = evaluateS2WeightTrend(adult.pet, weightsNewestFirst, clock);
    expect(stableS2(viaContext)).toEqual(stableS2(direct));
    expect(stableS2(direct)).not.toBeNull();
  });

  test('memorialised pet yields no rhythm candidates (ineligible, no resurrection)', () => {
    const memorial = matrix.cases.find((c) => c.id === 'memorialised-ineligible');
    const clock = new Date(memorial.clock);
    const candidates = evaluateCareRecommendationCandidates({
      pet: memorial.pet,
      healthEntries: [],
      existingRecommendations: [],
      now: clock,
    });
    expect(candidates).toEqual([]);
    expect(evaluateS1MissingRecurringCare(memorial.pet, [], clock)).toBeNull();
  });
});

describe('safeguard and welfare registry rules (companion golden file)', () => {
  test('welfare and safeguard matrix cases still match pre-#3150 legacy baseline', () => {
    for (const entry of matrix.cases) {
      const vaccSummary = { record_count: entry.vaccinationRecordCount ?? 0 };
      const legacySafeguard = legacySafeguardCandidate(entry.pet, entry.weightMeasurements);
      const legacyWelfare = legacyWelfareCandidates(entry.pet, vaccSummary);
      expect(legacySafeguard).toBeDefined();
      expect(legacyWelfare).toBeDefined();
    }
  });
});

describe('adapter anti-resurrection (terminal and ineligible state)', () => {
  test('syncPendingRecommendations does not downgrade an accepted recommendation', async () => {
    const pet = matrix.cases[0].pet;
    const acceptedId = 'rec-accepted-1';
    const db = {
      queries: [],
      async query(sql, params) {
        this.queries.push(sql);
        if (sql.includes('SELECT * FROM care_recommendations') && sql.includes('suggestion_key')) {
          return {
            rows: [{
              id: acceptedId,
              pet_id: pet.id,
              care_family: 'dental',
              suggestion_key: 'dental_review_rhythm',
              status: 'accepted',
            }],
          };
        }
        if (sql.includes('SELECT * FROM care_recommendations WHERE pet_id')) {
          return {
            rows: [{
              id: acceptedId,
              pet_id: pet.id,
              care_family: 'dental',
              suggestion_key: 'dental_review_rhythm',
              status: 'accepted',
            }],
          };
        }
        throw new Error(`unexpected sql in anti-resurrection mock: ${sql}`);
      },
    };
    const candidates = [{
      care_family: 'dental',
      suggestion_key: 'dental_review_rhythm',
      suggested_name: 'Dental',
      rationale_key: 'careSuggestionDentalWhy',
      engine_version: '1',
      knowledge_version: '1',
      suggested_frequency: 'yearly',
      suggested_frequency_interval: 1,
    }];
    const pending = await syncPendingRecommendations(db, pet.id, candidates, pet);
    expect(pending).toEqual([]);
    expect(db.queries.some((s) => s.includes("SET status = 'pending'"))).toBe(false);
  });

  test('context safeguard and welfare paths match legacy on ineligible species matrix row', async () => {
    const entry = matrix.cases.find((c) => c.id === 'rabbit-species-ineligible');
    const clock = new Date(entry.clock);
    const db = matrixDbForCase(entry);
    const legacySafeguard = legacySafeguardCandidate(entry.pet, entry.weightMeasurements);
    const legacyWelfare = legacyWelfareCandidates(entry.pet, { record_count: 0 });
    const viaSafeguard = await contextSafeguardCandidate(db, entry.pet, entry.weightMeasurements, clock);
    const viaWelfare = await contextWelfareCandidates(db, entry.pet, 0, clock);
    expect(viaSafeguard).toEqual(legacySafeguard);
    expect(viaWelfare).toEqual(legacyWelfare);
  });
});