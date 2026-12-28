/**
 * PostgreSQL harness for care occurrence integration tests: real app, real
 * engine, test clock header. Every test creates its own user and pet.
 */
import { randomUUID } from 'crypto';

import jwt from 'jsonwebtoken';
import request from 'supertest';

import { createApp } from '../../../bin/server.js';
import { createAppPool } from '../../../lib/db/createPool.js';
import { dateToIsoDate } from '../../../lib/calendarDate.js';
import { migrateCareDateOutcome } from '../../../scripts/migrations/104_care_date_outcome.js';
import { migrateCareItemClosed } from '../../../scripts/migrations/105_care_item_closed.js';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';

export function createDbPool() {
  return createAppPool();
}

/**
 * @returns {Promise<{ pool: import('pg').Pool|null, app: any }>}
 */
export async function openHarness() {
  const pool = createDbPool();
  try {
    const ready = await pool.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_name = 'care_occurrences' AND column_name = 'origin'`,
    );
    if (ready.rows.length === 0) throw new Error('schema not migrated');
    return { pool, app: createApp(pool) };
  } catch {
    await pool.end();
    return { pool: null, app: null };
  }
}

/**
 * Like `openHarness`, but a missing or unmigrated database fails the suite
 * instead of skipping it: these suites run only in the PostgreSQL CI job.
 *
 * @returns {Promise<{ pool: import('pg').Pool, app: any }>}
 */
async function ensureCareDateOutcomeMigration(pool) {
  const legacy = await pool.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_name = 'care_occurrences' AND column_name = 'close_reason'`,
  );
  if (legacy.rows.length === 0) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await migrateCareDateOutcome(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function ensureCareItemClosedMigration(pool) {
  const onPhysical = await pool.query(
    `SELECT 1 FROM information_schema.columns c
     JOIN information_schema.tables t
       ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND c.table_name = 'care_items'
       AND t.table_type = 'BASE TABLE'
       AND c.column_name = 'care_closed_reason'`,
  );
  if (onPhysical.rows.length > 0) return;

  const legacyTable = await pool.query(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'health_entries' AND table_type = 'BASE TABLE'`,
  );
  if (legacyTable.rows.length === 0) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await migrateCareItemClosed(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function openStrictHarness() {
  const harness = await openHarness();
  if (!harness.pool) {
    throw new Error('Care DB integration tests require a migrated PostgreSQL (care_occurrences.origin)');
  }
  await ensureCareDateOutcomeMigration(harness.pool);
  await ensureCareItemClosedMigration(harness.pool);
  return harness;
}

/**
 * @param {import('pg').Pool} pool
 * @param {{ timeZone?: string }} [options]
 */
export async function createOwner(pool, { timeZone = 'UTC' } = {}) {
  const userId = randomUUID();
  const petId = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name)
     VALUES ($1, $2, 'hash', 'Care', 'Tester')`,
    [userId, `care-${userId}@example.com`],
  );
  await pool.query(
    `INSERT INTO pets (id, user_id, name, species, home_timezone) VALUES ($1, $2, 'Buddy', 'dog', $3)`,
    [petId, userId, timeZone],
  );
  const token = jwt.sign({ id: userId, email: `care-${userId}@example.com` }, JWT_SECRET, { expiresIn: '1h' });
  return { userId, petId, token };
}

/**
 * @param {import('pg').Pool} pool
 * @param {{ userId: string, petId: string }} owner
 */
export async function removeOwner(pool, owner) {
  await pool.query('DELETE FROM care_items WHERE pet_id = $1', [owner.petId]);
  await pool.query('DELETE FROM pets WHERE id = $1', [owner.petId]);
  await pool.query('DELETE FROM pet_activity_events WHERE actor_user_id = $1', [owner.userId]).catch(() => {});
  await pool.query('DELETE FROM audit_events WHERE actor_user_id = $1', [owner.userId]).catch(() => {});
  await pool.query('DELETE FROM users WHERE id = $1', [owner.userId]);
}

/**
 * API client bound to one owner and a test clock.
 */
export function careApi(app, owner) {
  let clock = null;
  const send = (method, path, body) => {
    let req = request(app)[method](`/api/health-entries${path}`)
      .set('Authorization', `Bearer ${owner.token}`);
    if (clock) req = req.set('X-Care-As-Of', clock);
    return body === undefined ? req : req.send(body);
  };
  return {
    at(isoLocal) {
      clock = isoLocal;
      return this;
    },
    create(body) {
      return send('post', '', { pet_id: owner.petId, name: 'Care', ...body });
    },
    get(id) {
      return send('get', `/${id}`);
    },
    /** A full save from a screen that loaded the item just now. */
    async put(id, body) {
      const { body: current } = await send('get', `/${id}`);
      return send('put', `/${id}`, { version: current.version ?? 'unknown', ...body });
    },
    /** A full save exactly as given (stale or missing versions). */
    rawPut(id, body) {
      return send('put', `/${id}`, body);
    },
    patch(id, fields, fieldVersions) {
      return send('patch', `/${id}`, { fields, field_versions: fieldVersions });
    },
    settings(id, body) {
      return send('patch', `/${id}/settings`, body);
    },
    previewSettings(id, body) {
      return send('patch', `/${id}/settings?preview=true`, body);
    },
    complete(id, occId, body = {}) {
      return send('post', `/${id}/occurrences/${occId}/complete`, body);
    },
    skip(id, occId, body = {}) {
      return send('post', `/${id}/occurrences/${occId}/skip`, body);
    },
    plan(id, body) {
      return send('post', `/${id}/occurrences`, body);
    },
    reschedule(id, occId, body) {
      return send('post', `/${id}/occurrences/${occId}/reschedule`, body);
    },
    previewReschedule(id, occId, body) {
      return send('post', `/${id}/occurrences/${occId}/reschedule?preview=true`, body);
    },
    record(id, occId, body = {}) {
      return send('post', `/${id}/occurrences/${occId}/record`, body);
    },
    confirmSkip(id, occId) {
      return send('post', `/${id}/occurrences/${occId}/confirm-skip`, {});
    },
    resolveStack(id, body) {
      return send('post', `/${id}/occurrences/resolve-stack`, body);
    },
    postpone(id, body) {
      return send('post', `/${id}/postpone`, body);
    },
    resume(id, body = {}) {
      return send('post', `/${id}/resume`, body);
    },
    undo(id, body = {}) {
      return send('post', `/${id}/schedule/undo`, body);
    },
    undoOccurrence(id, occId, body = {}) {
      return send('post', `/${id}/occurrences/${occId}/undo`, body);
    },
    close(id) {
      return send('post', `/${id}/close`, {});
    },
    reopen(id) {
      return send('post', `/${id}/reopen`, {});
    },
    past(id) {
      return send('get', `/${id}/occurrences?status=past`);
    },
    occurrence(id, occId) {
      return send('get', `/${id}/occurrences/${occId}`);
    },
    patchOccurrence(id, occId, body) {
      return send('patch', `/${id}/occurrences/${occId}`, body);
    },
    history(id) {
      return send('get', `/${id}/history`);
    },
    list() {
      return send('get', `?pet_id=${owner.petId}`);
    },
    exportCsv() {
      return send('get', '/export');
    },
    remove(id) {
      return send('delete', `/${id}`);
    },
    adjustCadence(id, body) {
      return send('post', `/${id}/adjust-cadence`, body);
    },
  };
}

/**
 * @param {import('pg').Pool} pool
 * @param {string} entryId
 */
export async function occurrenceRows(pool, entryId) {
  const result = await pool.query(
    `SELECT id, to_char(scheduled_date, 'YYYY-MM-DD') AS date,
       to_char(scheduled_time, 'HH24:MI') AS time, status, origin,
       to_char(completed_on, 'YYYY-MM-DD') AS completed_on
     FROM care_occurrences WHERE health_entry_id = $1
     ORDER BY scheduled_date, scheduled_time NULLS FIRST`,
    [entryId],
  );
  return result.rows;
}

/**
 * INV-1, INV-2, INV-5 for one item.
 *
 * @param {import('pg').Pool} pool
 * @param {string} entryId
 * @returns {Promise<string[]>} violations
 */
export async function invariantViolations(pool, entryId) {
  const entry = (await pool.query('SELECT * FROM care_items WHERE id = $1', [entryId])).rows[0];
  const rows = await occurrenceRows(pool, entryId);
  const open = rows.filter((r) => r.status === 'pending');
  const violations = [];
  const plannedCare = (entry.care_planning || 'planned') !== 'unplanned';
  if (entry.status === 'active' && plannedCare && open.length === 0) violations.push('INV-1 no open occurrence');
  if (open.filter((r) => r.origin === 'computed').length > 1) violations.push('INV-2 two computed');
  if ((entry.status === 'completed' || entry.status === 'closed') && open.length > 0) {
    violations.push('INV-4 finished item has open occurrences');
  }
  const nextDue = dateToIsoDate(entry.next_due_date);
  const earliest = open[0]?.date ?? null;
  if (entry.status !== 'completed' && entry.status !== 'closed' && nextDue !== earliest) {
    violations.push(`INV-5 next_due_date ${nextDue} != ${earliest}`);
  }
  return violations;
}
