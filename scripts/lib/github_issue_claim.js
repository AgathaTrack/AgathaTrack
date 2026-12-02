'use strict';

/**
 * Claim check for `start-work` (#2907). Decides whether an issue is already held by another run or
 * agent. Pure: it reads the issue and its comments and makes no GitHub calls.
 *
 * It reuses the holder notions the pipeline already writes, and does not add a new one:
 *   - live activity: `hasLivePipelineActivity` (stalledInactivityHours and ackWindowMin from config);
 *   - the engine's run holder: `deriveLaunchFacts().deliveryAgentId`, else the newest `v2:launch` or
 *     `v2:launch-pending` agent (a launch in flight, or a doorbell with no delivery record);
 *   - other fresh markers: the `/ship-issue` lease and an active trusted run marker, when another login wrote them;
 *   - the `busy` label and the assignees, when nothing above names a holder.
 *
 * Identity is the GitHub login. Pool agents share logins (cursor-a and cursor-b act as pawpet-bot;
 * claude-a and claude-b act as pawpet-claude), so a login match cannot tell two agents on one login apart.
 * Duplicates on one login are caught by the duplicate open-PR guard (scripts/check_duplicate_open_pr.js).
 */

const { deriveLaunchFacts, listLaunchRecords } = require('../issue_pipeline_v2_launch');
const { resolveAgent } = require('../issue_pipeline_v2_config');
const { hasLivePipelineActivity, isFresh, commentAtMs, HOUR } = require('./pipeline_busy_activity');
const { findTrustedRunMarker, isActiveRunMarker } = require('./pipeline_run_marker');
const { findLatestShipLease, isFreshShipLease } = require('../issue_pipeline_v2_ship_lease');

const FREE = (reason) => ({ held: false, holder: null, reason });
const HELD = (holder, reason) => ({ held: true, holder, reason });

function authorOfComment(comments, commentId) {
  const comment = (comments || []).find((c) => c.id === commentId);
  return comment?.user?.login || null;
}

/** The login that acts for a pool agent id (its `actsAs`), or the id itself for an unknown agent. */
function loginForAgent(agentId, config) {
  return resolveAgent(config, agentId)?.actsAs || agentId;
}

/**
 * The newest agent the engine started (`v2:launch` or `v2:launch-pending`), unless a failed launch
 * is newer. Acked records carry no agent, so they are skipped to reach the run they acknowledge.
 */
function lastStartedEngineAgent({ comments, engineLogins }) {
  const records = listLaunchRecords({ comments, engineLogins });
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i];
    if (record.kind === 'launch-failed') return null;
    if (record.kind === 'launch' || record.kind === 'launch-pending') return record.agent || null;
  }
  return null;
}

/**
 * Whether `start-work` by `me` finds the issue held by someone else.
 *
 * @param {object} opts
 * @param {string[]} opts.labels            issue label names
 * @param {string[]} opts.assignees         assignee logins
 * @param {object[]} opts.comments          issue comments (any order; the GitHub REST shape)
 * @param {string}   opts.me                the caller's login
 * @param {object}   opts.config            loaded pipeline config (limits, engine.logins, agents)
 * @param {number}  [opts.now]              epoch ms, for tests
 * @returns {{ held: boolean, holder: string|null, reason: string }}
 */
function evaluateClaim({ labels = [], assignees = [], comments = [], me, config, now = Date.now() }) {
  const limits = config.limits;
  const engineLogins = config.engine?.logins || [];
  const busy = labels.includes('busy');
  const freshnessMs = limits.stalledInactivityHours * HOUR;

  // Pipeline activity (engine records, run and lease markers), as the watchdog reads it.
  const engineLive = hasLivePipelineActivity({ comments, now, limits, engineLogins, issueIsBusy: busy, issueLabels: labels });
  // A manual claim (a plain start-work comment, no marker) is activity too, within the same window.
  const latestCommentMs = Math.max(-Infinity, ...comments.map(commentAtMs).filter(Number.isFinite));
  const recentComment = busy && isFresh(latestCommentMs, now, freshnessMs);
  if (!engineLive && !recentComment) return FREE('no live activity; any busy label is stale');

  const lease = findLatestShipLease(comments);
  if (lease && isFreshShipLease({ comments, now, labels })) {
    const author = authorOfComment(comments, lease.commentId);
    if (author && author !== me) return HELD(author, 'a fresh /ship-issue lease');
  }

  const trusted = findTrustedRunMarker(comments);
  if (trusted && isActiveRunMarker(trusted.marker)) {
    const author = trusted.comment.user?.login || null;
    if (isFresh(commentAtMs(trusted.comment), now, freshnessMs) && author && author !== me) {
      return HELD(author, 'an active run marker');
    }
  }

  if (engineLive) {
    const engineAgent = deriveLaunchFacts({ comments, engineLogins, labels, attempts: 0 }).deliveryAgentId
      || lastStartedEngineAgent({ comments, engineLogins });
    if (engineAgent) {
      const login = loginForAgent(engineAgent, config);
      if (login === me) return FREE(`caller is the engine-launched run ${engineAgent}`);
      return HELD(login, `engine run ${engineAgent}`);
    }
  }

  const others = assignees.filter((login) => login !== me);
  if (busy && others.length > 0) {
    return HELD(others.join(', '), 'busy and assigned to another login');
  }
  return FREE(busy ? 'busy, held by the caller or by no named holder' : 'live activity with no holder');
}

module.exports = { evaluateClaim, loginForAgent, lastStartedEngineAgent };
