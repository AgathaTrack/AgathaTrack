'use strict';

/**
 * Delivery worker launch records for close-out authority, worker exit, and activity
 * (PIPE-V2-D-CLOSE-006, PIPE-V2-D-HANDOFF-002, issue 3136 stranded close-out).
 */

const { listLaunchRecords, parseLaunchComment } = require('../issue_pipeline_v2_launch');
const { resolveAgent } = require('../issue_pipeline_v2_config');
const { commitOf } = require('../issue_pipeline_v2_secrets');

const AAT_RELAUNCH = /<!--\s*v2:aat-relaunch\b([^>]*)-->/i;
const WATCHDOG_MARKER = '<!-- busy-watchdog -->';
/** `issue-busy-watchdog.yml` posts with `PAWPET_CLAUDE_TOKEN`. */
const BUSY_WATCHDOG_LOGINS = new Set(['pawpet-claude']);

function parseAttrs(text) {
  const out = {};
  for (const match of String(text || '').matchAll(/([A-Za-z0-9_]+)=([^\s]+)/g)) {
    out[match[1]] = match[2];
  }
  return out;
}

/**
 * Synthetic `v2:launch`-shaped rows from engine `v2:aat-relaunch` markers on one issue.
 * Successful relaunches (`run=`, not `failed=1`) count as delivery worker launches.
 * @returns {object[]}
 */
function aatRelaunchAsLaunchRecords({ comments, engineLogins }) {
  const engine = new Set(engineLogins || []);
  const out = [];
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const match = AAT_RELAUNCH.exec(comment.body || '');
    if (!match) {
      continue;
    }
    const attrs = parseAttrs(match[1]);
    if (attrs.failed === '1') {
      continue;
    }
    const runId = attrs.run || null;
    if (!runId) {
      continue;
    }
    const at = Date.parse(comment.updated_at || comment.created_at);
    if (!Number.isFinite(at)) {
      continue;
    }
    const agent = attrs.agent || null;
    const commit = attrs.commit ? String(attrs.commit).toLowerCase() : null;
    out.push({
      kind: 'launch',
      purpose: 'delivery',
      runId,
      agent,
      commit,
      cursorAgentId: attrs.cursor_agent || null,
      at,
      comment,
      source: 'aat-relaunch',
    });
  }
  return out;
}

/**
 * All delivery-scoped worker launch records: engine `v2:launch*` purpose=delivery plus
 * successful `v2:aat-relaunch` markers (one row per source; launch comment wins over aat).
 */
function listDeliveryWorkerLaunchRecords({ comments, engineLogins }) {
  const deliveryPurposes = new Set(['delivery']);
  const fromLaunch = listLaunchRecords({ comments, engineLogins }).filter((record) =>
    deliveryPurposes.has(record.purpose || 'delivery'),
  );
  const fromAat = aatRelaunchAsLaunchRecords({ comments, engineLogins });
  const launchRunIds = new Set(fromLaunch.filter((r) => r.runId).map((r) => r.runId));
  const merged = [
    ...fromLaunch,
    ...fromAat.filter((r) => !launchRunIds.has(r.runId)),
  ];
  return merged.sort((a, b) => a.at - b.at || (a.comment?.id || 0) - (b.comment?.id || 0));
}

/**
 * Delivery worker launches strictly before `mergedAtMs` and after `newestDeliveredAt`.
 * @param {{ comments?: object[], engineLogins?: string[], mergedAtMs: number, newestDeliveredAt?: number }} input
 */
function deliveryLaunchesBeforeMerge(input) {
  const mergedAtMs = input.mergedAtMs;
  const newestDeliveredAt = Number.isFinite(input.newestDeliveredAt) ? input.newestDeliveredAt : 0;
  if (!Number.isFinite(mergedAtMs)) {
    return [];
  }
  return listDeliveryWorkerLaunchRecords({
    comments: input.comments,
    engineLogins: input.engineLogins,
  }).filter(
    (record) =>
      record.kind === 'launch' &&
      Number.isFinite(record.at) &&
      record.at < mergedAtMs &&
      record.at > newestDeliveredAt,
  );
}

/**
 * @param {{ author?: string }} pull
 * @param {object[]} deliveryLaunches
 * @param {object} config pipeline-agents config
 */
function pullAuthorMatchesLaunchedWorker(pull, deliveryLaunches, config) {
  const author = String(pull?.author || pull?.user?.login || '')
    .trim()
    .toLowerCase();
  if (!author) {
    return false;
  }
  const launch = deliveryLaunches.at(-1);
  if (!launch?.agent) {
    return false;
  }
  const actsAs = resolveAgent(config, launch.agent)?.actsAs;
  if (!actsAs) {
    return false;
  }
  return actsAs.toLowerCase() === author;
}

/**
 * Whether a comment should advance `lastActivityAt` in delivery facts.
 */
function commentCountsAsDeliveryActivity(comment, engineLogins) {
  const engine = new Set(engineLogins || []);
  const login = comment.user?.login;
  if (engine.has(login)) {
    return false;
  }
  const body = comment.body || '';
  if (body.includes(WATCHDOG_MARKER) && BUSY_WATCHDOG_LOGINS.has(login)) {
    return false;
  }
  return true;
}

/** True when an engine comment starts or confirms a delivery worker (launch or successful relaunch). */
function engineCommentStartsDeliveryRun(comment, engineLogins) {
  const engine = new Set(engineLogins || []);
  if (!engine.has(comment.user?.login)) {
    return false;
  }
  const record = parseLaunchComment(comment);
  if (
    record &&
    record.purpose === 'delivery' &&
    ['launch', 'launch-pending', 'launch-acked'].includes(record.kind)
  ) {
    return true;
  }
  const aat = AAT_RELAUNCH.exec(comment.body || '');
  if (!aat) {
    return false;
  }
  const attrs = parseAttrs(aat[1]);
  return attrs.failed !== '1' && Boolean(attrs.run);
}

module.exports = {
  AAT_RELAUNCH,
  WATCHDOG_MARKER,
  BUSY_WATCHDOG_LOGINS,
  aatRelaunchAsLaunchRecords,
  listDeliveryWorkerLaunchRecords,
  deliveryLaunchesBeforeMerge,
  pullAuthorMatchesLaunchedWorker,
  commentCountsAsDeliveryActivity,
  engineCommentStartsDeliveryRun,
};