import { isTtlReuseEnabled, mayReuseStoredEvaluation } from '../../lib/careIntelligence/ttlReuseFlag.js';

describe('TTL reuse kill switch', () => {
  it('is off by default, so every read evaluates', () => {
    expect(isTtlReuseEnabled({})).toBe(false);
    expect(mayReuseStoredEvaluation({ fresh: true }, {})).toBe(false);
  });

  it('is on only for an explicit true value', () => {
    expect(isTtlReuseEnabled({ CARE_INTELLIGENCE_TTL_REUSE: 'true' })).toBe(true);
    expect(isTtlReuseEnabled({ CARE_INTELLIGENCE_TTL_REUSE: '1' })).toBe(false);
    expect(mayReuseStoredEvaluation({ fresh: true }, { CARE_INTELLIGENCE_TTL_REUSE: 'true' })).toBe(true);
    expect(mayReuseStoredEvaluation({ fresh: false }, { CARE_INTELLIGENCE_TTL_REUSE: 'true' })).toBe(false);
  });
});
