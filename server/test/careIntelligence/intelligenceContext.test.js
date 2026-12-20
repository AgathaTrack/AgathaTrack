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

  test('reuses a caller-supplied pet row without querying pets again', async () => {
    const db = fakeDb({ weight: [{ weight: 10, date: '2026-01-01' }] });
    await buildIntelligenceContext(db, 'p1', {
      rules: [ELIGIBILITY_RULE.S2],
      clock: new Date('2026-06-01T00:00:00Z'),
      pet: dog,
    });
    expect(db.calls.map((c) => c.sql).some((s) => s.includes('FROM pets'))).toBe(false);
    expect(db.calls.map((c) => c.sql).some((s) => s.includes('FROM weight_entries'))).toBe(true);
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
      buildIntelligenceContext(fakeDb({ pet: dog }), 'p1', { rules: ['not_a_rule'], clock: new Date('2026-06-01') }),
    ).rejects.toThrow(TypeError);
  });
});

describe('rhythm facts and required-source failures (R-035, R-037)', () => {
  test('rhythm loads the care projection including care_source for vet authority', async () => {
    const db = fakeDb({ pet: dog, care: [{ care_family: 'dental', care_source: 'vet_instruction', status: 'active' }] });
    const ctx = await buildIntelligenceContext(db, 'p1', { rules: [ELIGIBILITY_RULE.RHYTHM], clock: new Date('2026-06-01') });
    const careSql = db.calls.find((c) => c.sql.includes('FROM care_items')).sql;
    expect(careSql).toMatch(/care_source/);
    expect(ctx.careRows).toEqual([{ care_family: 'dental', care_source: 'vet_instruction', status: 'active' }]);
  });

  test('a failed required-source read rejects; it is never an empty source', async () => {
    const failing = {
      query: async (sql) => {
        if (sql.includes('FROM care_items')) throw new Error('connection reset');
        return { rows: sql.includes('FROM pets') ? [dog] : [] };
      },
    };
    await expect(
      buildIntelligenceContext(failing, 'p1', { rules: [ELIGIBILITY_RULE.S1], clock: new Date('2026-06-01') }),
    ).rejects.toThrow('connection reset');
  });

  test('a successful empty care read is an empty array, distinct from a failure', async () => {
    const ctx = await buildIntelligenceContext(fakeDb({ pet: dog, care: [] }), 'p1', {
      rules: [ELIGIBILITY_RULE.S1],
      clock: new Date('2026-06-01'),
    });
    expect(ctx.careRows).toEqual([]);
  });
});
