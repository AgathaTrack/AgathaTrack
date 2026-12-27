/**
 * Pet-scoped row lock for intelligence mutations racing profile updates (HF-2 / FR-01 prelude).
 */

import { withTransaction } from '../db/withTransaction.js';
import { recordContention, recordFailure } from './reconciliationMetrics.js';

/**
 * @param {import('pg').PoolClient | import('pg').Pool} db
 * @param {string} petId
 * @returns {Promise<Record<string, unknown> | null>}
 */
export async function lockPetRowForIntelligence(db, petId) {
  const result = await db.query(
    'SELECT * FROM pets WHERE id = $1 FOR UPDATE',
    [petId],
  );
  return result.rows[0] || null;
}

/**
 * @template T
 * @param {import('pg').Pool} pool
 * @param {string} petId
 * @param {(db: import('pg').PoolClient, pet: Record<string, unknown>) => Promise<T>} fn
 * @returns {Promise<{ pet: Record<string, unknown> | null, result: T | null }>}
 */
export async function runWithLockedPet(pool, petId, fn) {
  // 01C: every caller of this helper (GET paths, S1/S2 job) now uses the shared
  // advisory-first writer, so ci:<pet> is always taken before the pet row lock.
  return withPetIntelligenceWriter(pool, petId, fn);
}
/**
 * Lock key for the per-pet intelligence writer. Acquired BEFORE any family or
 * pet/domain row lock (01C FR-01 order: advisory ci:<pet> → sorted families → rows).
 * @param {string} petId
 */
export function petIntelligenceAdvisoryKey(petId) {
  return `ci:${petId}`;
}

/** FR-01 per-family key (evaluation / GET family id, sorted before row locks). */
export function careFamilyAdvisoryKey(petId, family) {
  return `care-family:${petId}:${family}`;
}

/**
 * @param {import('pg').PoolClient} client
 * @param {string} petId
 * @param {readonly string[]} families unique families, any order
 */
export async function acquireCareFamilyAdvisoryLocks(client, petId, families) {
  const sorted = [...new Set(families)].filter(Boolean).sort();
  for (const family of sorted) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [careFamilyAdvisoryKey(petId, family)]);
  }
}

/**
 * Shared transactional writer for system-derived intelligence state (01C).
 *
 * - Pool input: checks out one client, BEGIN, takes advisory lock, takes the pet row
 *   lock, rereads the pet, runs fn(client, pet), COMMIT (ROLLBACK on error), release.
 * - Checked-out client input: the caller already owns the transaction. No nested
 *   BEGIN is issued; the same lock order is applied inside it.
 *
 * Callers must not acquire the pet row lock before calling this helper, because the
 * advisory lock must come first. Migrating existing row-lock-first callers is tracked
 * in the 01C PR body.
 *
 * @template T
 * @param {import('pg').Pool | import('pg').PoolClient} db
 * @param {string} petId
 * @param {(client: import('pg').PoolClient, pet: Record<string, unknown>) => Promise<T>} fn
 * @returns {Promise<{ pet: Record<string, unknown> | null, result: T | null }>}
 */
/**
 * @param {{ lockTimeoutMs?: number }} [opts] bounded wait; maps lock timeouts to INTELLIGENCE_LOCK_TIMEOUT
 */
export async function withPetIntelligenceWriter(db, petId, fn, opts = {}) {
  return withTransaction(
    db,
    (client) => runLockedPetWriter(client, petId, fn, opts),
    {
      commitGuard: opts.commitGuard,
      onClient: opts.onClient,
      onBeforeRelease: opts.onBeforeRelease,
    },
  );
}

function rethrowIntelligenceLockTimeout(err, bounded) {
  if (
    bounded
    && (err?.code === '55P03' || err?.code === 'INTELLIGENCE_LOCK_TIMEOUT')
  ) {
    recordContention();
    const timeoutErr = new Error('pet_intelligence_lock_timeout');
    timeoutErr.code = 'INTELLIGENCE_LOCK_TIMEOUT';
    throw timeoutErr;
  }
  throw err;
}

async function runLockedPetWriter(client, petId, fn, opts = {}) {
  const key = petIntelligenceAdvisoryKey(petId);
  const families = Array.isArray(opts.families) ? opts.families : [];
  const timeoutMs = opts.lockTimeoutMs;
  const bounded = timeoutMs != null && Number.isFinite(timeoutMs) && timeoutMs > 0;
  const statementTimeoutMs = opts.statementTimeoutMs;
  const statementBounded = statementTimeoutMs != null && Number.isFinite(statementTimeoutMs) && statementTimeoutMs > 0;
  try {
    if (statementBounded) {
      await client.query(`SET LOCAL statement_timeout = '${Math.floor(statementTimeoutMs)}ms'`);
    }
    if (bounded) {
      const boundedMs = Math.floor(timeoutMs);
      await client.query(`SET LOCAL lock_timeout = '${boundedMs}ms'`);
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
    await acquireCareFamilyAdvisoryLocks(client, petId, families);
    const pet = await lockPetRowForIntelligence(client, petId);
    if (!pet) {
      return { pet: null, result: null };
    }
    const result = await fn(client, pet);
    return { pet, result };
  } catch (err) {
    rethrowIntelligenceLockTimeout(err, bounded);
  }
}

/**
 * Advisory lock only — for pet create before the row exists (FR-01 order).
 * @param {import('pg').PoolClient} db
 * @param {string} petId
 */
export async function acquirePetIntelligenceAdvisoryLock(db, petId) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [petIntelligenceAdvisoryKey(petId)]);
}

/** Enforced allow-list of failure codes. Never free text, never payloads. */
export const EVALUATION_FAILURE_CODES = Object.freeze([
  'timeout',
  'unavailable',
  'source_error',
  'evaluator_error',
  'unknown',
]);

/**
 * Record a successful evaluation for one family. Only success advances evaluated_at.
 * @param {import('pg').PoolClient} db
 * @param {string} petId
 * @param {string} family
 * @param {{ engineVersion: string, outcomeDigest: string }} meta
 */
export async function recordEvaluationSuccess(db, petId, family, { engineVersion, outcomeDigest }) {
  await db.query(
    `INSERT INTO intelligence_evaluations
       (pet_id, rule_family, evaluated_at, engine_version, outcome_digest, last_attempt_at, last_error, attempts)
     VALUES ($1, $2, NOW(), $3, $4, NOW(), NULL, 0)
     ON CONFLICT (pet_id, rule_family) DO UPDATE SET
       evaluated_at = NOW(),
       engine_version = EXCLUDED.engine_version,
       outcome_digest = EXCLUDED.outcome_digest,
       last_attempt_at = NOW(),
       last_error = NULL,
       attempts = 0`,
    [petId, family, engineVersion, outcomeDigest],
  );
}

/**
 * Record a failed attempt. Runs on the pool in its own short transaction under the same
 * per-pet advisory lock as the writer, so it serialises with successful writers. It never
 * touches evaluated_at, and it only updates a row whose last success is older than this attempt,
 * so a late failure cannot overwrite metadata from a newer success.
 * Codes come only from EVALUATION_FAILURE_CODES; any other value is stored as 'unknown'.
 * @param {import('pg').Pool} pool
 * @param {string} petId
 * @param {string} family
 * @param {string} code
 * @param {{ attemptStartedAt: Date }} opts time the failed attempt began
 */
export async function recordEvaluationFailure(pool, petId, family, code, { attemptStartedAt }) {
  recordFailure();
  await writeEvaluationFailure(pool, petId, family, code, { attemptStartedAt, blocking: true });
}

/**
 * Record failure without waiting on the writer lock (01C GET budget). No-op when ci:<pet> is busy.
 * @param {import('pg').Pool} pool
 */
export async function recordEvaluationFailureBestEffort(pool, petId, family, code, { attemptStartedAt }) {
  await writeEvaluationFailure(pool, petId, family, code, { attemptStartedAt, blocking: false });
}

async function writeEvaluationFailure(pool, petId, family, code, { attemptStartedAt, blocking }) {
  const isPool = typeof pool.connect === 'function' && typeof pool.totalCount === 'number';
  if (!isPool) {
    throw new Error('recordEvaluationFailure requires the pool, not a transaction client');
  }
  if (!(attemptStartedAt instanceof Date) || Number.isNaN(attemptStartedAt.getTime())) {
    throw new Error('recordEvaluationFailure requires attemptStartedAt');
  }
  const safeCode = EVALUATION_FAILURE_CODES.includes(code) ? code : 'unknown';
  await withTransaction(pool, async (client) => {
    if (blocking) {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [petIntelligenceAdvisoryKey(petId)]);
    } else {
      const locked = await client.query(
        'SELECT pg_try_advisory_xact_lock(hashtext($1)) AS acquired',
        [petIntelligenceAdvisoryKey(petId)],
      );
      if (!locked.rows[0]?.acquired) return;
    }
    await client.query(
      `INSERT INTO intelligence_evaluations
         (pet_id, rule_family, last_attempt_at, last_failure_at, last_error, attempts)
       VALUES ($1, $2, NOW(), NOW(), $3, 1)
       ON CONFLICT (pet_id, rule_family) DO UPDATE SET
         last_attempt_at = NOW(),
         last_failure_at = NOW(),
         last_error = EXCLUDED.last_error,
         attempts = intelligence_evaluations.attempts + 1
       WHERE intelligence_evaluations.evaluated_at IS NULL
          OR intelligence_evaluations.evaluated_at < $4`,
      [petId, family, safeCode, attemptStartedAt],
    );
  });
}
