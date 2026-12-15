/**
 * Pure freshness decision for ensureFresh (01C slice 3).
 *
 * A stored evaluation is reused only when all of these hold:
 *  - it has a successful evaluation (evaluated_at),
 *  - the family has an approved TTL (a null TTL means evaluate on every read),
 *  - the TTL has not expired,
 *  - no declared source changed after evaluated_at (no-regression rule R-033).
 */

const DURATION = /^P(?=\d|T\d)(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?)?$/;

/**
 * Parse the registry's ISO 8601 subset (P<n>D, PT<n>H, PT<n>M) to milliseconds.
 * @param {string | null | undefined} iso
 * @returns {number | null} null when the TTL is not set
 */
export function parseFreshnessTtlMs(iso) {
  if (iso == null) return null;
  const m = DURATION.exec(String(iso));
  if (!m || iso === 'P' || iso === 'PT') {
    throw new Error(`unsupported freshness TTL: ${iso}`);
  }
  const days = Number(m[1] || 0);
  const hours = Number(m[2] || 0);
  const minutes = Number(m[3] || 0);
  return ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
}

/**
 * @param {{
 *   evaluatedAt: Date | null,
 *   ttl: string | null,
 *   latestSourceWriteAt: Date | null,
 *   now: Date,
 * }} input
 * @returns {{ fresh: boolean, reason: 'never_evaluated' | 'no_approved_ttl' | 'ttl_expired' | 'source_changed' | 'fresh' }}
 */
export function decideFreshness({ evaluatedAt, ttl, latestSourceWriteAt, now }) {
  if (!evaluatedAt) return { fresh: false, reason: 'never_evaluated' };
  const ttlMs = parseFreshnessTtlMs(ttl);
  if (ttlMs == null) return { fresh: false, reason: 'no_approved_ttl' };
  if (latestSourceWriteAt && latestSourceWriteAt.getTime() > evaluatedAt.getTime()) {
    return { fresh: false, reason: 'source_changed' };
  }
  if (now.getTime() - evaluatedAt.getTime() >= ttlMs) {
    return { fresh: false, reason: 'ttl_expired' };
  }
  return { fresh: true, reason: 'fresh' };
}
