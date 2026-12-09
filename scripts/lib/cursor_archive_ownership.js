'use strict';

/**
 * Active-ownership view for the manual idle-archive helper (#2905 P2).
 *
 * Reads every open issue (PR rows dropped) and every page of comments from the repository's REST API and
 * resolves which Cursor agent ids are owned by pipeline work. Any failed, malformed or truncated read makes the
 * view incomplete; an unresolved owner makes apply unsafe. Unmarked sessions are outside this view: an operator
 * must review the dry-run before a manual apply.
 *
 * Join key: the Cursor agent id (`GET /v1/agents/{id}`), recorded as `cursor_agent=<id>` on engine records and as
 * `agentId` on legacy `cursor-agent-run` markers. Run ids, pool logins and ship-lease ids are different things.
 */

const { parseLaunchComment } = require('../issue_pipeline_v2_launch');
const { TRUSTED_RUN_MARKER_AUTHORS, isActiveRunMarker, isStubRunMarker } = require('./pipeline_run_marker');
const { parseRunMarker } = require('../../.github/scripts/agent-payload-lib');
const { findLatestShipLease, isFreshShipLease } = require('../issue_pipeline_v2_ship_lease');

const PER_PAGE = 100;
const MAX_PAGES = 200;

const RESUME = /<!--\s*v2:resume\s+agent=([\w-]+)\s+ok=1((?:\s+[a-z_]+=[\w.:-]+)*)\s*-->/;
const AAT = /<!--\s*v2:(aat-launch|aat-relaunch)\s+([^>]*?)\s*-->/;

function attrsOf(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/([A-Za-z0-9_]+)=([^\s]+)/g)) out[m[1]] = m[2];
  return out;
}

/**
 * Owner-bearing engine records for one issue, oldest first. Each has `at`, `agent` (pool login), `runId`,
 * `cursorAgentId`, `pending` (no run recorded yet) and `kind`.
 */
function engineRecords(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  const out = [];
  for (const comment of comments) {
    if (!engine.has(comment.user?.login)) continue;
    const at = Date.parse(comment.created_at);
    const body = comment.body || '';
    const launch = parseLaunchComment(comment);
    if (launch && (launch.kind === 'launch' || launch.kind === 'launch-pending')) {
      out.push({
        kind: launch.kind,
        at,
        agent: launch.agent,
        runId: launch.runId,
        cursorAgentId: launch.cursorAgentId,
        pending: launch.kind === 'launch-pending',
      });
      continue;
    }
    const resume = RESUME.exec(body);
    if (resume) {
      const a = attrsOf(resume[2]);
      out.push({ kind: 'resume', at, agent: resume[1], runId: a.run || null, cursorAgentId: a.cursor_agent || null });
      continue;
    }
    const aat = AAT.exec(body);
    if (aat) {
      const a = attrsOf(aat[2]);
      if (a.failed === '1') continue;
      out.push({ kind: aat[1], at, agent: a.agent || null, runId: a.run || null, cursorAgentId: a.cursor_agent || null });
    }
  }
  return out.filter((r) => Number.isFinite(r.at)).sort((x, y) => x.at - y.at);
}

/** Newest trusted legacy `cursor-agent-run` marker: `{ marker, at }` or null. */
function legacyRun(comments) {
  let best = null;
  for (const comment of comments) {
    if (!TRUSTED_RUN_MARKER_AUTHORS.has(comment.user?.login)) continue;
    const marker = parseRunMarker(comment.body);
    if (!marker) continue;
    const at = Date.parse(comment.updated_at || comment.created_at) || 0;
    if (!best || at >= best.at) best = { marker, at };
  }
  return best;
}

/**
 * Ownership claims for one open issue.
 * @returns {{ protectedIds: Set<string>, unresolved: string[], nonCursor: string[] }}
 */
function resolveIssueOwnership({ issue, comments, now, idleMs, engineLogins = [], claudeAgentLogins = new Set() }) {
  const labels = (issue.labels || []).map((l) => String(typeof l === 'string' ? l : l.name).toLowerCase());
  const busy = labels.includes('busy');
  const protectedIds = new Set();
  const unresolved = [];
  const nonCursor = [];
  let claimed = false;

  const records = engineRecords(comments, engineLogins);
  const legacy = legacyRun(comments);
  const newest = records.at(-1);
  // A current record: the issue is busy, or the record is younger than the idle threshold.
  const currentEngine = newest && (busy || now - newest.at < idleMs) ? newest : null;
  const legacyActive = legacy && isActiveRunMarker(legacy.marker) && !isStubRunMarker(legacy.marker);

  if (currentEngine) {
    claimed = true;
    if (currentEngine.cursorAgentId) {
      protectedIds.add(currentEngine.cursorAgentId);
    } else if (String(currentEngine.runId || '').startsWith('claude:') || claudeAgentLogins.has(currentEngine.agent)) {
      nonCursor.push(currentEngine.runId || currentEngine.agent);
    } else if (currentEngine.runId === 'pipeline-stub' && legacy && isStubRunMarker(legacy.marker)) {
      nonCursor.push('pipeline-stub');
    } else if (legacy?.marker?.agentId && legacy.marker.runId && legacy.marker.runId === currentEngine.runId) {
      // Legacy marker for the same run links the Cursor agent id to the engine record.
      protectedIds.add(String(legacy.marker.agentId));
    } else {
      unresolved.push(currentEngine.pending ? 'pending-launch' : 'engine-record-without-cursor-agent');
    }
  } else if (legacyActive) {
    claimed = true;
    if (legacy.marker.agentId) protectedIds.add(String(legacy.marker.agentId));
    else unresolved.push('legacy-run-without-agent-id');
  }
  if (legacyActive && currentEngine && legacy.marker.agentId && legacy.marker.runId !== currentEngine.runId) {
    // A conflicting engine claim: protect both rather than guess which is current.
    protectedIds.add(String(legacy.marker.agentId));
  }

  const latestLease = findLatestShipLease(comments);
  if (latestLease && !latestLease.released && isFreshShipLease({ comments, now, stage: null, labels })) {
    claimed = true;
    const lease = comments.map((c) => (c.id === latestLease.commentId ? c : null)).find(Boolean);
    const attrs = attrsOf(String(lease?.body || '').match(/<!--\s*v2:ship\s+([^>]*?)\s*-->/)?.[1]);
    if (attrs.cursor_agent) protectedIds.add(attrs.cursor_agent);
    else if (attrs.runner === 'claude') nonCursor.push(`lease:${latestLease.lease}`);
    else unresolved.push('ship-lease-without-provider-id');
  }

  if (busy && !claimed) unresolved.push('busy-without-owner');
  return { protectedIds, unresolved, nonCursor };
}

async function pageAll(getJson, path) {
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const batch = await getJson(`${path}${sep}per_page=${PER_PAGE}&page=${page}`);
    if (!Array.isArray(batch)) throw new Error(`malformed response for ${path} page ${page}`);
    rows.push(...batch);
    if (batch.length < PER_PAGE) return rows;
  }
  throw new Error(`truncated: ${path} exceeded ${MAX_PAGES} pages`);
}

/**
 * Read the full ownership view. Never throws: a failed read returns `complete: false`.
 * @param {{ getJson: (path: string) => Promise<any>, owner: string, repo: string, now: number, idleMs: number,
 *           engineLogins?: string[], claudeAgentLogins?: Set<string> }} opts
 * @returns {Promise<{ complete: boolean, error?: string, protectedIds: Map<string, number[]>,
 *           unresolved: {issue:number, reason:string}[], nonCursor: number, issuesScanned: number }>}
 */
async function readOwnershipView(opts) {
  const { getJson, owner, repo, now, idleMs, engineLogins, claudeAgentLogins } = opts;
  const view = { complete: true, protectedIds: new Map(), unresolved: [], nonCursor: 0, issuesScanned: 0 };
  try {
    const issues = (await pageAll(getJson, `/repos/${owner}/${repo}/issues?state=open`)).filter(
      (row) => row && !row.pull_request,
    );
    for (const issue of issues) {
      if (!Number.isInteger(issue.number)) throw new Error('malformed issue row');
      const comments = await pageAll(getJson, `/repos/${owner}/${repo}/issues/${issue.number}/comments`);
      view.issuesScanned += 1;
      const r = resolveIssueOwnership({ issue, comments, now, idleMs, engineLogins, claudeAgentLogins });
      for (const id of r.protectedIds) view.protectedIds.set(id, [...(view.protectedIds.get(id) || []), issue.number]);
      for (const reason of r.unresolved) view.unresolved.push({ issue: issue.number, reason });
      view.nonCursor += r.nonCursor.length;
    }
  } catch (error) {
    return { ...view, complete: false, error: String(error?.message || error).slice(0, 300) };
  }
  return view;
}

module.exports = { readOwnershipView, resolveIssueOwnership, engineRecords, pageAll };
