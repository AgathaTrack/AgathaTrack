'use strict';

/**
 * Enforce merge-time delivery binding on PRs into main (R-007, D-005): a `Refs #n` PR must declare
 * which issue it delivers via `(#n)` in the title, or `Delivery: partial` in the body.
 */
const { parseLinkedIssues } = require('../../.github/scripts/issue-agent-handlers-shared');
const { subjectDeliveryNumber } = require('../../.github/scripts/issue-agent-handlers-binding');

const PARTIAL_DELIVERY_LINE = /^Delivery:\s*partial\s*$/im;

/** @param {string} baseRefName */
function isMainBase(baseRefName) {
  return String(baseRefName || '').trim() === 'main';
}

/** Integration programme bases are exempt (phase PRs use contextual Refs). */
function isIntegrationBase(baseRefName) {
  return /^cursor\/.+-integration-/.test(String(baseRefName || ''));
}

/**
 * @param {{ labels?: { name?: string }[] | string[], authorLogin?: string }} input
 */
function isDependabotPr({ labels = [], authorLogin = '' } = {}) {
  if (/^dependabot/i.test(String(authorLogin || ''))) {
    return true;
  }
  return (labels || []).some((label) => {
    const name = typeof label === 'string' ? label : label?.name;
    return name === 'dependencies' || /^dependabot/i.test(String(name || ''));
  });
}

/**
 * @param {{
 *   baseRefName: string,
 *   title?: string,
 *   body?: string,
 *   prNumber?: number|null,
 *   labels?: { name?: string }[] | string[],
 *   authorLogin?: string,
 * }} input
 * @returns {{
 *   ok: boolean,
 *   skipped?: string,
 *   partial?: boolean,
 *   delivered?: number,
 *   reason?: string,
 *   fix?: string,
 * }}
 */
function evaluatePrDeliveryTitle(input) {
  const baseRefName = String(input.baseRefName || '');
  if (!isMainBase(baseRefName)) {
    return { ok: true, skipped: 'exempt_base' };
  }
  if (isDependabotPr(input)) {
    return { ok: true, skipped: 'dependabot' };
  }
  const body = String(input.body || '');
  const title = String(input.title || '');
  const refs = parseLinkedIssues(body).filter((n) => n !== Number(input.prNumber));
  if (refs.length === 0) {
    return { ok: true, skipped: 'no_issue_refs' };
  }
  if (PARTIAL_DELIVERY_LINE.test(body)) {
    return { ok: true, partial: true };
  }
  const delivered = subjectDeliveryNumber(title, input.prNumber);
  if (delivered == null) {
    const fix =
      refs.length === 1
        ? `Add (#${refs[0]}) to the end of the PR title (this PR delivers that issue), or add a body line exactly: Delivery: partial`
        : `Add (#<n>) to the PR title for the one issue this PR delivers (you referenced ${refs.map((n) => `#${n}`).join(', ')}), or add a body line exactly: Delivery: partial`;
    return {
      ok: false,
      reason: 'delivery_title_missing',
      fix,
    };
  }
  if (!refs.includes(delivered)) {
    return {
      ok: false,
      reason: 'delivery_title_not_referenced',
      fix: `Title names (#${delivered}) but the PR body must also reference that issue (Refs/Fixes/Closes/Resolves #${delivered}).`,
    };
  }
  return { ok: true, delivered };
}

function formatFailureMessage(result) {
  return `PR delivery title rule: ${result.reason}. Fix: ${result.fix}`;
}

const PARTIAL_DELIVERY_LINE_EXPORT = PARTIAL_DELIVERY_LINE;

module.exports = {
  evaluatePrDeliveryTitle,
  formatFailureMessage,
  isMainBase,
  isIntegrationBase,
  isDependabotPr,
  PARTIAL_DELIVERY_LINE: PARTIAL_DELIVERY_LINE_EXPORT,
};