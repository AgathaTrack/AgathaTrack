import {
  RULE_REGISTRY,
  validateRuleRegistryEntry,
  getRuleById,
  FRESHNESS_TTL,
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
    for (const entry of RULE_REGISTRY) {
      expect(Object.values(FRESHNESS_TTL)).toContain(entry.freshnessTtl);
    }
    expect(getRuleById('safeguard.weight_decline').freshnessTtl).toBe(FRESHNESS_TTL.safeguard);
    const bad = validateRuleRegistryEntry({ ...RULE_REGISTRY[0], freshnessTtl: null });
    expect(bad.ok).toBe(false);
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
      expect(rule.triggersPlanned.some((t) => t.includes('vaccination') && ruleId !== 'welfare.vaccination')).toBe(false);
    }
  });
});
