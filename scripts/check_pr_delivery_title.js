#!/usr/bin/env node
'use strict';

/**
 * CI / merge gate: PRs into main with `Refs #n` must name the delivered issue in the title.
 * Inputs via environment (untrusted title/body never inlined in shell):
 *   PR_TITLE, PR_BODY, PR_NUMBER, BASE_REF, PR_AUTHOR (optional), PR_LABELS_JSON (optional JSON array of names)
 */
const {
  evaluatePrDeliveryTitle,
  formatFailureMessage,
} = require('./lib/pr_delivery_title_rule');

function readLabels() {
  const raw = process.env.PR_LABELS_JSON || '[]';
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map((entry) =>
      typeof entry === 'string' ? { name: entry } : { name: String(entry?.name || '') },
    );
  } catch {
    return [];
  }
}

function main() {
  const prNumber = Number(process.env.PR_NUMBER || 0) || null;
  const result = evaluatePrDeliveryTitle({
    baseRefName: process.env.BASE_REF || '',
    title: process.env.PR_TITLE || '',
    body: process.env.PR_BODY || '',
    prNumber,
    authorLogin: process.env.PR_AUTHOR || '',
    labels: readLabels(),
  });
  if (result.ok) {
    console.log(JSON.stringify({ ok: true, ...result }));
    process.exit(0);
  }
  const message = formatFailureMessage(result);
  console.error(message);
  console.log(JSON.stringify({ ok: false, ...result }));
  process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = { main };