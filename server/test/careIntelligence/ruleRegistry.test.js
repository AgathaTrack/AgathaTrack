import {
  RULE_REGISTRY,
  validateRuleRegistryEntry,
  getRuleById,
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
});