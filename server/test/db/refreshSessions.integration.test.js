/**
 * Real-PostgreSQL checks for refresh token rotation, reuse and the lost-reply retry (AUTHENTICATION-R-003).
 * Requires the migrated dev database (PGUSER/PGPASSWORD/PGHOST/PGDATABASE).
 */
import { v4 as uuidv4 } from 'uuid';

import { createDbPool } from './helpers/careHarness.js';
import {
  REFRESH_REUSE_GRACE_SECONDS,
  issueTokenPair,
  lookupRefreshSessionFromToken,
  revokeAllUserRefreshSessions,
  revokeOtherUserRefreshSessions,
  rotateRefreshToken,
} from '../../lib/refreshSessions.js';

describe('refresh token rotation (real PG)', () => {
  const userId = uuidv4();
  const email = `rs-${userId}@example.invalid`;
  let pool;
  let first;

  const rotate = async (token) => (await rotateRefreshToken(pool, token)).refreshToken;
  const expectReuse = (token) => expect(rotateRefreshToken(pool, token)).rejects.toMatchObject({ code: 'reuse' });
  const liveSessions = async () => {
    const { rows } = await pool.query(
      'SELECT count(*)::int AS n FROM refresh_sessions WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
    return rows[0].n;
  };
  const rotatedSecondsAgo = async (token, seconds) => {
    const { session } = await lookupRefreshSessionFromToken(pool, token);
    await pool.query(
      'UPDATE refresh_sessions SET revoked_at = NOW() - make_interval(secs => $2) WHERE id = $1',
      [session.id, seconds],
    );
  };

  // Starts `revoke` on another connection while `write` has written but not yet committed.
  const commitDuring = async (write, revoke) => {
    let revoked;
    const holdingCommit = {
      totalCount: 0,
      connect: async () => {
        const client = await pool.connect();
        return {
          query: async (sql, params) => {
            if (sql === 'COMMIT') {
              revoked = revoke();
              // Long enough for an unlocked revocation to finish; a locked one is still waiting.
              await Promise.race([revoked, new Promise((resolve) => setTimeout(resolve, 300))]);
            }
            return client.query(sql, params);
          },
          release: () => client.release(),
        };
      },
      query: (sql, params) => pool.query(sql, params),
    };
    const written = await write(holdingCommit);
    await revoked;
    return written.refreshToken;
  };
  const rotateDuring = (token, revoke) => commitDuring((db) => rotateRefreshToken(db, token), revoke);

  beforeAll(async () => {
    pool = createDbPool();
    await pool.query(`INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'x')`, [userId, email]);
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM refresh_sessions WHERE user_id = $1', [userId]);
    first = (await issueTokenPair(pool, userId, email)).refreshToken;
  });

  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await pool.end();
  });

  it('accepts the previous token once when the reply was lost, leaving one live session', async () => {
    await rotate(first);
    const retried = await rotate(first);
    expect(await liveSessions()).toBe(1);
    await rotate(retried);
    expect(await liveSessions()).toBe(1);
  });

  it('still accepts it just inside the window', async () => {
    await rotate(first);
    await rotatedSecondsAgo(first, REFRESH_REUSE_GRACE_SECONDS - 2);
    await rotate(first);
    expect(await liveSessions()).toBe(1);
  });

  it('treats it as reuse after the window and ends the family', async () => {
    await rotate(first);
    await rotatedSecondsAgo(first, REFRESH_REUSE_GRACE_SECONDS + 1);
    await expectReuse(first);
    expect(await liveSessions()).toBe(0);
  });

  it('treats a second retry as reuse and ends the family', async () => {
    await rotate(first);
    await rotate(first);
    await expectReuse(first);
    expect(await liveSessions()).toBe(0);
  });

  it('treats it as reuse once the newer token has been used', async () => {
    await rotate(await rotate(first));
    await expectReuse(first);
    expect(await liveSessions()).toBe(0);
  });

  it('catches a thief who retried: the real holder of the replaced token ends the family', async () => {
    const holder = await rotate(first);
    const thief = await rotate(first);
    await expectReuse(holder);
    await expectReuse(thief);
    expect(await liveSessions()).toBe(0);
  });

  it('never revives a session after sign-out', async () => {
    await rotate(first);
    await revokeAllUserRefreshSessions(pool, userId);
    await expectReuse(first);
    expect(await liveSessions()).toBe(0);
  });

  it('keeps one live session when two refreshes arrive together', async () => {
    await Promise.all([rotate(first), rotate(first)]);
    expect(await liveSessions()).toBe(1);
  });

  it('allows only one retry when three refreshes arrive together', async () => {
    const results = await Promise.allSettled([rotate(first), rotate(first), rotate(first)]);
    expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason.code)).toEqual(['reuse']);
    expect(await liveSessions()).toBe(0);
  });

  it('ends the session a refresh is creating when sign-out lands at the same time', async () => {
    const successor = await rotateDuring(first, () => revokeAllUserRefreshSessions(pool, userId));
    expect(await liveSessions()).toBe(0);
    await expectReuse(successor);
  });

  it('ends the session a lost-reply retry is creating when sign-out lands at the same time', async () => {
    await rotate(first);
    const successor = await rotateDuring(first, () => revokeAllUserRefreshSessions(pool, userId));
    expect(await liveSessions()).toBe(0);
    await expectReuse(successor);
  });

  it('ends another family a refresh is creating while the account is secured', async () => {
    const own = await issueTokenPair(pool, userId, email);
    const successor = await rotateDuring(first, () => revokeOtherUserRefreshSessions(pool, userId, own.familyId));
    expect(await liveSessions()).toBe(1);
    await expectReuse(successor);
    await rotate(own.refreshToken);
  });

  it('ends a sign-in that is still being saved when the password changes', async () => {
    await pool.query('DELETE FROM refresh_sessions WHERE user_id = $1', [userId]);
    await commitDuring(
      (db) => issueTokenPair(db, userId, email, { verifiedPasswordHash: 'x' }),
      () => revokeAllUserRefreshSessions(pool, userId),
    );
    expect(await liveSessions()).toBe(0);
  });

  it('refuses a sign-in whose password changed after it was checked', async () => {
    await expect(issueTokenPair(pool, userId, email, { verifiedPasswordHash: 'stale' }))
      .rejects.toMatchObject({ code: 'credentials_changed' });
    expect(await liveSessions()).toBe(1);
  });
});
