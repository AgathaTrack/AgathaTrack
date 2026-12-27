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
import {
  recordFreshnessLagMs,
  recordReconcile,
  recordTimeout,
} from './reconciliationMetrics.js';
import { TransactionAbortedError } from '../db/withTransaction.js';

const REGISTRY_ENGINE_VERSION = '1.0.0';

/** Default synchronous reconcile budget on GET paths (ms). */
export const ENSURE_FRESH_BUDGET_MS = 15_000;

/** Max wait for a cancel connection after budget expiry (not charged to reconcile budget). */
const CANCEL_BACKEND_CONNECT_MS = 500;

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

function assertBudgetOpen(budgetExpired) {
  if (budgetExpired()) {
    throw new IntelligenceUnavailableError('Reconciliation time budget exceeded');
  }
}

/**
 * Freshness gate + reconcile when stale. Caller must already hold ci:<pet> and pet row lock.
 * @template T
 */
export async function ensureFreshOnLockedClient(db, pet, family, {
  clock,
  reconcile,
  readStored,
  budgetExpired = () => false,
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
    if (evaluatedAt) {
      recordFreshnessLagMs(attemptStartedAt.getTime() - evaluatedAt.getTime());
    }
    const result = await readStored(db, pet);
    return { result, reused: true };
  }

  assertBudgetOpen(budgetExpired);
  const result = await reconcile(db, pet);
  assertBudgetOpen(budgetExpired);
  await recordEvaluationSuccess(db, petId, family, {
    engineVersion: REGISTRY_ENGINE_VERSION,
    outcomeDigest: outcomeDigest(result),
  });
  recordReconcile({ family });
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
  let budgetExpiredFlag = false;
  const budgetExpired = () => budgetExpiredFlag;
  const commitGuard = () => {
    if (budgetExpiredFlag) {
      throw new TransactionAbortedError('ensure_fresh_budget_expired');
    }
  };

  /** @type {import('pg').PoolClient | null} */
  let writerClient = null;
  /** @type {(() => void) | null} */
  let writerErrorHandler = null;
  /** Checked out only after budget expiry so GETs do not hold two pool slots. */
  /** @type {import('pg').PoolClient | null} */
  let cancelClient = null;
  /** @type {Promise<import('pg').PoolClient | null> | null} */
  let cancelClientConnect = null;

  const acquireCancelClient = async () => {
    if (cancelClient) return cancelClient;
    if (!pool || typeof pool.connect !== 'function') return null;
    if (!cancelClientConnect) {
      cancelClientConnect = Promise.race([
        pool.connect(),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('cancel_connect_timeout')), CANCEL_BACKEND_CONNECT_MS);
        }),
      ])
        .then((client) => {
          cancelClient = client;
          return client;
        })
        .catch(() => null)
        .finally(() => {
          cancelClientConnect = null;
        });
    }
    return cancelClientConnect;
  };

  const cancelWriterBackend = async () => {
    const pid = writerClient?.processID;
    if (!pid) return;
    const client = await acquireCancelClient();
    if (!client) return;
    try {
      await client.query('SELECT pg_cancel_backend($1)', [pid]);
    } catch {
      // cancellation is best-effort
    }
  };

  const run = withPetIntelligenceWriter(pool, petId, async (db, pet) => {
    if (!pet) return null;
    assertBudgetOpen(budgetExpired);
    const { result } = await ensureFreshOnLockedClient(db, pet, family, {
      clock: attemptStartedAt,
      reconcile,
      readStored,
      budgetExpired,
    });
    return result;
  }, {
    families: [family],
    commitGuard,
    statementTimeoutMs: budgetMs,
    onClient: (client) => {
      writerClient = client;
      if (typeof client.on === 'function') {
        writerErrorHandler = () => {};
        client.on('error', writerErrorHandler);
      }
    },
    onBeforeRelease: async () => {
      if (budgetExpiredFlag) {
        await cancelWriterBackend();
      }
      if (writerClient && writerErrorHandler) {
        writerClient.removeListener('error', writerErrorHandler);
        writerErrorHandler = null;
      }
    },
  });

  let timeoutHandle;
  const timeout = new Promise((_, reject) => {
    timeoutHandle = setTimeout(() => {
      void (async () => {
        budgetExpiredFlag = true;
        await cancelWriterBackend();
        reject(new IntelligenceUnavailableError('Reconciliation time budget exceeded'));
      })();
    }, budgetMs);
  });

  try {
    return await Promise.race([run, timeout]);
  } catch (err) {
    const code = classifyFailure(err);
    if (code === 'timeout') {
      recordTimeout();
    }
    if (['unavailable', 'evaluator_error', 'timeout', 'source_error'].includes(code)) {
      const safe = code === 'timeout' ? 'timeout' : code === 'evaluator_error' ? 'evaluator_error' : 'unavailable';
      if (code === 'timeout') {
        void recordEvaluationFailureBestEffort(pool, petId, family, safe, { attemptStartedAt })
          .catch(() => {});
      } else {
        await recordEvaluationFailure(pool, petId, family, safe, { attemptStartedAt });
      }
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
    run.catch(() => {});
    if (cancelClient) {
      cancelClient.release();
    }
  }
}