#!/usr/bin/env node
'use strict';

/**
 * Automated review for agent-authored PRs to `main`:
 *   1. request Copilot with the owner's token (the ruleset requests it as the bot author, which has no licence);
 *   2. withdraw reviewer requests an agent account made for anyone else (AEC-D-020);
 *   3. if Copilot has not started within PR_REVIEW_WAIT_MIN, record it as unavailable. No other reviewer runs.
 *
 *   node scripts/pr_review_request.js --pr <n> [--dry-run]
 *
 * Policy: docs/agent-efficiency/pr-review-cost-efficiency.md §Agent-authored PRs
 */

const { rest } = require('../.github/scripts/github-project-lib');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const {
  COPILOT_CANCEL_LOGINS,
  COPILOT_REVIEWER_LOGINS,
  STATES,
  agentRequestedReviewers,
  assessCursorReviewStatus,
  buildStateCommentBody,
  copilotRequested,
  copilotStarted,
  isConfirmedUnavailableReason,
  parseBotAuthors,
  parseStateMarker,
  shouldHandlePr,
} = require('./lib/pr_review_request_lib');

const MAX_PAGES = 10;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function listAll(path, token) {
  const items = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await rest('GET', `${path}${sep}per_page=100&page=${page}`, token);
    items.push(...(batch || []));
    if (!batch || batch.length < 100) return items;
  }
  return items;
}

function positiveNumber(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

async function snapshot(ctx) {
  const { base, token } = ctx;
  const [pull, events, reviews, reviewComments] = await Promise.all([
    rest('GET', `${base}/pulls/${ctx.prNumber}`, token),
    listAll(`${base}/issues/${ctx.prNumber}/events`, token),
    listAll(`${base}/pulls/${ctx.prNumber}/reviews`, token),
    listAll(`${base}/pulls/${ctx.prNumber}/comments`, token),
  ]);
  return { pull, events, reviews, reviewComments };
}

async function writeState(ctx, state) {
  const body = buildStateCommentBody({ ...state, updated_at: new Date().toISOString() });
  console.log(`state -> ${state.state}${state.reason ? ` (${state.reason})` : ''}`);
  if (ctx.dryRun) return;
  if (ctx.stateCommentId) {
    await rest('PATCH', `${ctx.base}/issues/comments/${ctx.stateCommentId}`, ctx.token, { body });
    return;
  }
  const created = await rest('POST', `${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token, { body });
  ctx.stateCommentId = created?.id ?? null;
}

/** Tries both documented reviewer logins; returns null on success, else the last error message. */
async function requestCopilot(ctx) {
  let lastError = 'no reviewer login accepted';
  for (const login of COPILOT_REVIEWER_LOGINS) {
    try {
      await rest('POST', `${ctx.base}/pulls/${ctx.prNumber}/requested_reviewers`, ctx.ownerToken, {
        reviewers: [login],
      });
      return null;
    } catch (error) {
      lastError = error.message;
    }
  }
  return lastError;
}

async function cancelCopilotRequest(ctx) {
  for (const login of COPILOT_CANCEL_LOGINS) {
    try {
      await rest('DELETE', `${ctx.base}/pulls/${ctx.prNumber}/requested_reviewers`, ctx.ownerToken, {
        reviewers: [login],
      });
    } catch {
      // Best effort: babysit treats a leftover request as superseded once the unavailable state is written.
    }
  }
}

/** Best effort: a leftover request never blocks merge, so a failure is logged and the Copilot flow continues. */
async function withdrawAgentReviewRequests(ctx, snap) {
  const reviewers = agentRequestedReviewers(snap, ctx.botAuthors);
  if (reviewers.length === 0) return;
  console.log(`withdraw agent-made review request: ${reviewers.join(', ')}`);
  if (ctx.dryRun) return;
  try {
    await rest('DELETE', `${ctx.base}/pulls/${ctx.prNumber}/requested_reviewers`, ctx.token, { reviewers });
  } catch (error) {
    console.log(`Could not withdraw review request: ${error.message}`);
  }
}

/** The request could not be made. Blocks merge (babysit exit 7) until a later run succeeds. */
async function recordConfigFailure(ctx, reason) {
  await writeState(ctx, { state: STATES.UNAVAILABLE, reason });
  process.exitCode = 1;
}

async function waitForCopilot(ctx, initialSnap) {
  let latest = initialSnap;
  if (copilotStarted(latest)) {
    await writeState(ctx, { state: STATES.COPILOT });
    return;
  }

  const deadline = Date.now() + ctx.waitMs;
  do {
    await sleep(ctx.pollMs);
    latest = await snapshot(ctx);
    if (latest.pull.state !== 'open') {
      console.log('PR closed while waiting; stopping');
      return;
    }
    await withdrawAgentReviewRequests(ctx, latest);
    if (copilotStarted(latest)) {
      await writeState(ctx, { state: STATES.COPILOT });
      return;
    }
  } while (Date.now() < deadline);

  if (!ctx.dryRun) await cancelCopilotRequest(ctx);
  await writeState(ctx, { state: STATES.UNAVAILABLE, reason: 'primary_providers_unavailable' });
}

async function beginCopilotRequest(ctx, snap) {
  if (copilotStarted(snap)) {
    await writeState(ctx, { state: STATES.COPILOT });
    return false;
  }

  if (!ctx.ownerToken) {
    console.log('No OWNER_COPILOT_REQUEST_TOKEN; Copilot cannot review an agent PR');
    await recordConfigFailure(ctx, 'missing_owner_copilot_token');
    return false;
  }

  if (!ctx.dryRun) {
    if (copilotRequested(snap.pull)) await cancelCopilotRequest(ctx);
    const error = await requestCopilot(ctx);
    if (error) {
      console.log(`Copilot request failed: ${error}`);
      await recordConfigFailure(ctx, 'copilot_request_failed');
      return false;
    }
  }
  await writeState(ctx, { state: STATES.REQUESTED, requested_at: new Date().toISOString() });
  return true;
}

async function run(ctx) {
  if (String(process.env.PR_REVIEW_FALLBACK || '').toLowerCase() === 'off') {
    console.log('PR_REVIEW_FALLBACK=off; nothing to do');
    return;
  }

  const first = await snapshot(ctx);
  const gate = shouldHandlePr(first.pull, ctx.botAuthors);
  if (!gate.ok) {
    console.log(`skip: ${gate.reason}`);
    return;
  }

  await withdrawAgentReviewRequests(ctx, first);

  const issueComments = await listAll(`${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token);
  const marker = parseStateMarker(issueComments);
  ctx.stateCommentId = marker.commentId;
  const markerState = marker.state;

  if (markerState?.state === STATES.COPILOT) {
    console.log('skip: already handled (copilot)');
    return;
  }
  const legacyCursor = assessCursorReviewStatus({ issueComments, reviews: first.reviews });
  if (markerState?.state === STATES.CURSOR_LAUNCHED && legacyCursor.state === 'complete') {
    console.log('skip: already reviewed (legacy Cursor review)');
    return;
  }
  // Any other `unavailable` reason (configuration, retired Cursor launch) is retried with a new Copilot request.
  if (markerState?.state === STATES.UNAVAILABLE && isConfirmedUnavailableReason(markerState.reason)) {
    console.log(`skip: unavailable (${markerState.reason})`);
    return;
  }
  if (markerState?.state === STATES.REQUESTED) {
    console.log('resume: Copilot request already recorded; waiting without re-request');
    return waitForCopilot(ctx, first);
  }

  const startedWait = await beginCopilotRequest(ctx, first);
  if (!startedWait) return;
  return waitForCopilot(ctx, first);
}

function buildContext(flags, env = process.env) {
  const repoSlug = env.GITHUB_REPOSITORY;
  const prNumber = Number(flags.pr || env.PR_NUMBER);
  if (!repoSlug || !Number.isInteger(prNumber) || prNumber <= 0) {
    throw new Error('GITHUB_REPOSITORY and --pr <number> (or PR_NUMBER) are required');
  }
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is required');
  return {
    repoSlug,
    prNumber,
    base: `/repos/${repoSlug}`,
    token: env.GITHUB_TOKEN,
    ownerToken: env.OWNER_COPILOT_REQUEST_TOKEN || '',
    botAuthors: parseBotAuthors(env.PR_REVIEW_BOT_AUTHORS),
    waitMs: positiveNumber(env.PR_REVIEW_WAIT_MIN, 8) * 60 * 1000,
    pollMs: positiveNumber(env.PR_REVIEW_POLL_SEC, 30) * 1000,
    dryRun: flags['dry-run'] === true || flags['dry-run'] === 'true' || env.DRY_RUN === 'true',
    stateCommentId: null,
  };
}

if (require.main === module) {
  const flags = parseFlags(process.argv.slice(2));
  Promise.resolve()
    .then(() => run(buildContext(flags)))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}

module.exports = { buildContext, run };