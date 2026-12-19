'use strict';

/**
 * Frozen secondary review policy. SSOT: docs/agent-efficiency/features/secondary-code-review.md
 * Repo variable SECONDARY_REVIEW_MODE may only narrow committed MODE (never widen).
 */

const POLICY_REV = 1;

/** @typedef {'off' | 'main-only' | 'all'} SecondaryReviewMode */

const COMMITTED_MODE = 'main-only';

const CONFIG = Object.freeze({
  policyRev: POLICY_REV,
  mode: COMMITTED_MODE,
  preferredProvider: 'codex',
  fallbackProvider: 'claude',
  maxReviewRounds: 2,
  startTimeoutMin: 3,
  reviewTimeoutMin: 15,
  failOpen: false,
  premiumModelEscalation: false,
  automaticSecurityReview: false,
  cooldownMinDefault: 60,
  ownerLogins: Object.freeze([]),
  labelRequest: 'secondary-review-requested',
  claude: Object.freeze({
    model: 'claude-sonnet-5-5',
    effort: 'medium',
    maxTurns: 12,
    timeoutMin: 15,
  }),
  codex: Object.freeze({
    model: 'provider-managed',
    triggerIdentity: 'owner_pat',
    triggerPhrase: '@codex review',
    ownerTokenEnv: 'OWNER_CODEX_REQUEST_TOKEN',
  }),
  relaySenderAllowlist: Object.freeze(['pawpet-bot', 'pawpet-claude']),
});

const MODE_RANK = Object.freeze({ off: 0, 'main-only': 1, all: 2 });

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {SecondaryReviewMode}
 */
function resolveEffectiveMode(env = process.env) {
  const committed = CONFIG.mode;
  const raw = env.SECONDARY_REVIEW_MODE;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return committed;
  }
  const variable = String(raw).trim();
  if (!Object.hasOwn(MODE_RANK, variable)) {
    throw new Error(`SECONDARY_REVIEW_MODE invalid: ${variable}`);
  }
  const committedRank = MODE_RANK[committed];
  const variableRank = MODE_RANK[variable];
  if (variableRank > committedRank) {
    throw new Error(
      `SECONDARY_REVIEW_MODE=${variable} would widen committed mode ${committed}; forbidden`,
    );
  }
  return /** @type {SecondaryReviewMode} */ (variable);
}

function getSecondaryReviewConfig(env = process.env) {
  return {
    ...CONFIG,
    effectiveMode: resolveEffectiveMode(env),
  };
}

module.exports = {
  CONFIG,
  COMMITTED_MODE,
  POLICY_REV,
  MODE_RANK,
  resolveEffectiveMode,
  getSecondaryReviewConfig,
};
