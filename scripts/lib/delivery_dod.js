'use strict';

/**
 * Single authoritative delivery Definition of Done evaluation (PIPE-V2-D-LINK-002 / CLOSE-002).
 * Engine, finish-work, and alerts must use only this module.
 */

/** @see issue_pipeline_v2_release.js — soak deferred rows */
const DEFERRED_SOAK_DOOD_UNTICKED =
  /^\s*[-*]\s+\[ \]\s*<!--\s*soak-dod:defer\s*-->/i;
/** @see issue_pipeline_v2_dor.js POST_MERGE_DOD_MARKER */
const DEFERRED_POST_MERGE_DOD_UNTICKED =
  /^\s*[-*]\s+\[ \]\s*<!--\s*dod:post-merge\s*-->/i;

function isDeferredSoakDoDLine(line) {
  return DEFERRED_SOAK_DOOD_UNTICKED.test(String(line || ''));
}

function isDeferredPostMergeDoDLine(line) {
  return DEFERRED_POST_MERGE_DOD_UNTICKED.test(String(line || ''));
}

/** Unticked delivery DoD checkbox lines (exact text), with soak/post-merge exemptions applied. */
function untickedDeliveryDoDRows(body) {
  const lines = String(body || '').split(/\r?\n/);
  let inSection = false;
  const unticked = [];
  for (const line of lines) {
    const heading = /^#{1,4}\s*(.+?)\s*$/.exec(line);
    if (heading) {
      inSection = /definition of done|checklist/i.test(heading[1]);
      continue;
    }
    if (inSection && /^\s*[-*]\s+\[ \]/.test(line)) {
      if (isDeferredSoakDoDLine(line) || isDeferredPostMergeDoDLine(line)) {
        continue;
      }
      unticked.push(line.trimEnd());
    }
  }
  return unticked;
}

/** True when checklist sections have no unticked box; no boxes at all counts as complete. */
function dodComplete(body) {
  return untickedDeliveryDoDRows(body).length === 0;
}

module.exports = {
  DEFERRED_SOAK_DOOD_UNTICKED,
  DEFERRED_POST_MERGE_DOD_UNTICKED,
  isDeferredSoakDoDLine,
  isDeferredPostMergeDoDLine,
  untickedDeliveryDoDRows,
  dodComplete,
};