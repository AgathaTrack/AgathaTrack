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
const welfareGolden = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'welfareSafeguardGoldenExpected.json'), 'utf8'),
);

/** Each registry ruleId → harness that exercises it (this file or a named companion test). */
const REGISTRY_COVERAGE = {
  'routine.weight_monitoring': { harness: 'rhythm-parity', companion: false },
  'routine.dental_review': { harness: 'rhythm-dental-suppression', companion: false },
  'routine.wellness_review': { harness: 'rhythm-parity', companion: false },
  'observation.weight_trend': { harness: 's2-parity', companion: false },
  'routine.parasite_prevention': { harness: 's1-parity', companion: false },
  'safeguard.weight_decline': { harness: 'welfare-safeguard-golden', companion: true },
  'welfare.microchip': { harness: 'welfare-safeguard-golden', companion: true },
  'welfare.neuter': { harness: 'welfare-safeguard-golden', companion: true },
  'welfare.vaccination': { harness: 'welfare-safeguard-golden', companion: true },
};

const ACTIVE_RECURRING_DENTAL = [{
  care_family: 'dental',
  frequency: 'yearly',
  frequency_interval: 1,
  care_source: 'guardian',
  status: 'active',
  care_closed_reason: null,
}];

function stableRhythmCandidates(candidates) {
  return candidates.map((c) => c.suggestion_key).sort();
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

function rhythmCandidatesForEntry(entry, careItems = entry.careItems || []) {
  const clock = new Date(entry.clock);
  return evaluateCareRecommendationCandidates({
    pet: entry.pet,
    healthEntries: careItems,
    existingRecommendations: [],
    now: clock,
  });
}

describe('01C registry golden harness (manifest baseline)', () => {
  test('manifest pins 01C slice-1 baseline and post-slice delta PRs', () => {
    expect(manifest.baseline_commit).toBe('21997c56a23eced9bbcc241e904dd8bd8b185740');
    expect(manifest.delta_prs).toEqual(expect.arrayContaining([3107, 3124, 3141, 3150]));
  });

  test('registry coverage map lists a harness for every shipped ruleId', () => {
    const mapped = Object.keys(REGISTRY_COVERAGE).sort();
    const registry = RULE_REGISTRY.map((r) => r.ruleId).sort();
    expect(mapped).toEqual(registry);
    for (const { ruleId } of RULE_REGISTRY) {
      const row = REGISTRY_COVERAGE[ruleId];
      if (row.companion) {
        expect(manifest.companion_artifacts).toContain(
          'server/test/careIntelligence/intelligenceContextWelfareSafeguard.test.js',
        );
      } else {
        expect(row.harness).toBeTruthy();
      }
    }
  });
});

describe('rhythm and observation registry rules (adapter parity)', () => {
  const adult = matrix.cases.find((c) => c.id === 'adult-dog-material-decline');

  test('rhythm parity: context-loaded care rows match the same fixture rows (rhythm-parity)', async () => {
    const careItems = [];
    const entry = { ...adult, careItems };
    const clock = new Date(adult.clock);
    const db = matrixDbWithCareItems(entry);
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
    const direct = rhythmCandidatesForEntry(entry, careItems);
    expect(stableRhythmCandidates(viaContext)).toEqual(stableRhythmCandidates(direct));
    expect(stableRhythmCandidates(direct)).toContain('weight_monitoring_rhythm');
    expect(stableRhythmCandidates(direct)).toContain('wellness_review_rhythm');
  });

  test('rhythm dental suppression: recurring dental care removes dental_review only (rhythm-dental-suppression)', () => {
    const entry = { ...adult, careItems: ACTIVE_RECURRING_DENTAL };
    const keys = stableRhythmCandidates(rhythmCandidatesForEntry(entry));
    expect(keys).not.toContain('dental_review_rhythm');
    expect(keys).toContain('weight_monitoring_rhythm');
  });

  test('S1 parity: adapter care rows match independent fixture care items (s1-parity)', async () => {
    const careItems = ACTIVE_RECURRING_DENTAL;
    const entry = { ...adult, careItems };
    const clock = new Date(adult.clock);
    const db = matrixDbWithCareItems(entry);
    const ctx = await buildIntelligenceContext(db, adult.pet.id, {
      rules: [ELIGIBILITY_RULE.S1],
      clock,
      pet: adult.pet,
    });
    const directBaseline = evaluateS1MissingRecurringCare(adult.pet, careItems, clock);
    const viaAdapter = evaluateS1MissingRecurringCare(adult.pet, ctx.careRows, clock);
    expect(stableS1(viaAdapter)).toEqual(stableS1(directBaseline));
    expect(stableS1(directBaseline)).not.toBeNull();
  });

  test('S2 weight-trend parity on shared weight rows (s2-parity)', async () => {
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
    const legacyWeightRows = weightMeasurements
      .slice()
      .reverse()
      .map((row) => ({
        weight: row.weight,
        unit: row.unit,
        date: row.date,
        created_at: null,
      }));
    const directBaseline = evaluateS2WeightTrend(adult.pet, legacyWeightRows, clock);
    const viaAdapter = evaluateS2WeightTrend(adult.pet, ctx.weightRows || [], clock);
    expect(stableS2(viaAdapter)).toEqual(stableS2(directBaseline));
    expect(stableS2(directBaseline)).not.toBeNull();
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
  test('companion golden case matches committed baseline for adult-dog-material-decline', async () => {
    const entry = matrix.cases.find((c) => c.id === 'adult-dog-material-decline');
    const expected = welfareGolden.cases.find((c) => c.id === entry.id);
    expect(expected).toBeDefined();
    const vaccSummary = { record_count: entry.vaccinationRecordCount ?? 0 };
    const clock = new Date(entry.clock);
    const db = matrixDbForCase(entry);
    expect(legacySafeguardCandidate(entry.pet, entry.weightMeasurements)).toEqual(expected.safeguard);
    expect(legacyWelfareCandidates(entry.pet, vaccSummary)).toEqual(expected.welfare);
    expect(
      await contextSafeguardCandidate(db, entry.pet, entry.weightMeasurements, clock),
    ).toEqual(expected.safeguard);
    expect(await contextWelfareCandidates(db, entry.pet, entry.vaccinationRecordCount, clock)).toEqual(
      expected.welfare,
    );
  });
});

describe('adapter anti-resurrection (terminal and ineligible state)', () => {
  test('syncPendingRecommendations does not downgrade an accepted recommendation', async () => {
    const pet = matrix.cases[0].pet;
    const acceptedId = 'rec-accepted-1';
    const db = {
      queries: [],
      async query(sql) {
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