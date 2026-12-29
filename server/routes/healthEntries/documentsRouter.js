import { asyncHandler } from '../../lib/http/asyncHandler.js';
import { v4 as uuidv4 } from 'uuid';

import { hasPetCapability, PET_CAPABILITIES } from '../../lib/petCapabilityPolicy.js';
import { recordPetActivityForPet } from '../../lib/petActivity.js';
import { userCanManageCareItems } from '../../lib/petAccess.js';
import {
  extractUserId,
  handleDocumentUpload,
  insertHealthEventPhoto,
  removeHealthDocumentFromDisk,
} from './shared.js';

/**
 * Files on the care item itself are part of the item, so changing them needs
 * care item management (PEOPLE-CARE-TEAM-R-053). Files on a logged date don't.
 */
async function mayChangeFile(pool, petId, userId, occurrenceId) {
  return Boolean(occurrenceId) || userCanManageCareItems(pool, petId, userId);
}

function refuseItemFileChange(res) {
  return res.status(403).json({
    error: 'Only people who manage this care can change its documents',
    code: 'item_management_required',
  });
}

export function registerDocumentsRoutes(router, pool) {
  /** The item's pet when the user may work with its documents, else null. */
  async function documentsPetId(pool, entryId, userId) {
    const row = await pool.query(
      'SELECT pet_id FROM care_items WHERE id = $1 LIMIT 1',
      [entryId],
    );
    const petId = row.rows[0]?.pet_id;
    if (!petId) return null;
    const allowed = await hasPetCapability(pool, userId, petId, PET_CAPABILITIES.HEALTH_DOCUMENTS_MANAGE);
    return allowed ? petId : null;
  }

  router.get('/:id/photos', asyncHandler(async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      if (!(await documentsPetId(pool, req.params.id, userId))) {
        return res.status(404).json({ error: 'Entry not found' });
      }
      const occurrenceId =
        req.query.occurrence_id || req.query.health_occurrence_id || null;
      const params = [req.params.id];
      let sql =
        'SELECT * FROM health_event_photos WHERE health_entry_id = $1';
      if (occurrenceId) {
        sql += ' AND health_occurrence_id = $2';
        params.push(occurrenceId);
      }
      sql += ' ORDER BY created_at';
      const result = await pool.query(sql, params);
      res.json(result.rows.map(r => ({
        id: r.id,
        health_entry_id: r.health_entry_id,
        health_occurrence_id: r.health_occurrence_id || null,
        url: r.url,
        created_at: r.created_at,
      })));
    } catch (err) {
      throw err;
    }
  }));

  router.post('/:id/photos', handleDocumentUpload, asyncHandler(async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const petId = await documentsPetId(pool, req.params.id, userId);
      if (!petId) {
        return res.status(404).json({ error: 'Entry not found' });
      }
      const body = req.body || {};
      const occurrenceId =
        body.health_occurrence_id || body.healthOccurrenceId || null;
      if (occurrenceId) {
        const occ = await pool.query(
          `SELECT id FROM care_occurrences
           WHERE id = $1 AND health_entry_id = $2`,
          [occurrenceId, req.params.id],
        );
        if (occ.rows.length === 0) {
          return res.status(400).json({ error: 'Invalid occurrence for entry' });
        }
      }
      if (!(await mayChangeFile(pool, petId, userId, occurrenceId))) {
        return refuseItemFileChange(res);
      }
      const id = uuidv4();
      const row = await insertHealthEventPhoto(pool, {
        photoId: id,
        entryId: req.params.id,
        occurrenceId,
        file: req.file,
        bodyUrl: req.body?.url,
      });
      recordPetActivityForPet(pool, {
        petId,
        actorUserId: userId,
        eventType: 'document_upload',
        metadata: { document_count: 1 },
      });
      res.status(201).json(row);
    } catch (err) {
      throw err;
    }
  }));

  router.delete('/:entryId/photos/:photoId', asyncHandler(async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const petId = await documentsPetId(pool, req.params.entryId, userId);
      if (!petId) {
        return res.status(404).json({ error: 'Entry not found' });
      }
      const existing = await pool.query(
        `SELECT url, health_occurrence_id FROM health_event_photos
          WHERE id = $1 AND health_entry_id = $2`,
        [req.params.photoId, req.params.entryId]
      );
      const file = existing.rows[0];
      if (!(await mayChangeFile(pool, petId, userId, file?.health_occurrence_id))) {
        return refuseItemFileChange(res);
      }
      await pool.query(
        'DELETE FROM health_event_photos WHERE id = $1 AND health_entry_id = $2',
        [req.params.photoId, req.params.entryId]
      );
      if (existing.rows[0]?.url) {
        removeHealthDocumentFromDisk(existing.rows[0].url);
      }
      res.json({ deleted: true });
    } catch (err) {
      throw err;
    }
  }));
}
