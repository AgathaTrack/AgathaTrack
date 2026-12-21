import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../bin/server.js';
import { handlePetAccessQuery } from '../helpers/petAccessMocks.js';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';
const userId = 'test-user-id';
const token = jwt.sign({ id: userId, email: 'test@example.com' }, JWT_SECRET, { expiresIn: '1h' });

const PET = { id: 'pet-1', species: 'Dog', date_of_birth: new Date('2020-01-01') };

/**
 * Records every statement with its channel: 'pool' for pool.query, 'tx' for the checked-out
 * client that owns the transaction. Lets the test assert the lock order of the GET path.
 */
function makeRecordingPool(log) {
  const answer = (sql, params) => {
    const access = handlePetAccessQuery(sql, params, { userId, ownedPetIds: ['pet-1'] });
    if (access) return access;
    if (/RETURNING/.test(sql) && sql.includes('care_recommendations')) {
      return {
        rows: [{
          id: 'rec-1',
          pet_id: 'pet-1',
          care_family: 'dental',
          suggestion_key: 'dental_rhythm',
          status: 'pending',
          created_at: new Date(),
          updated_at: new Date(),
          responded_at: null,
        }],
      };
    }
    if (sql.includes('FROM pets')) return { rows: [PET] };
    return { rows: [] };
  };
  const client = {
    query: async (sql, params) => {
      const text = String(sql).trim();
      log.push({ channel: 'tx', sql: text });
      if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') return { rows: [], command: text };
      return answer(text, params);
    },
    release: () => {},
  };
  return {
    query: async (sql, params) => {
      const text = String(sql).trim();
      log.push({ channel: 'pool', sql: text });
      return answer(text, params);
    },
    connect: async () => client,
    end: async () => {},
  };
}

describe('care-recommendations GET lock order (01C FR-01)', () => {
  test('source reads and inbox projection run on the locked client between advisory lock and COMMIT', async () => {
    const log = [];
    const app = createApp(makeRecordingPool(log));

    const res = await request(app)
      .get('/api/pets/pet-1/care-recommendations')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);

    const indexOf = (predicate) => log.findIndex(predicate);
    const begin = indexOf((e) => e.channel === 'tx' && e.sql === 'BEGIN');
    const lock = indexOf((e) => e.channel === 'tx' && e.sql.includes('pg_advisory_xact_lock'));
    const careItemsRead = indexOf((e) => e.channel === 'tx' && e.sql.includes('FROM care_items'));
    const inboxProjection = indexOf((e) => e.channel === 'tx' && e.sql.includes('FROM pets WHERE id = $1'));
    const commit = indexOf((e) => e.channel === 'tx' && e.sql === 'COMMIT');

    expect(begin).toBeGreaterThanOrEqual(0);
    expect(lock).toBeGreaterThan(begin);
    expect(careItemsRead).toBeGreaterThan(lock);
    expect(inboxProjection).toBeGreaterThan(lock);
    expect(commit).toBeGreaterThan(careItemsRead);
    expect(commit).toBeGreaterThan(inboxProjection);
  });

  test('no pool-level statement runs during the writer transaction after the lock is taken', async () => {
    const log = [];
    const app = createApp(makeRecordingPool(log));

    await request(app)
      .get('/api/pets/pet-1/care-recommendations')
      .set('Authorization', `Bearer ${token}`);

    const lock = log.findIndex((e) => e.channel === 'tx' && e.sql.includes('pg_advisory_xact_lock'));
    expect(lock).toBeGreaterThanOrEqual(0);
    const commit = log.findIndex((e, i) => i > lock && e.channel === 'tx' && e.sql === 'COMMIT');
    expect(commit).toBeGreaterThan(lock);
    // R-038 post-reconcile access check may use the pool after COMMIT.
    const poolDuringWriter = log.slice(lock + 1, commit).filter((e) => e.channel === 'pool');
    expect(poolDuringWriter).toEqual([]);
  });
});
