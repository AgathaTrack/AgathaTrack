/**
 * Mandatory checked-out-client transaction runner.
 * Acquire once; begin/commit/rollback/release once. No pool.query fallback.
 */
export class TransactionAbortedError extends Error {
  constructor(message = 'Transaction was rolled back before commit') {
    super(message);
    this.name = 'TransactionAbortedError';
  }
}

/**
 * @template T
 * @param {import('pg').Pool} pool
 * @param {(client: import('pg').PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
function isPgPool(db) {
  return Boolean(db && typeof db.connect === 'function' && typeof db.totalCount === 'number');
}

function isCheckedOutPoolClient(db) {
  // node-pg PoolClient is already connected; caller owns BEGIN/COMMIT (e.g. seed.js).
  return Boolean(
    db
    && typeof db.query === 'function'
    && typeof db.release === 'function'
    && !isPgPool(db),
  );
}

/**
 * Lock a pet row for intelligence / eligibility mutations (shared with profile writes).
 * @param {import('pg').PoolClient} client
 * @param {string} petId
 */
export async function withPetRowLock(client, petId) {
  const { lockPetRowForIntelligence } = await import('../careIntelligence/petIntelligenceLock.js');
  return lockPetRowForIntelligence(client, petId);
}

/**
 * @template T
 * @param {import('pg').Pool | import('pg').PoolClient} pool
 * @param {(client: import('pg').PoolClient) => Promise<T>} fn
 * @param {{
 *   commitGuard?: () => void,
 *   onClient?: (client: import('pg').PoolClient) => void,
 *   onBeforeRelease?: (client: import('pg').PoolClient) => Promise<void> | void,
 * }} [options]
 */
export async function withTransaction(pool, fn, options = {}) {
  if (!pool) {
    throw new Error('withTransaction requires a pool');
  }
  if (isCheckedOutPoolClient(pool)) {
    if (options.commitGuard) {
      options.commitGuard();
    }
    return fn(pool);
  }
  if (typeof pool.connect !== 'function') {
    throw new Error('withTransaction requires a pg.Pool with connect()');
  }

  const client = await pool.connect();
  if (options.onClient) {
    options.onClient(client);
  }
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    if (options.commitGuard) {
      options.commitGuard();
    }
    const commitResult = await client.query('COMMIT');
    if (commitResult?.command !== 'COMMIT') {
      throw new TransactionAbortedError();
    }
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      if (err && typeof err === 'object') {
        err.rollbackError = rollbackErr;
      }
    }
    throw err;
  } finally {
    if (options.onBeforeRelease) {
      try {
        await options.onBeforeRelease(client);
      } catch {
        // release must still run
      }
    }
    client.release();
  }
}
