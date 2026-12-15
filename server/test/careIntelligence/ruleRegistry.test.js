import {
  RULE_REGISTRY,
  validateRuleRegistryEntry,
  getRuleById,
  FRESHNESS_TTL_PRESETS,
} from '../../lib/careIntelligence/ruleRegistry.js';

const EXPECTED_RULE_IDS = [
  'routine.weight_monitoring',
  'routine.dental_review',
  'routine.wellness_review',
  'routine.parasite_prevention',
  'observation.weight_trend',
  'safeguard.weight_decline',
  'welfare.microchip',
  'welfare.neuter',
  'welfare.vaccination',
];

describe('care intelligence rule registry (01A inventory)', () => {
  test('exports exactly nine stable ruleIds', () => {
    const ids = RULE_REGISTRY.map((r) => r.ruleId);
    expect(ids).toHaveLength(9);
    expect(new Set(ids).size).toBe(9);
    expect([...ids].sort()).toEqual([...EXPECTED_RULE_IDS].sort());
  });

  test('every entry passes schema validation', () => {
    for (const entry of RULE_REGISTRY) {
      const result = validateRuleRegistryEntry(entry);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        throw new Error(`${entry.ruleId}: ${result.errors.join('; ')}`);
      }
    }
  });

  test('getRuleById resolves known ids', () => {
    for (const ruleId of EXPECTED_RULE_IDS) {
      expect(getRuleById(ruleId)?.ruleId).toBe(ruleId);
    }
    expect(getRuleById('missing.rule')).toBeNull();
  });

  test('no duplicate legacy dedupe key templates across rules', () => {
    const seen = new Map();
    for (const entry of RULE_REGISTRY) {
      for (const alias of entry.legacyDedupeKeys ?? []) {
        expect(seen.has(alias)).toBe(false);
        seen.set(alias, entry.ruleId);
      }
    }
  });

  test('validator rejects malformed nested contract fields', () => {
    const base = RULE_REGISTRY[0];
    const bad = { ...base, minAgeMonthsShipped: -1 };
    const result = validateRuleRegistryEntry(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('minAgeMonthsShipped'))).toBe(true);
    }
  });

  test('every rule has an approved freshness TTL (R-033)', () => {
    const expected = {
      'routine.weight_monitoring': 'P1D',
      'routine.dental_review': 'P1D',
      'routine.wellness_review': 'P1D',
      'routine.parasite_prevention': 'P1D',
      'observation.weight_trend': 'P1D',
      'safeguard.weight_decline': 'PT6H',
      'welfare.microchip': 'P1D',
      'welfare.neuter': 'P1D',
      'welfare.vaccination': 'P1D',
    };
    for (const entry of RULE_REGISTRY) {
      expect(entry.freshnessTtl).toBe(expected[entry.ruleId]);
    }
    expect(FRESHNESS_TTL_PRESETS.safeguard).toBe('PT6H');
    for (const ttl of [null, 'PT0M', 'P0D', 'P1W']) {
      expect(validateRuleRegistryEntry({ ...RULE_REGISTRY[0], freshnessTtl: ttl }).ok).toBe(false);
    }
  });

  test('shipped S6 projection: rhythm rules project to the inbox', () => {
    for (const ruleId of ['routine.weight_monitoring', 'routine.dental_review', 'routine.wellness_review']) {
      const rule = getRuleById(ruleId);
      expect(rule.projectToInbox).toBe(true);
      expect(rule.surfaces).toEqual(expect.arrayContaining(['for_you', 'notifications_inbox']));
    }
  });

  test('welfare sources match the evaluator facts and profile triggers', () => {
    const sourceIds = (ruleId) => getRuleById(ruleId).sources.map((s) => s.id);
    expect(sourceIds('welfare.microchip')).toEqual(
      expect.arrayContaining(['pets.identification_status', 'pets.chip_id', 'pets.chip_dismissed']),
    );
    expect(sourceIds('welfare.neuter')).toEqual(
      expect.arrayContaining(['pets.neuter_status', 'pets.neuter_dismissed']),
    );
    for (const ruleId of ['welfare.microchip', 'welfare.neuter', 'welfare.vaccination']) {
      const rule = getRuleById(ruleId);
      expect(rule.triggersShipped.some((t) => t.includes('profile PUT'))).toBe(true);
      const plansVaccinationTrigger = rule.triggersPlanned.some((t) => t.startsWith('vaccination_record_write'));
      expect(plansVaccinationTrigger).toBe(ruleId === 'welfare.vaccination');
    }
  });

  test('date of birth is a source only on age-gated rules', () => {
    for (const entry of RULE_REGISTRY) {
      const hasDob = entry.sources.some((s) => s.id === 'pets.date_of_birth');
      expect(hasDob).toBe(entry.minAgeMonthsShipped > 0);
    }
  });

  test('shared registry values are frozen', () => {
    const rule = getRuleById('routine.dental_review');
    expect(Object.isFrozen(rule.surfaces)).toBe(true);
    expect(Object.isFrozen(rule.triggersShipped)).toBe(true);
    expect(Object.isFrozen(rule.sources[0])).toBe(true);
  });
});
