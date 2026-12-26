'use strict';

/** Shared delivery binding helpers (R-007) for handlers, PR checks, and sweeps. */

function parseLinkedIssues(prBody, { includeRefs = true } = {}) {
  const pattern = includeRefs
    ? /\b(?:fixes|closes|resolves|refs)\s+#(\d+)/gi
    : /\b(?:fixes|closes|resolves)\s+#(\d+)/gi;
  const matches = String(prBody || '').match(pattern) || [];
  return [...new Set(matches.map((m) => Number(m.replace(/\D/g, ''))))];
}

function subjectDeliveryNumber(subject, prNumber) {
  const named = [...String(subject || '').matchAll(/\(#(\d+)\)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => n !== Number(prNumber));
  const unique = [...new Set(named)];
  return unique.length === 1 ? unique[0] : null;
}

module.exports = { parseLinkedIssues, subjectDeliveryNumber };