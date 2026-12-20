'use strict';

const { getSecondaryReviewConfig, POLICY_REV } = require('./secondary_review_config');
const { assessCodexCoverage, isCodexBotLogin } = require('./codex_review_adapter');
const { assessClaudeCoverage } = require('./secondary_review_claude_lib');
const { assessSecondaryControls } = require('./secondary_review_controls');
const {
  findProviderSignal,
  isProviderUnavailableClassification,
} = require('./secondary_review_request_lib');
const { evaluateSecondaryRequirement } = require('./secondary_review_requirement');
const { isExecutePlanV2ProgrammePull } = require('./execute_plan_programme_pull');

const { CLAUDE_SECONDARY_MARKER } = require('./secondary_review_claude_lib');

/**
 * Gate decision after primary mergeReady.
 * @returns {{ pass: boolean, exitCode: number|null, secondary: object }}
 */
function evaluateSecondaryGate({
  pull,
  reviews = [],
  issueComments = [],
  env = process.env,
  effectiveMode = undefined,
  verifyClaudeRun = undefined,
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
    waiver: null,
    codex: null,
  };

  if (!requirement.required) {
    return { pass: true, exitCode: null, secondary: { ...secondary, state: requirement.state } };
  }

  const controls = assessSecondaryControls({ pull, issueComments, env });
  secondary.waiver = controls.waiver;
  const budgetBlocked = controls.reason === 'review_round_budget_exhausted';
  if (controls.blocked && !budgetBlocked) {
    return {
      pass: false,
      exitCode: controls.exitCode || 5,
      secondary: { ...secondary, state: 'blocked', reason: controls.reason, controls },
    };
  }
  if (controls.reason === 'waiver') {
    return {
      pass: true,
      exitCode: null,
      secondary: { ...secondary, state: 'waived', provider: 'waiver', reviewedSha: headSha },
    };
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

  const providerSignal = findProviderSignal(issueComments, headSha);
  const allowClaudeFallback =
    providerSignal && isProviderUnavailableClassification(providerSignal.classification);
  if (allowClaudeFallback) {
    const claude = assessClaudeCoverage({
      headSha,
      prNumber: pull?.number,
      reviews,
      issueComments,
      prAuthorLogin: pull?.user?.login || '',
      env,
      ...(verifyClaudeRun ? { verifyClaudeRun } : {}),
    });
    secondary.claude = claude;
    if (claude.blocked) {
      return { pass: false, exitCode: 5, secondary: { ...secondary, state: 'blocked', reason: claude.reason } };
    }
    if (claude.covered) {
      return {
        pass: true,
        exitCode: null,
        secondary: { ...secondary, state: 'completed', provider: 'claude', reviewedSha: claude.reviewSha },
      };
    }
    return {
      pass: false,
      exitCode: 4,
      secondary: { ...secondary, state: 'claude_pending', reason: claude.reason },
    };
  }

  if (budgetBlocked) {
    return {
      pass: false,
      exitCode: 5,
      secondary: { ...secondary, state: 'blocked', reason: controls.reason, controls },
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
  isExecutePlanV2ProgrammePull,
  isClaudeSecondaryReview,
  isCodexBotLogin,
  CLAUDE_SECONDARY_MARKER,
};
