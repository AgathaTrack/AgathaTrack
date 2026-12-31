'use strict';

/**
 * Agent-authored PRs to `main` never get Copilot from the ruleset: GitHub requests it as the PR author,
 * and only the owner's personal account has a Copilot licence. The workflow requests Copilot with the
 * owner's token. No other reviewer stands in: when Copilot does not start it is recorded as unavailable.
 * Policy: docs/agent-efficiency/pr-review-cost-efficiency.md §Agent-authored PRs
 */

const STATE_MARKER_PREFIX = '<!-- pr-review-request:';
const STATE_MARKER_SUFFIX = '-->';
const CURSOR_REVIEW_MARKER = '<!-- cursor-pr-review -->';
const MARKER_AUTHOR = 'github-actions[bot]';
const DEFAULT_BOT_AUTHORS = Object.freeze(['pawpet-bot', 'pawpet-claude']);
/** Identity the review agent posts as when the runner cannot resolve the bot token's login. */
const DEFAULT_CURSOR_REVIEWER_LOGIN = 'pawpet-bot';
const COPILOT_REVIEWER_LOGINS = Object.freeze([
  'copilot-pull-request-reviewer[bot]',
  'copilot-pull-request-reviewer',
]);
/** A pending request lists the reviewer as `Copilot`; DELETE tries every spelling. */
const COPILOT_CANCEL_LOGINS = Object.freeze([...COPILOT_REVIEWER_LOGINS, 'Copilot']);

const STATES = Object.freeze({
  REQUESTED: 'requested',
  COPILOT: 'copilot',
  // Legacy: the Cursor fallback is retired; old PRs may still carry these markers.
  CURSOR_LAUNCH_INTENT: 'cursor-launch-intent',
  CURSOR_LAUNCHED: 'cursor-launched',
  UNAVAILABLE: 'unavailable',
});

/** Primary-review lifecycle phases for merge gates (issue #3032). */
const PRIMARY_PHASE = Object.freeze({
  NOT_REQUIRED: 'not_required',
  MISSING: 'missing',
  CONFIG_BLOCKED: 'config_blocked',
  IN_PROGRESS: 'in_progress',
  MERGE_ALLOWED: 'merge_allowed',
});

/** Unavailable reasons that block merge until the Copilot request works — not exit `3`. The runner retries them. */
const CONFIG_FAILURE_REASONS = Object.freeze(
  new Set(['missing_owner_copilot_token', 'copilot_request_failed']),
);

/** Recorded when Copilot was asked but did not start in time (babysit exit `3` exception). */
const CONFIRMED_UNAVAILABLE_REASONS = Object.freeze(new Set(['primary_providers_unavailable']));

function isConfigurationFailureReason(reason) {
  return CONFIG_FAILURE_REASONS.has(String(reason || ''));
}

function isConfirmedUnavailableReason(reason) {
  return CONFIRMED_UNAVAILABLE_REASONS.has(String(reason || ''));
}

function loginOf(entry) {
  return entry?.user?.login || entry?.author?.login || entry?.actor?.login || entry?.login || '';
}

// Review author is `copilot-pull-request-reviewer[bot]`; a pending request lists the reviewer as `Copilot`.
function isCopilotLogin(login) {
  return /^copilot/i.test(String(login || ''));
}

function parseBotAuthors(raw) {
  const list = String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : [...DEFAULT_BOT_AUTHORS];
}

/** @returns {{ ok: boolean, reason: string }} */
function shouldHandlePr(pull, botAuthors = DEFAULT_BOT_AUTHORS) {
  if (!pull) return { ok: false, reason: 'pr_not_found' };
  if (pull.state !== 'open') return { ok: false, reason: 'pr_not_open' };
  if (pull.draft) return { ok: false, reason: 'draft' };
  if (pull.base?.ref !== 'main') return { ok: false, reason: 'base_not_main' };
  if (pull.head?.repo?.full_name && pull.base?.repo?.full_name
    && pull.head.repo.full_name !== pull.base.repo.full_name) {
    return { ok: false, reason: 'fork' };
  }
  if (!botAuthors.includes(loginOf(pull))) return { ok: false, reason: 'author_not_agent' };
  return { ok: true, reason: 'agent_pr' };
}

/** Copilot has started or finished reviewing (work-started event, review, or inline comment). */
function copilotStarted({ events = [], reviews = [], reviewComments = [] }) {
  if (events.some((e) => e?.event === 'copilot_work_started')) return true;
  if (reviews.some((r) => isCopilotLogin(loginOf(r)))) return true;
  return reviewComments.some((c) => isCopilotLogin(loginOf(c)));
}

function copilotRequested(pull) {
  return (pull?.requested_reviewers || []).some((r) => isCopilotLogin(loginOf(r)));
}

/**
 * Pending non-Copilot reviewers whose latest request came from an agent account. Only Copilot and Codex are
 * needed on any PR (AEC-D-018), so the runner withdraws these. A request made by a person is kept.
 */
function agentRequestedReviewers({ pull, events = [] }, botAuthors = DEFAULT_BOT_AUTHORS) {
  const requesterOf = new Map();
  const at = (event) => Date.parse(event?.created_at || '') || 0;
  for (const event of [...events].sort((a, b) => at(a) - at(b))) {
    if (event?.event !== 'review_requested' || !event.requested_reviewer?.login) continue;
    requesterOf.set(event.requested_reviewer.login, event.review_requester?.login || loginOf(event));
  }
  return (pull?.requested_reviewers || [])
    .map(loginOf)
    .filter((login) => login && !isCopilotLogin(login) && botAuthors.includes(requesterOf.get(login)));
}

function buildStateMarker(state) {
  return `${STATE_MARKER_PREFIX} ${JSON.stringify(state)} ${STATE_MARKER_SUFFIX}`;
}

function describeState(state) {
  switch (state.state) {
    case STATES.REQUESTED:
      return 'Requested a Copilot review on behalf of the repo owner (agent-authored PR).';
    case STATES.COPILOT:
      return 'Copilot is reviewing this PR.';
    case STATES.UNAVAILABLE:
      if (isConfigurationFailureReason(state.reason)) {
        return `Automated review blocked (${state.reason}). Fix configuration before merge.`;
      }
      return `Copilot did not start (${state.reason || 'unknown'}). Babysit proceeds on self-review, CI and the Codex review where required.`;
    default:
      return 'Automated review state updated.';
  }
}

function buildStateCommentBody(state) {
  return `${buildStateMarker(state)}\n**Automated review:** ${describeState(state)}`;
}

/**
 * Latest trusted state marker. Only comments by `github-actions[bot]` count, so a PR author cannot
 * fake a "Copilot reviewed" state to skip review.
 * @returns {{ commentId: number|null, state: object|null }}
 */
function parseStateMarker(issueComments) {
  let found = { commentId: null, state: null };
  for (const comment of issueComments || []) {
    if (loginOf(comment) !== MARKER_AUTHOR) continue;
    const body = String(comment.body || '');
    const start = body.indexOf(STATE_MARKER_PREFIX);
    if (start === -1) continue;
    const end = body.indexOf(STATE_MARKER_SUFFIX, start + STATE_MARKER_PREFIX.length);
    if (end === -1) continue;
    try {
      const state = JSON.parse(body.slice(start + STATE_MARKER_PREFIX.length, end).trim());
      found = { commentId: comment.id ?? null, state };
    } catch {
      // Malformed markers are ignored; the next valid one wins.
    }
  }
  return found;
}

function isCursorReviewBody(body) {
  return String(body || '').includes(CURSOR_REVIEW_MARKER);
}

/** Marked body from the identity the runner launched the agent as; a quoted marker from anyone else is not the review. */
function isTrustedCursorReview(login, body, reviewerLogin) {
  return Boolean(reviewerLogin) && login === reviewerLogin && isCursorReviewBody(body);
}

/**
 * Babysit view of the review request, from the trusted state marker. A Cursor review that already ran on an
 * old PR still counts; one that did not is no longer awaited.
 * `supersedesCopilot` — the runner gave up on Copilot, so a leftover Copilot request is not "in progress".
 * @returns {{ state: 'skipped'|'pending'|'complete'|'unavailable', reason: string, inlineCommentCount: number,
 *   reviewerLogin: string|null, supersedesCopilot: boolean }}
 */
function assessCursorReviewStatus({ issueComments = [], reviews = [], reviewComments = [] }) {
  const { state } = parseStateMarker(issueComments);
  const result = (fields) => ({ inlineCommentCount: 0, reviewerLogin: null, supersedesCopilot: false, ...fields });
  switch (state?.state) {
    case STATES.REQUESTED:
      return result({ state: 'pending', reason: 'awaiting_copilot' });
    case STATES.COPILOT:
      return result({ state: 'skipped', reason: 'copilot_reviewing' });
    case STATES.UNAVAILABLE: {
      const reason = state.reason || 'unavailable';
      if (isConfigurationFailureReason(reason)) {
        return result({ state: 'blocked', reason, supersedesCopilot: true });
      }
      return result({ state: 'unavailable', reason, supersedesCopilot: true });
    }
    case STATES.CURSOR_LAUNCHED: {
      const reviewerLogin = state.reviewer_login || DEFAULT_CURSOR_REVIEWER_LOGIN;
      const launchedAt = Date.parse(state.launched_at || '') || 0;
      const trusted = (entry) => isTrustedCursorReview(loginOf(entry), entry?.body, reviewerLogin);
      const inlineCommentCount = reviewComments.filter(trusted).length;
      const done = reviews.some((r) => trusted(r) && (Date.parse(r.submitted_at || '') || 0) >= launchedAt);
      return result({
        state: done ? 'complete' : 'skipped',
        reason: done ? 'review_submitted' : 'legacy_review_not_awaited',
        inlineCommentCount,
        reviewerLogin,
        supersedesCopilot: done,
      });
    }
    default:
      return result({ state: 'skipped', reason: 'not_requested' });
  }
}

/**
 * Whether an eligible agent PR has completed the trusted primary-review dispatch lifecycle.
 * @returns {{ required: boolean, phase: string, reason: string, mergeAllowed: boolean, recoveryRecommended: boolean }}
 */
function assessPrimaryReviewLifecycle({ pull, issueComments = [], reviews = [], reviewComments = [] }) {
  const gate = shouldHandlePr(pull);
  if (!gate.ok) {
    return {
      required: false,
      phase: PRIMARY_PHASE.NOT_REQUIRED,
      reason: gate.reason,
      mergeAllowed: true,
      recoveryRecommended: false,
    };
  }

  const { state } = parseStateMarker(issueComments);
  if (!state) {
    return {
      required: true,
      phase: PRIMARY_PHASE.MISSING,
      reason: 'primary_lifecycle_missing',
      mergeAllowed: false,
      recoveryRecommended: true,
    };
  }

  switch (state.state) {
    case STATES.REQUESTED:
      return {
        required: true,
        phase: PRIMARY_PHASE.IN_PROGRESS,
        reason: state.state,
        mergeAllowed: false,
        recoveryRecommended: false,
      };
    case STATES.COPILOT: {
      const copilotReviewSubmitted = (reviews || []).some((r) => isCopilotLogin(loginOf(r)));
      if (!copilotReviewSubmitted) {
        return {
          required: true,
          phase: PRIMARY_PHASE.IN_PROGRESS,
          reason: 'copilot_awaiting_submitted_review',
          mergeAllowed: false,
          recoveryRecommended: false,
        };
      }
      return {
        required: true,
        phase: PRIMARY_PHASE.MERGE_ALLOWED,
        reason: 'copilot',
        mergeAllowed: true,
        recoveryRecommended: false,
      };
    }
    case STATES.CURSOR_LAUNCHED: {
      const cursor = assessCursorReviewStatus({ issueComments, reviews, reviewComments });
      if (cursor.state === 'complete') {
        return {
          required: true,
          phase: PRIMARY_PHASE.MERGE_ALLOWED,
          reason: 'cursor_complete',
          mergeAllowed: true,
          recoveryRecommended: false,
        };
      }
      return {
        required: true,
        phase: PRIMARY_PHASE.MISSING,
        reason: cursor.reason,
        mergeAllowed: false,
        recoveryRecommended: true,
      };
    }
    case STATES.UNAVAILABLE:
      if (isConfigurationFailureReason(state.reason)) {
        return {
          required: true,
          phase: PRIMARY_PHASE.CONFIG_BLOCKED,
          reason: state.reason,
          mergeAllowed: false,
          recoveryRecommended: true,
        };
      }
      if (isConfirmedUnavailableReason(state.reason)) {
        return {
          required: true,
          phase: PRIMARY_PHASE.MERGE_ALLOWED,
          reason: state.reason,
          mergeAllowed: true,
          recoveryRecommended: false,
        };
      }
      return {
        required: true,
        phase: PRIMARY_PHASE.CONFIG_BLOCKED,
        reason: state.reason || 'unavailable',
        mergeAllowed: false,
        recoveryRecommended: true,
      };
    default:
      return {
        required: true,
        phase: PRIMARY_PHASE.MISSING,
        reason: 'unknown_marker_state',
        mergeAllowed: false,
        recoveryRecommended: true,
      };
  }
}

module.exports = {
  STATE_MARKER_PREFIX,
  CURSOR_REVIEW_MARKER,
  MARKER_AUTHOR,
  DEFAULT_BOT_AUTHORS,
  DEFAULT_CURSOR_REVIEWER_LOGIN,
  COPILOT_REVIEWER_LOGINS,
  COPILOT_CANCEL_LOGINS,
  STATES,
  PRIMARY_PHASE,
  CONFIG_FAILURE_REASONS,
  loginOf,
  isCopilotLogin,
  isConfigurationFailureReason,
  isConfirmedUnavailableReason,
  parseBotAuthors,
  shouldHandlePr,
  copilotStarted,
  copilotRequested,
  agentRequestedReviewers,
  buildStateMarker,
  buildStateCommentBody,
  parseStateMarker,
  isCursorReviewBody,
  isTrustedCursorReview,
  assessCursorReviewStatus,
  assessPrimaryReviewLifecycle,
};
