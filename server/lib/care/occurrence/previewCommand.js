/**
 * Read-only previews of a care command (CARE-SCHEDULE-MANAGEMENT-R-016).
 */

import { withCareItemLock } from './careItemLock.js';

/** Carries the answer out of the transaction while rolling it back. */
class PreviewDone extends Error {
  constructor(preview) {
    super('preview rolled back');
    this.name = 'PreviewDone';
    this.preview = preview;
  }
}

/**
 * Run `fn(db, entry)` under the item lock and always roll it back.
 *
 * @returns {Promise<object|null>} what `fn` returned, or null when the item does not exist
 */
export async function runPreview(pool, entryId, fn) {
  try {
    return await withCareItemLock(pool, entryId, async (db, entry) => {
      throw new PreviewDone(await fn(db, entry));
    });
  } catch (err) {
    if (err instanceof PreviewDone) return err.preview;
    throw err;
  }
}

/** Response body of a `?preview=true` request. */
export function previewToWire(preview) {
  return {
    version: preview.version,
    preview_token: preview.token,
    previous_dates: preview.previousDates,
    dates: preview.dates,
    warnings: preview.warnings,
    closes_care: preview.closesCare,
    can_close: preview.canClose,
    closure_confirmation: preview.confirmation,
  };
}
