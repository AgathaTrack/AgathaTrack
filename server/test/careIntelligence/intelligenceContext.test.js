import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { ELIGIBILITY_RULE } from '../../lib/careIntelligence/eligibility.js';

function fakeDb(responses = {}) {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('FROM pets')) return { rows: responses.pet ? [responses.pet] : [] };
      if (sql.includes('FROM care_items')) return { rows: responses.care || [] };
      if (sql.includes('FROM weight_entries')) return { rows: responses.weight || [] };
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

const dog = { id: 'p1', species: 'dog', date_of_birth: '2024-01-31', passed_away: false, name: 'Rex' };

describe('buildIntelligenceContext (01B)', () => {
  test('loads only the sources the requested rules declare', async () => {
    const db = fakeDb({ pet: dog, care: [] });
    await buildIntelligenceContext(db, 'p1', { rules: [ELIGIBILITY_RULE.S1], clock: new Date('2026-06-01T00:00:00Z') });
    expect(db.calls.map((c) => c.sql).some((s) => s.includes('FROM care_items'))).toBe(true);
    expect(db.calls.map((c) => c.sql).some((s) => s.includes('FROM weight_entries'))).toBe(false);
  });

  test('uses the injected clock for age and does not write', async () => {
    const db = fakeDb({ pet: { ...dog, date_of_birth: '2026-01-31' } });
    const ctx = await buildIntelligenceContext(db, 'p1', { rules: [], clock: new Date('2026-02-01T00:00:00Z') });
    expect(ctx.ageMonths).toBe(0);
    expect(db.calls.every((c) => /^\s*SELECT/i.test(c.sql))).toBe(true);
  });

  test('a missing pet gives unknown age and no eligibility', async () => {
    const db = fakeDb({});
    const ctx = await buildIntelligenceContext(db, 'nope', { rules: [ELIGIBILITY_RULE.S2], clock: new Date('2026-06-01') });
    expect(ctx.pet).toBeNull();
    expect(ctx.ageMonths).toBeNull();
    expect(ctx.eligible[ELIGIBILITY_RULE.S2]).toBe(false);
  });

  test('rejects an invalid clock', async () => {
    await expect(buildIntelligenceContext(fakeDb({ pet: dog }), 'p1', { rules: [], clock: 'today' })).rejects.toThrow(TypeError);
  });
});

describe('unknown rules fail closed (review fix)', () => {
  test('a rule with no declared source map is rejected, not evaluated on partial facts', async () => {
    await expect(
      buildIntelligenceContext(fakeDb({ pet: dog }), 'p1', { rules: ['rhythm'], clock: new Date('2026-06-01') }),
    ).rejects.toThrow(TypeError);
  });
});
