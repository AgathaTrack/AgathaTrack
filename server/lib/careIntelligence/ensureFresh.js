import { createHash } from 'crypto';

import { decideFreshness } from './freshness.js';
import { evaluationFamilyTtl } from './evaluationFamily.js';
import { latestSourceWriteAt } from './sourceWatermark.js';
import { mayReuseStoredEvaluation } from './ttlReuseFlag.js';
import {
  recordEvaluationFailure,
  recordEvaluationFailureBestEffort,
  recordEvaluationSuccess,
  withPetIntelligenceWriter,
} from './petIntelligenceLock.js';

const REGISTRY_ENGINE_VERSION = '1.0.0';

/** Default synchronous reconcile budget on GET paths (ms). */
export const ENSURE_FRESH_BUDGET_MS = 15_000;

export class IntelligenceUnavailableError extends Error {
  constructor(message = 'Care intelligence temporarily unavailable') {
    super(message);
    this.name = 'IntelligenceUnavailableError';
    this.code = 'INTELLIGENCE_UNAVAILABLE';
  }
}

async function loadEvaluationRow(db, petId, family) {
  const result = await db.query(
    `SELECT evaluated_at FROM intelligence_evaluations
     WHERE pet_id = $1 AND rule_family = $2`,
    [petId, family],
  );
  const row = result.rows[0];
  if (!row?.evaluated_at) return { evaluatedAt: null };
  return { evaluatedAt: new Date(row.evaluated_at) };
}

function outcomeDigest(result) {
  return createHash('sha256').update(JSON.stringify(result ?? null)).digest('hex').slice(0, 32);
}

function classifyFailure(err) {
  if (err instanceof IntelligenceUnavailableError) {
    if (String(err.message || '').includes('time budget exceeded')) return 'timeout';
    return 'unavailable';
  }
  if (err?.code === 'INTELLIGENCE_UNAVAILABLE' || err?.code === 'SOURCE_UNAVAILABLE') {
    return 'unavailable';
  }
  return 'evaluator_error';
}

/**
 * Freshness gate + reconcile when stale. Caller must already hold ci:<pet> and pet row lock.
 * @template T
 */
export async function ensureFreshOnLockedClient(db, pet, family, {
  clock,
  reconcile,
  readStored,
}) {
  const attemptStartedAt = clock instanceof Date && !Number.isNaN(clock.getTime()) ? clock : new Date();
  const ttl = evaluationFamilyTtl(family);
  const petId = pet.id;

  const watermark = await latestSourceWriteAt(db, petId, family);
  let { evaluatedAt } = await loadEvaluationRow(db, petId, family);
  const reloaded = await loadEvaluationRow(db, petId, family);
  evaluatedAt = reloaded.evaluatedAt ?? evaluatedAt;

  const decision = decideFreshness({
    evaluatedAt,
    ttl,
    latestSourceWriteAt: watermark,
    now: attemptStartedAt,
  });

  if (mayReuseStoredEvaluation(decision)) {
    const result = await readStored(db, pet);
    return { result, reused: true };
  }

  const result = await reconcile(db, pet);
  await recordEvaluationSuccess(db, petId, family, {
    engineVersion: REGISTRY_ENGINE_VERSION,
    outcomeDigest: outcomeDigest(result),
  });
  return { result, reused: false };
}

/**
 * @template T
 * @param {import('pg').Pool} pool
 * @param {string} petId
 * @param {string} family
 * @param {{
 *   clock?: Date,
 *   reconcile: (db: import('pg').PoolClient, pet: object) => Promise<T>,
 *   readStored: (db: import('pg').PoolClient, pet: object) => Promise<T>,
 *   budgetMs?: number,
 * }} opts
 */
export async function ensureFresh(pool, petId, family, {
  clock, reconcile, readStored, budgetMs = ENSURE_FRESH_BUDGET_MS,
}) {
  const attemptStartedAt = clock instanceof Date && !Number.isNaN(clock.getTime()) ? clock : new Date();

  const run = withPetIntelligenceWriter(pool, petId, async (db, pet) => {
    if (!pet) return null;
    const { result } = await ensureFreshOnLockedClient(db, pet, family, {
      clock: attemptStartedAt,
      reconcile,
      readStored,
    });
    return result;
  });

  let timeoutHandle;
  const timeout = new Promise((_, reject) => {
    timeoutHandle = setTimeout(
      () => reject(new IntelligenceUnavailableError('Reconciliation time budget exceeded')),
      budgetMs,
    );
  });

  try {
    return await Promise.race([run, timeout]);
  } catch (err) {
    const code = classifyFailure(err);
    if (['unavailable', 'evaluator_error', 'timeout', 'source_error'].includes(code)) {
      const safe = code === 'timeout' ? 'timeout' : code === 'evaluator_error' ? 'evaluator_error' : 'unavailable';
      const record = code === 'timeout' ? recordEvaluationFailureBestEffort : recordEvaluationFailure;
      await record(pool, petId, family, safe, { attemptStartedAt });
    }
    if (err instanceof IntelligenceUnavailableError || code === 'unavailable') {
      throw new IntelligenceUnavailableError();
    }
    if (err?.code === '42703' || err?.code === '42P01') {
      throw new IntelligenceUnavailableError();
    }
    throw err;
  } finally {
    clearTimeout(timeoutHandle);
  }
}