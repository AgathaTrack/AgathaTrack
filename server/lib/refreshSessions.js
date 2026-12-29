import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';

import { signAccessToken, signRefreshToken, verifyRefreshToken } from './auth/tokens.js';
import { withTransaction } from './db/withTransaction.js';

/**
 * How long a just-rotated refresh token may be presented once more, for a client that never
 * received the reply (AUTHENTICATION-D-002). See `takeOverUnusedSuccessor` for the other conditions.
 */
export const REFRESH_REUSE_GRACE_SECONDS = 10;

export class RefreshSessionError extends Error {
  constructor(message, code = 'invalid') {
    super(message);
    this.name = 'RefreshSessionError';
    this.code = code;
  }
}

export function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * @param {import('pg').Pool} pool
 * @param {{ id: string, userId: string, refreshToken: string, familyId: string, rotatedFrom?: string | null }} params
 */
export async function insertRefreshSession(pool, {
  id,
  userId,
  refreshToken,
  familyId,
  rotatedFrom = null,
}) {
  const tokenHash = hashRefreshToken(refreshToken);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO refresh_sessions (id, user_id, token_hash, family_id, rotated_from, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, userId, tokenHash, familyId, rotatedFrom, expiresAt],
  );
}

/**
 * Issue a new access + refresh token pair and persist the refresh session.
 *
 * A password sign-in passes the hash it checked, so the session is refused if the password has
 * changed since, and a password change that follows sees the session and revokes it.
 * @param {import('pg').Pool} pool
 * @param {string} userId
 * @param {string} email
 * @param {{ verifiedPasswordHash?: string }} [options]
 */
export async function issueTokenPair(pool, userId, email, { verifiedPasswordHash } = {}) {
  const familyId = uuidv4();
  const sessionId = uuidv4();
  const refreshToken = signRefreshToken(userId, email, sessionId);
  const insert = (db) => insertRefreshSession(db, {
    id: sessionId,
    userId,
    refreshToken,
    familyId,
  });
  if (verifiedPasswordHash === undefined) {
    await insert(pool);
  } else {
    await withTransaction(pool, async (db) => {
      await lockUserSessions(db, userId);
      const current = await db.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
      if (current.rows[0]?.password_hash !== verifiedPasswordHash) {
        throw new RefreshSessionError('Password changed during sign-in', 'credentials_changed');
      }
      await insert(db);
    });
  }
  const accessToken = signAccessToken(userId, email);
  return { accessToken, refreshToken, familyId, sessionId };
}

/**
 * Makes sign-in, rotation and revocation of one person's sessions take turns. Without it a revocation
 * cannot see the successor an uncommitted rotation is inserting, and that session survives.
 * The revoking UPDATE must be a later statement, so that it reads what the rotation committed.
 *
 * Take it first in the transaction, before any session row lock.
 * @param {import('pg').PoolClient} db
 * @param {string} userId
 */
async function lockUserSessions(db, userId) {
  await db.query('SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
}

/**
 * @param {import('pg').Pool | import('pg').PoolClient} pool a client joins the caller's transaction
 * @param {string} userId
 */
export async function revokeAllUserRefreshSessions(pool, userId) {
  await withTransaction(pool, async (db) => {
    await lockUserSessions(db, userId);
    await db.query(
      `UPDATE refresh_sessions
          SET revoked_at = NOW()
        WHERE user_id = $1
          AND revoked_at IS NULL`,
      [userId],
    );
  });
}

/**
 * Revoke every refresh session for the user except the given session family.
 * @param {import('pg').Pool} pool
 * @param {string} userId
 * @param {string} keepFamilyId
 */
export async function revokeOtherUserRefreshSessions(pool, userId, keepFamilyId) {
  await withTransaction(pool, async (db) => {
    await lockUserSessions(db, userId);
    await db.query(
      `UPDATE refresh_sessions
          SET revoked_at = NOW()
        WHERE user_id = $1
          AND family_id <> $2
          AND revoked_at IS NULL`,
      [userId, keepFamilyId],
    );
  });
}

/**
 * @param {import('pg').Pool} pool
 * @param {string} refreshToken
 */
export async function lookupRefreshSessionFromToken(pool, refreshToken) {
  const payload = verifyRefreshToken(refreshToken);
  const result = await pool.query(
    `SELECT id, user_id, family_id, revoked_at, expires_at
       FROM refresh_sessions
      WHERE id = $1`,
    [payload.sid],
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  if (row.user_id !== payload.id) return null;
  return { payload, session: row };
}

/**
 * @param {import('pg').Pool} pool
 * @param {string} familyId
 */
export async function revokeRefreshSessionFamily(pool, familyId) {
  await pool.query(
    `UPDATE refresh_sessions
        SET revoked_at = NOW()
      WHERE family_id = $1
        AND revoked_at IS NULL`,
    [familyId],
  );
}

/**
 * Accept a rotated token once more when its reply was probably lost: it was rotated within the
 * grace window, and its only successor has never been used, revoked or replaced. That successor is
 * revoked, so if anyone does hold it, their next refresh is reuse and ends the whole family.
 *
 * Call with the session row locked.
 * @param {import('pg').PoolClient} db
 * @param {string} sessionId
 * @returns {Promise<boolean>} false when this is reuse
 */
async function takeOverUnusedSuccessor(db, sessionId) {
  const result = await db.query(
    `UPDATE refresh_sessions AS successor
        SET revoked_at = NOW()
       FROM refresh_sessions AS previous
      WHERE previous.id = $1
        AND previous.revoked_at > NOW() - make_interval(secs => $2)
        AND successor.rotated_from = previous.id
        AND successor.revoked_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM refresh_sessions AS other
           WHERE other.rotated_from = previous.id AND other.id <> successor.id
        )
      RETURNING successor.id`,
    [sessionId, REFRESH_REUSE_GRACE_SECONDS],
  );
  return result.rows.length === 1;
}

/**
 * Validate refresh JWT, rotate session, and return new token pair.
 * Detects reuse of revoked refresh tokens and revokes the session family, except for one retry
 * after a lost reply (`takeOverUnusedSuccessor`).
 * @param {import('pg').Pool} pool
 * @param {string} refreshToken
 */
export async function rotateRefreshToken(pool, refreshToken) {
  const payload = verifyRefreshToken(refreshToken);
  const tokenHash = hashRefreshToken(refreshToken);

  // The user lock makes simultaneous refreshes, sign-out and password changes take turns.
  const rotated = await withTransaction(pool, async (db) => {
    await lockUserSessions(db, payload.id);
    const result = await db.query(
      `SELECT id, user_id, token_hash, family_id, revoked_at, expires_at
         FROM refresh_sessions
        WHERE id = $1
          FOR UPDATE`,
      [payload.sid],
    );
    const session = result.rows[0];

    if (
      !session
      || session.user_id !== payload.id
      || session.token_hash !== tokenHash
      || new Date(session.expires_at) <= new Date()
    ) {
      throw new RefreshSessionError('Invalid or expired refresh token');
    }

    if (session.revoked_at) {
      if (!(await takeOverUnusedSuccessor(db, session.id))) {
        await revokeRefreshSessionFamily(db, session.family_id);
        // Returned, not thrown: a throw would roll the revocation back.
        return null;
      }
    } else {
      await db.query(
        'UPDATE refresh_sessions SET revoked_at = NOW() WHERE id = $1',
        [session.id],
      );
    }

    const sessionId = uuidv4();
    const newRefreshToken = signRefreshToken(payload.id, payload.email, sessionId);
    await insertRefreshSession(db, {
      id: sessionId,
      userId: payload.id,
      refreshToken: newRefreshToken,
      familyId: session.family_id,
      rotatedFrom: session.id,
    });
    return { refreshToken: newRefreshToken, familyId: session.family_id, sessionId };
  });

  if (!rotated) {
    throw new RefreshSessionError('Refresh token reuse detected', 'reuse');
  }
  return { accessToken: signAccessToken(payload.id, payload.email), ...rotated };
}
