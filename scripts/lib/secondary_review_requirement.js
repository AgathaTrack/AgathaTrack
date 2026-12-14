'use strict';

const { getSecondaryReviewConfig, POLICY_REV } = require('./secondary_review_config');
const { isExecutePlanV2ProgrammePull } = require('./execute_plan_programme_pull');

function evaluateSecondaryRequirement(pull, opts = {}) {
  const env = opts.env || process.env;
  const config = getSecondaryReviewConfig(env);
  const effectiveMode = opts.effectiveMode || config.effectiveMode;
  const baseRef = pull?.base?.ref || '';

  if (effectiveMode === 'off') {
    return { required: false, state: 'not-required', reason: 'mode-off', policyRev: POLICY_REV };
  }
  if (isExecutePlanV2ProgrammePull(pull)) {
    return { required: false, state: 'not-required', reason: 'execute-plan-v2', policyRev: POLICY_REV };
  }
  if (effectiveMode === 'main-only' && baseRef !== 'main') {
    return { required: false, state: 'not-required', reason: 'main-only-base', policyRev: POLICY_REV };
  }
  if (pull?.state !== 'open' || pull?.draft) {
    return { required: false, state: 'not-required', reason: 'pr_not_eligible', policyRev: POLICY_REV };
  }
  return {
    required: true,
    state: 'required',
    reason: 'mode-active',
    policyRev: POLICY_REV,
    effectiveMode,
  };
}

module.exports = { evaluateSecondaryRequirement };