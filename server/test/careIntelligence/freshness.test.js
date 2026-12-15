import { decideFreshness, parseFreshnessTtlMs } from '../../lib/careIntelligence/freshness.js';

const T0 = new Date('2026-12-15T10:00:00Z');
const hours = (h) => new Date(T0.getTime() + h * 3600 * 1000);

describe('parseFreshnessTtlMs', () => {
  it('parses the registry subset', () => {
    expect(parseFreshnessTtlMs('P1D')).toBe(24 * 3600 * 1000);
    expect(parseFreshnessTtlMs('PT6H')).toBe(6 * 3600 * 1000);
    expect(parseFreshnessTtlMs('PT30M')).toBe(30 * 60 * 1000);
    expect(parseFreshnessTtlMs(null)).toBeNull();
  });

  it('rejects unsupported durations instead of guessing', () => {
    expect(() => parseFreshnessTtlMs('P')).toThrow(/unsupported/);
    expect(() => parseFreshnessTtlMs('P1W')).toThrow(/unsupported/);
  });
});

describe('decideFreshness', () => {
  it('re-evaluates when never evaluated', () => {
    expect(decideFreshness({ evaluatedAt: null, ttl: 'P1D', latestSourceWriteAt: null, now: T0 }))
      .toEqual({ fresh: false, reason: 'never_evaluated' });
  });

  it('evaluates on every read when the TTL is not approved (null)', () => {
    expect(decideFreshness({ evaluatedAt: T0, ttl: null, latestSourceWriteAt: null, now: hours(0) }))
      .toEqual({ fresh: false, reason: 'no_approved_ttl' });
  });

  it('reuses a fresh evaluation inside the TTL', () => {
    expect(decideFreshness({ evaluatedAt: T0, ttl: 'P1D', latestSourceWriteAt: null, now: hours(5) }))
      .toEqual({ fresh: true, reason: 'fresh' });
  });

  it('re-evaluates at exactly the TTL boundary and after it', () => {
    expect(decideFreshness({ evaluatedAt: T0, ttl: 'PT6H', latestSourceWriteAt: null, now: hours(6) }).reason)
      .toBe('ttl_expired');
  });

  it('re-evaluates when a source changed after evaluated_at, even inside the TTL (R-033)', () => {
    expect(decideFreshness({ evaluatedAt: T0, ttl: 'P1D', latestSourceWriteAt: hours(1), now: hours(2) }))
      .toEqual({ fresh: false, reason: 'source_changed' });
  });

  it('ignores a source write older than the evaluation', () => {
    expect(decideFreshness({ evaluatedAt: T0, ttl: 'P1D', latestSourceWriteAt: hours(-1), now: hours(2) }).fresh)
      .toBe(true);
  });
});

describe('parseFreshnessTtlMs strictness', () => {
  it('rejects a bare T designator', () => {
    expect(() => parseFreshnessTtlMs('P1DT')).toThrow(/unsupported/);
    expect(() => parseFreshnessTtlMs('PT')).toThrow(/unsupported/);
  });
});
