'use strict';

const { getSecondaryReviewConfig, POLICY_REV } = require('./secondary_review_config');
const { assessCodexCoverage, isCodexBotLogin } = require('./codex_review_adapter');

const CLAUDE_SECONDARY_MARKER = '<!-- claude-secondary-review:v1 -->';
const EXECUTE_PLAN_INTEGRATION_RE = /^cursor\/.*-integration-/;

/**
 * @param {string} headRef
 * @returns {boolean}
 */
function isExecutePlanV2IntegrationHead(headRef) {
  return EXECUTE_PLAN_INTEGRATION_RE.test(String(headRef || ''));
}

/**
 * @param {object} pull REST pull
 * @param {object} [opts]
 */
function evaluateSecondaryRequirement(pull, opts = {}) {
  const env = opts.env || process.env;
  const config = getSecondaryReviewConfig(env);
  const effectiveMode = opts.effectiveMode || config.effectiveMode;
  const baseRef = pull?.base?.ref || '';
  const headRef = pull?.head?.ref || '';

  if (effectiveMode === 'off') {
    return {
      required: false,
      state: 'not-required',
      reason: 'mode-off',
      policyRev: POLICY_REV,
    };
  }

  if (isExecutePlanV2IntegrationHead(headRef)) {
    return {
      required: false,
      state: 'not-required',
      reason: 'execute-plan-v2',
      policyRev: POLICY_REV,
    };
  }

  if (effectiveMode === 'main-only' && baseRef !== 'main') {
    return {
      required: false,
      state: 'not-required',
      reason: 'main-only-base',
      policyRev: POLICY_REV,
    };
  }

  if (pull?.state !== 'open' || pull?.draft) {
    return {
      required: false,
      state: 'not-required',
      reason: 'pr_not_eligible',
      policyRev: POLICY_REV,
    };
  }

  return {
    required: true,
    state: 'required',
    reason: 'mode-active',
    policyRev: POLICY_REV,
    effectiveMode,
  };
}

/**
 * Gate decision after primary mergeReady.
 * @returns {{ pass: boolean, exitCode: number|null, secondary: object }}
 */
function evaluateSecondaryGate({
  pull,
  reviews = [],
  issueComments = [],
  waiver = null,
  env = process.env,
  effectiveMode = undefined,
}) {
  const requirement = evaluateSecondaryRequirement(pull, { env, effectiveMode });
  const headSha = pull?.head?.sha || '';
  const secondary = {
    requirement,
    preferredProvider: getSecondaryReviewConfig(env).preferredProvider,
    policyRev: POLICY_REV,
    requestedSha: headSha,
    reviewedSha: null,
    provider: null,
    waiver: waiver || null,
    codex: null,
  };

  if (!requirement.required) {
    return { pass: true, exitCode: null, secondary: { ...secondary, state: requirement.state } };
  }

  if (waiver?.sha && waiver.sha === headSha) {
    return { pass: true, exitCode: null, secondary: { ...secondary, state: 'waived', reviewedSha: headSha } };
  }

  const codex = assessCodexCoverage({ headSha, reviews, issueComments });
  secondary.codex = codex;
  if (codex.blocked) {
    return { pass: false, exitCode: 5, secondary: { ...secondary, state: 'blocked', reason: codex.reason } };
  }
  if (codex.covered) {
    return {
      pass: true,
      exitCode: null,
      secondary: { ...secondary, state: 'completed', provider: 'codex', reviewedSha: codex.reviewSha },
    };
  }

  if (codex.stale) {
    return {
      pass: false,
      exitCode: 4,
      secondary: { ...secondary, state: 'stale', reviewedSha: codex.reviewSha, reason: codex.reason },
    };
  }

  return {
    pass: false,
    exitCode: 4,
    secondary: { ...secondary, state: 'not-requested', reason: codex.reason },
  };
}

function isClaudeSecondaryReview(review) {
  const login = review?.user?.login || '';
  if (login !== 'pawpet-claude') return false;
  return String(review?.body || '').includes(CLAUDE_SECONDARY_MARKER);
}

module.exports = {
  evaluateSecondaryRequirement,
  evaluateSecondaryGate,
  isExecutePlanV2IntegrationHead,
  isClaudeSecondaryReview,
  isCodexBotLogin,
  CLAUDE_SECONDARY_MARKER,
};