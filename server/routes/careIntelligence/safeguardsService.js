import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';

import { reconcilePetIntelligenceEligibilityLocked } from '../../lib/careIntelligence/reconcileEligibility.js';
import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { ELIGIBILITY_RULE } from '../../lib/careIntelligence/eligibility.js';
import { ensureFresh, IntelligenceUnavailableError } from '../../lib/careIntelligence/ensureFresh.js';
import { recordWithdrawal } from '../../lib/careIntelligence/reconciliationMetrics.js';
import { EVALUATION_FAMILIES } from '../../lib/careIntelligence/evaluationFamily.js';
import {
  reconcileSafeguardFamily,
  readStoredSafeguard,
} from './familyReconcilers.js';
import { accessiblePetSql } from '../../lib/petAccess.js';
import { weightContextFromPetRow } from './provenance.js';
import { evaluateWeightSafeguard } from './weightSafeguardEvaluator.js';

export const SAFEGUARD_STATUSES = new Set(['active', 'dismissed']);

export const MAGNITUDE_BUCKET_SIZE = 0.05;
export const REACTIVATION_BUCKET_HYSTERESIS = 2;

function roundTo01pp(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

/**
 * Coarse 5%-band bucket of the weight delta_pct, rounded to 0.1pp first so
 * IEEE-754 jitter cannot shift the bucket on its own. Returns an integer band
 * index (negative for declines) or null when no magnitude is present.
 */
export function magnitudeBucket(evidence) {
  const deltaPct = roundTo01pp(evidence?.delta_pct);
  if (deltaPct == null) return null;
  return Math.round(deltaPct / MAGNITUDE_BUCKET_SIZE);
}

/**
 * For weight-trend-down safeguards, resurfacing requires the candidate trend to
 * worsen by at least [REACTIVATION_BUCKET_HYSTERESIS] magnitude buckets (more
 * negative bucket index). When no dismiss bucket was stored (legacy rows),
 * fingerprint comparison alone governs resurfacing.
 */
export function shouldResurfaceDismissedWeightSafeguard(dismissedBucket, candidateBucket) {
  if (dismissedBucket == null || candidateBucket == null) {
    return true;
  }
  return dismissedBucket - candidateBucket >= REACTIVATION_BUCKET_HYSTERESIS;
}

export function evidenceFingerprint(evidence) {
  const payload = {
    measurement_count: evidence?.measurement_count ?? null,
    direction: evidence?.direction ?? null,
    classification: evidence?.classification ?? null,
    magnitude_bucket: magnitudeBucket(evidence),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function safeguardToMap(row) {
  return {
    id: row.id,
    pet_id: row.pet_id,
    safeguard_type: row.safeguard_type,
    safeguard_key: row.safeguard_key,
    status: row.status,
    policy_version: row.policy_version,
    copy_key: row.copy_key,
    evidence: row.evidence_json || {},
    dismissed_at: row.dismissed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function loadPetRow(pool, userId, petId) {
  const petResult = await pool.query(
    `SELECT p.* FROM pets p
     WHERE p.id = $1 AND ${accessiblePetSql('p', '$2')}`,
    [petId, userId],
  );
  return petResult.rows[0] || null;
}

/**
 * Evaluate and upsert active safeguard when criteria met; remove stale active rows.
 */
export async function syncPetSafeguardsOnLockedPet(db, pet, now = new Date()) {
  const petId = pet.id;
  await reconcilePetIntelligenceEligibilityLocked(db, pet);

  const clock = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const intelligenceContext = await buildIntelligenceContext(db, petId, {
    rules: [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD],
    clock,
    pet,
  });
  const weightContext = weightContextFromPetRow(intelligenceContext.pet || pet);
  const candidate = evaluateWeightSafeguard({
    pet: intelligenceContext.pet || pet,
    measurements: intelligenceContext.weightSafeguardMeasurements || [],
    weightContext,
    intelligenceContext,
  });

  const existingResult = await db.query(
    `SELECT * FROM care_safeguards WHERE pet_id = $1`,
    [petId],
  );
  const existingByKey = new Map(
    existingResult.rows.map((row) => [row.safeguard_key, row]),
  );

  if (!candidate) {
    const removed = await db.query(
      `DELETE FROM care_safeguards WHERE pet_id = $1 AND status = 'active'`,
      [petId],
    );
    if (removed.rowCount > 0) {
      recordWithdrawal({ family: 'safeguard' });
    }
    return [];
  }

  const fingerprint = evidenceFingerprint(candidate.evidence);
  const existing = existingByKey.get(candidate.safeguard_key);
  if (existing) {
    if (existing.status === 'dismissed') {
      const dismissedFingerprint = existing.evidence_json?._dismiss_fingerprint;
      if (dismissedFingerprint === fingerprint) {
        return [];
      }
      const dismissedBucket = existing.evidence_json?._dismiss_magnitude_bucket;
      const candidateBucket = magnitudeBucket(candidate.evidence);
      if (!shouldResurfaceDismissedWeightSafeguard(dismissedBucket, candidateBucket)) {
        return [];
      }
      const reactivated = await db.query(
        `UPDATE care_safeguards
         SET status = 'active',
             dismissed_at = NULL,
             evidence_json = $1::jsonb,
             policy_version = $2,
             copy_key = $3,
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [
          JSON.stringify(candidate.evidence),
          candidate.policy_version,
          candidate.copy_key,
          existing.id,
        ],
      );
      return [reactivated.rows[0]];
    }
    const updated = await db.query(
      `UPDATE care_safeguards
       SET evidence_json = $1::jsonb,
           policy_version = $2,
           copy_key = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        JSON.stringify(candidate.evidence),
        candidate.policy_version,
        candidate.copy_key,
        existing.id,
      ],
    );
    return [updated.rows[0]];
  }

  const id = uuidv4();
  const inserted = await db.query(
    `INSERT INTO care_safeguards (
       id, pet_id, safeguard_type, safeguard_key, status,
       policy_version, copy_key, evidence_json
     ) VALUES ($1,$2,$3,$4,'active',$5,$6,$7::jsonb)
     ON CONFLICT (pet_id, safeguard_key) DO UPDATE SET
       status = EXCLUDED.status,
       policy_version = EXCLUDED.policy_version,
       copy_key = EXCLUDED.copy_key,
       evidence_json = EXCLUDED.evidence_json,
       updated_at = NOW()
     RETURNING *`,
    [
      id,
      petId,
      candidate.safeguard_type,
      candidate.safeguard_key,
      candidate.policy_version,
      candidate.copy_key,
      JSON.stringify(candidate.evidence),
    ],
  );
  return [inserted.rows[0]];
}

export async function syncPetSafeguards(pool, userId, petId) {
  const pet = await loadPetRow(pool, userId, petId);
  if (!pet) return null;
  const clock = new Date();
  try {
    const { pet: lockedPet, result } = await ensureFresh(
      pool,
      petId,
      EVALUATION_FAMILIES.SAFEGUARD,
      {
        clock,
        reconcile: (db, locked) => reconcileSafeguardFamily(db, locked, clock),
        readStored: readStoredSafeguard,
      },
    );
    if (!lockedPet) return null;
    return result;
  } catch (err) {
    if (err instanceof IntelligenceUnavailableError) throw err;
    throw err;
  }
}

export async function listActiveSafeguards(pool, userId, petId) {
  try {
    const synced = await syncPetSafeguards(pool, userId, petId);
    if (synced === null) return null;
    return synced;
  } catch (err) {
    if (err instanceof IntelligenceUnavailableError) throw err;
    throw err;
  }
}

export async function dismissSafeguard(pool, userId, petId, safeguardId) {
  const pet = await loadPetRow(pool, userId, petId);
  if (!pet) return null;

  const active = await pool.query(
    `SELECT * FROM care_safeguards
     WHERE id = $1 AND pet_id = $2 AND status = 'active'`,
    [safeguardId, petId],
  );
  if (active.rows.length === 0) return undefined;

  const row = active.rows[0];
  const evidence = {
    ...(row.evidence_json || {}),
    _dismiss_fingerprint: evidenceFingerprint(row.evidence_json || {}),
    _dismiss_magnitude_bucket: magnitudeBucket(row.evidence_json || {}),
  };

  const result = await pool.query(
    `UPDATE care_safeguards
     SET status = 'dismissed',
         dismissed_at = NOW(),
         evidence_json = $1::jsonb,
         updated_at = NOW()
     WHERE id = $2 AND pet_id = $3 AND status = 'active'
     RETURNING *`,
    [JSON.stringify(evidence), safeguardId, petId],
  );
  if (result.rows.length === 0) return undefined;
  return safeguardToMap(result.rows[0]);
}
