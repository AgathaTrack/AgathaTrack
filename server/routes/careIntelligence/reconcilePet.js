/**
 * Shared transactional reconciler entry (01C). System actor only.
 */

import { ensureFresh, ensureFreshOnLockedClient } from '../../lib/careIntelligence/ensureFresh.js';
import { EVALUATION_FAMILIES } from '../../lib/careIntelligence/evaluationFamily.js';
import { withPetIntelligenceWriter } from '../../lib/careIntelligence/petIntelligenceLock.js';
import {
  reconcileRhythmFamily,
  reconcileSafeguardFamily,
  reconcileWelfareFamily,
  readStoredRhythm,
  readStoredSafeguard,
  readStoredWelfare,
} from './familyReconcilers.js';

const FAMILY_HANDLERS = Object.freeze({
  [EVALUATION_FAMILIES.RHYTHM]: {
    reconcile: reconcileRhythmFamily,
    readStored: readStoredRhythm,
  },
  [EVALUATION_FAMILIES.SAFEGUARD]: {
    reconcile: reconcileSafeguardFamily,
    readStored: readStoredSafeguard,
  },
  [EVALUATION_FAMILIES.WELFARE]: {
    reconcile: reconcileWelfareFamily,
    readStored: readStoredWelfare,
  },
});

/**
 * @param {import('pg').Pool} pool
 * @param {string} petId
 * @param {{ families: string[], clock?: Date, reason?: string, actor?: string }} opts
 */
export async function reconcilePet(pool, petId, { families, clock, reason, actor = 'system' }) {
  if (actor !== 'system') {
    throw new Error('reconcilePet only supports actor=system');
  }
  void reason;
  const sorted = [...new Set(families)].sort();
  const attemptClock = clock instanceof Date ? clock : new Date();

  return withPetIntelligenceWriter(pool, petId, async (db, pet) => {
    if (!pet) return { pet: null, results: {} };
    const results = {};
    for (const family of sorted) {
      const handlers = FAMILY_HANDLERS[family];
      if (!handlers) throw new Error(`reconcilePet: unsupported family ${family}`);
      const { result } = await ensureFreshOnLockedClient(db, pet, family, {
        clock: attemptClock,
        reconcile: (client, locked) => handlers.reconcile(client, locked, attemptClock),
        readStored: (client, locked) => handlers.readStored(client, locked, attemptClock),
      });
      results[family] = result;
    }
    return { pet, results };
  }, { families: sorted });
}

export { ensureFresh, EVALUATION_FAMILIES };