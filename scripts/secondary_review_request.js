#!/usr/bin/env node
'use strict';

/**
 * Secondary review actuator — Codex first (owner PAT configurable).
 *   node scripts/secondary_review_request.js --pr <n> [--dry-run]
 *
 * Runs from secondary-review-request.yml (workflow_dispatch on main only).
 */

const { execFileSync } = require('child_process');
const path = require('path');
const { rest } = require('../.github/scripts/github-project-lib');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { getSecondaryReviewConfig } = require('./lib/secondary_review_config');
const { evaluateSecondaryRequirement } = require('./lib/secondary_review_requirement');
const {
  isSecondaryReviewHeadReady,
  mergeCommitStatusesIntoRollup,
} = require('./lib/babysit_merge_ruleset_ci_lib');
const { isCopilotWaitExpired, primaryReviewHold } = require('./lib/babysit_pr_reviews_lib');
const {
  STATES,
  buildStateCommentBody,
  parseStateMarker,
  reconcileCodexActuator,
  buildCodexTriggerComment,
  resolveTriggerToken,
  isConfigurationFailureReason,
} = require('./lib/secondary_review_request_lib');

const MAX_PAGES = 10;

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

async function writeState(ctx, state) {
  const body = buildStateCommentBody({ ...state, updated_at: new Date().toISOString() });
  console.log(`secondary state -> ${state.state}${state.reason ? ` (${state.reason})` : ''}`);
  if (ctx.dryRun) return;
  if (ctx.stateCommentId) {
    await rest('PATCH', `${ctx.base}/issues/comments/${ctx.stateCommentId}`, ctx.token, { body });
    return;
  }
  const created = await rest('POST', `${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token, { body });
  ctx.stateCommentId = created?.id ?? null;
}

async function postCodexTrigger(ctx, headSha, ownerToken) {
  const config = getSecondaryReviewConfig();
  const body = buildCodexTriggerComment(headSha, config);
  if (ctx.dryRun) {
    console.log(`[dry-run] would post Codex trigger for ${headSha.slice(0, 7)}`);
    return;
  }
  await rest('POST', `${ctx.base}/issues/${ctx.prNumber}/comments`, ownerToken, { body });
}

function readReviewHead(ctx) {
  const raw = execFileSync('gh', [
    'pr', 'view', String(ctx.prNumber), '--repo', ctx.repoSlug,
    '--json', 'headRefOid,statusCheckRollup',
  ], { encoding: 'utf8' });
  const pr = JSON.parse(raw);
  const statusRaw = execFileSync(
    'gh',
  [
      'api',
      `repos/${ctx.repoSlug}/commits/${pr.headRefOid}/status`,
      '-H',
      'Accept: application/vnd.github+json',
    ],
    { encoding: 'utf8' },
  );
  const statuses = JSON.parse(statusRaw).statuses || [];
  pr.statusCheckRollup = mergeStatusesWithFinishTimes(pr.statusCheckRollup, statuses);
  return pr;
}

/**
 * The rollup with commit statuses merged in, each status carrying its own finish time (`completedAt`), so the
 * watchdog's settle window counts it. Without a time a status would look settled at once.
 */
function mergeStatusesWithFinishTimes(statusCheckRollup, statuses) {
  const finishedAt = new Map((statuses || []).map((s) => [s.context, s.updated_at || s.created_at]));
  return mergeCommitStatusesIntoRollup(statusCheckRollup, statuses).map((c) => (
    c.completedAt || c.status !== 'COMPLETED' || !finishedAt.get(c.name)
      ? c : { ...c, completedAt: finishedAt.get(c.name) }));
}

/**
 * Reason to hold the Codex request until the primary review is finished, or null.
 * Uses the `collect` report the babysit gate reads; an unreadable report throws, so no round is spent.
 */
async function readPrimaryReviewHold(ctx) {
  const report = JSON.parse(execFileSync(
    process.execPath,
    [path.join(__dirname, 'babysit_pr_reviews.js'), 'collect', '--pr', `${ctx.repoSlug}#${ctx.prNumber}`],
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
  ));
  const hold = primaryReviewHold(report);
  if (hold !== 'primary_review_pending') return hold;
  const timeline = await listAll(`${ctx.base}/issues/${ctx.prNumber}/timeline`, ctx.token);
  return primaryReviewHold(report, { copilotWaitExpired: isCopilotWaitExpired({ timeline }) });
}

async function snapshot(ctx) {
  const { base, token, prNumber } = ctx;
  const [pull, reviews, issueComments] = await Promise.all([
    rest('GET', `${base}/pulls/${prNumber}`, token),
    listAll(`${base}/pulls/${prNumber}/reviews`, token),
    listAll(`${base}/issues/${prNumber}/comments`, token),
  ]);
  return { pull, reviews, issueComments };
}

async function run(ctx) {
  if (String(process.env.SECONDARY_REVIEW_ACTUATOR || 'on').toLowerCase() === 'off') {
    console.log('SECONDARY_REVIEW_ACTUATOR=off; nothing to do');
    return;
  }

  const config = getSecondaryReviewConfig();
  if (config.effectiveMode === 'off') {
    console.log('secondary review mode off; nothing to do');
    return;
  }

  const snap = await snapshot(ctx);
  if (snap.pull.state !== 'open' || snap.pull.draft) {
    console.log('skip: PR not eligible');
    return;
  }

  const requirement = evaluateSecondaryRequirement(snap.pull);
  if (!requirement.required) {
    console.log(`skip: ${requirement.reason}`);
    return;
  }

  const marker = parseStateMarker(snap.issueComments);
  ctx.stateCommentId = marker.commentId;
  const markerState = marker.state;

  const plan = reconcileCodexActuator({
    pull: snap.pull,
    issueComments: snap.issueComments,
    reviews: snap.reviews,
    markerState,
    env: process.env,
  });

  switch (plan.action) {
    case 'complete':
      if (markerState?.state !== STATES.CODEX_COMPLETE || markerState.head_sha !== snap.pull.head.sha) {
        await writeState(ctx, {
          state: STATES.CODEX_COMPLETE,
          head_sha: snap.pull.head.sha,
          reason: plan.reason,
          round: markerState?.round,
        });
      } else {
        console.log('skip: already complete for head');
      }
      return;
    case 'wait':
      console.log(`wait: ${plan.reason}`);
      return;
    case 'blocked':
      await writeState(ctx, {
        state: STATES.BLOCKED,
        head_sha: snap.pull.head.sha,
        reason: plan.reason,
        round: markerState?.round,
      });
      process.exitCode = 1;
      return;
    case 'unavailable': {
      const now = new Date().toISOString();
      await writeState(ctx, {
        state: STATES.UNAVAILABLE,
        head_sha: snap.pull.head.sha,
        reason: plan.classification || plan.reason,
        unavailable_at: now,
        requested_at: markerState?.requested_at || now,
        round: markerState?.round,
      });
      console.log('Codex unavailable; it is asked again after the cooldown');
      return;
    }
    case 'request': {
      const headSha = snap.pull.head.sha;
      const hold = await readPrimaryReviewHold(ctx);
      if (hold) {
        console.log(`wait: primary review not finished (${hold})`);
        return;
      }
      // Last read before spending a round: it also rejects a head that moved during the checks above.
      if (!isSecondaryReviewHeadReady(readReviewHead(ctx), headSha)) {
        console.log('wait: CI is not green for the current PR head');
        return;
      }
      const ownerToken = resolveTriggerToken(process.env, config);
      if (!ownerToken && !ctx.dryRun) {
        await writeState(ctx, {
          state: STATES.UNAVAILABLE,
          reason: 'missing_owner_codex_token',
          head_sha: headSha,
          round: markerState?.round,
        });
        process.exitCode = 1;
        return;
      }
      const round = Number.isFinite(plan.round) ? plan.round : Math.max(1, Number(markerState?.round || 0));
      await writeState(ctx, {
        state: STATES.CODEX_INTENT,
        head_sha: headSha,
        intent_at: new Date().toISOString(),
        reason: plan.reason,
        round,
      });
      await postCodexTrigger(ctx, headSha, ownerToken);
      await writeState(ctx, {
        state: STATES.CODEX_REQUESTED,
        head_sha: headSha,
        requested_at: new Date().toISOString(),
        reason: plan.reason,
        trigger: config.codex?.triggerIdentity || 'owner_pat',
        round,
      });
      return;
    }
    default:
      await writeState(ctx, {
        state: STATES.UNAVAILABLE,
        reason: 'codex_request_unknown_outcome',
        head_sha: snap.pull.head.sha,
      });
      if (isConfigurationFailureReason('codex_request_unknown_outcome')) {
        process.exitCode = 1;
      }
  }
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

module.exports = {
  buildContext,
  listAll,
  mergeStatusesWithFinishTimes,
  readPrimaryReviewHold,
  readReviewHead,
  reconcileCodexActuator,
  run,
  snapshot,
};
