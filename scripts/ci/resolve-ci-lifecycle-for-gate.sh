#!/usr/bin/env bash
# Resolve effective PR lifecycle outcome for assert-ci-gate (GH-03).
set -euo pipefail

EVENT_IS_PR="${CI_EVENT_IS_PULL_REQUEST:-false}"
PR_ELIGIBILITY_RESULT="${CI_PR_ELIGIBILITY_RESULT:-}"
PRIMARY="${CI_PR_LIFECYCLE_OUTCOME:-}"
SECONDARY="${CI_SCOPE_LIFECYCLE_OUTCOME:-}"

node <<'NODE'
const {
  assertLifecycleGateInputs,
  resolveEffectiveLifecycleOutcome,
  isAllowedLifecycleSkip,
  OUTCOMES,
} = require('../lib/ci_pr_eligibility');

const eventIsPr = process.env.CI_EVENT_IS_PULL_REQUEST === 'true';
const gate = assertLifecycleGateInputs({
  eventIsPullRequest: eventIsPr,
  prEligibilityResult: process.env.CI_PR_ELIGIBILITY_RESULT || '',
  primaryOutcome: process.env.CI_PR_LIFECYCLE_OUTCOME || '',
});
const merged = resolveEffectiveLifecycleOutcome(
  { outcome: process.env.CI_PR_LIFECYCLE_OUTCOME || 'proceed', reason: process.env.CI_PR_LIFECYCLE_REASON || '' },
  process.env.CI_SCOPE_LIFECYCLE_OUTCOME
    ? { outcome: process.env.CI_SCOPE_LIFECYCLE_OUTCOME, reason: process.env.CI_SCOPE_LIFECYCLE_REASON || '' }
    : null,
);

if (!gate.ok) {
  console.error(`CI lifecycle gate: ${gate.reason}`);
  process.exit(1);
}

const effective = merged.effective;
if (effective !== OUTCOMES.PROCEED) {
  if (!isAllowedLifecycleSkip(effective)) {
    console.error(`CI lifecycle gate: unexpected outcome ${effective}`);
    process.exit(1);
  }
  const fs = require('fs');
  const out = process.env.GITHUB_OUTPUT;
  if (out) {
    fs.appendFileSync(out, `effective_outcome=${effective}\n`);
    fs.appendFileSync(out, `effective_reason=${merged.reason}\n`);
    fs.appendFileSync(out, `lifecycle_skip=true\n`);
  }
  process.exit(0);
}

const fs = require('fs');
const out = process.env.GITHUB_OUTPUT;
if (out) {
  fs.appendFileSync(out, `effective_outcome=proceed\n`);
  fs.appendFileSync(out, `lifecycle_skip=false\n`);
}
NODE