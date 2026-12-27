/**
 * Single care item GET: commit read-path catch-up when the DB supports it.
 */

import { syncCareItemForRead } from '../occurrence/readSync.js';
import { careItemWire } from './wire.js';

/**
 * @param {import('pg').Pool|import('pg').PoolClient} db
 * @param {object} entryRow
 * @param {string} entryId
 * @param {import('express').Request} req
 */
export async function careItemReadResponse(db, entryRow, entryId, req) {
  const synced = await syncCareItemForRead(db, entryId, req);
  // The catch-up may have resumed or closed the item since `entryRow` was read.
  const entry = synced?.entry ? { ...synced.entry, pet_name: entryRow.pet_name } : entryRow;
  return careItemWire(db, entry, req, {
    openRows: synced?.openRows,
    asOf: synced?.asOf,
  });
}
