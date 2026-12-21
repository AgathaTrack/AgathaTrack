'use strict';

const { commitOf } = require('../issue_pipeline_v2_secrets');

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
  const { lines, rows } = checklistEntries(body);
  return rows.filter((row) => !row.checked && !row.deferred).map((row) => lines[row.line].trimEnd());
}

/** Legacy callers treat a missing checklist as complete. The engine's verified close-out requires at least one row. */
function dodComplete(body) {
  return untickedDeliveryDoDRows(body).length === 0;
}

const SHA = /^[a-f0-9]{40}$/;
const ROW = /^([ \t]*[-*][ \t]+)\[([ xX])\](.*)$/;
const DEFERRED = /^<!--\s*(?:soak-dod:defer|dod:post-merge)\s*-->/i;
const EVIDENCE = / — evidence: .+ <!-- v2:dod-verified -->$/;
const ATTESTATION = /^<!-- v2:dod-attestation ([\w-]+) -->$/m;
const STATUSES = new Set(['met', 'missing', 'inconclusive', 'decision']);

function checklistEntries(body) {
  const lines = String(body || '').split(/\r?\n/);
  const rows = [];
  let inSection = false;
  for (const [index, line] of lines.entries()) {
    const heading = /^#{1,4}\s*(.+?)\s*$/.exec(line);
    if (heading) {
      inSection = /definition of done|checklist/i.test(heading[1]);
      continue;
    }
    const match = inSection && ROW.exec(line);
    if (!match) continue;
    const text = match[3].trim().replace(EVIDENCE, '');
    rows.push({ line: index, prefix: match[1], text, checked: match[2] !== ' ', deferred: DEFERRED.test(text) });
  }
  return { lines, rows };
}

function deliveryChecklist(body) {
  const { lines, rows: all } = checklistEntries(body);
  const rows = all.filter((row) => !row.deferred);
  return { rows, lines, hash: commitOf(JSON.stringify(rows.map(({ text }) => text))) };
}

function validReference(ref) {
  if (ref?.kind === 'file') {
    return typeof ref.path === 'string' && /^[\w./ -]{1,250}$/.test(ref.path)
      && ref.path.split('/').every((part) => part && part !== '.' && part !== '..');
  }
  return ['pr', 'ci'].includes(ref?.kind) && Number.isSafeInteger(ref.id) && ref.id > 0;
}

function validateAttestation(value) {
  if (!SHA.test(value?.merge) || !Array.isArray(value.rows) || !value.rows.length || value.rows.length > 100) {
    throw new Error('DoD attestation needs a full merge SHA and 1–100 rows');
  }
  const normalized = value.rows.map(({ text, status, evidence, reference }) => {
    if (typeof text !== 'string' || !text.trim() || text.length > 1500 || /[\r\n]/.test(text)
      || !STATUSES.has(status) || typeof evidence !== 'string' || !evidence.trim()
      || evidence.length > 600 || /[\r\n<>]/.test(evidence)
      || (status === 'met' && !validReference(reference))) {
      throw new Error('Each DoD row needs exact text, a valid status and evidence. Met rows need a verified reference.');
    }
    return { text, status, evidence, ...(status === 'met' && { reference }) };
  });
  return { merge: value.merge, rows: normalized };
}

function buildAttestationMarker(value) {
  const encoded = Buffer.from(JSON.stringify(validateAttestation(value))).toString('base64url');
  if (encoded.length > 60000) throw new Error('DoD attestation exceeds the issue comment size limit');
  return `<!-- v2:dod-attestation ${encoded} -->`;
}

function parseAttestation(body) {
  const match = ATTESTATION.exec(body || '');
  if (!match || match[1].length > 60000) return null;
  try {
    return validateAttestation(JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')));
  } catch {
    return null;
  }
}

function evidenceBody(body, results) {
  const { rows, lines } = deliveryChecklist(body);
  for (const [index, result] of results.entries()) {
    const row = rows[index];
    lines[row.line] = result.status === 'met'
      ? `${row.prefix}[x] ${row.text} — evidence: ${result.evidence} ${result.link} <!-- v2:dod-verified -->`
      : `${row.prefix}[ ] ${row.text}`;
  }
  return lines.join(String(body).includes('\r\n') ? '\r\n' : '\n');
}

module.exports = {
  DEFERRED_SOAK_DOOD_UNTICKED,
  DEFERRED_POST_MERGE_DOD_UNTICKED,
  isDeferredSoakDoDLine,
  isDeferredPostMergeDoDLine,
  untickedDeliveryDoDRows,
  dodComplete,
  SHA,
  deliveryChecklist,
  buildAttestationMarker,
  parseAttestation,
  evidenceBody,
};