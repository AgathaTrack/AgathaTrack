'use strict';

/**
 * Pipeline v2 run verdicts (PIPE-V2-D-REV3-010, -011). No key, no signature: a run proves who it is
 * by revealing a nonce whose hash the engine committed to when it launched the run.
 *
 *   launch record (engine, at start)   <!-- v2:launch run=<id> agent=<id> purpose=doorbell stage=<s> commit=<sha256(nonce)> -->
 *   claim (run, any time)              <!-- v2:claim agent=<id> kind=edit hash=<h> commit=<sha256(nonce)> -->
 *   verdict (run, last)                <!-- v2:verdict agent=<id> nonce=<nonce> kind=spec|review hash=<h> value=up|down -->
 *   done (intent run, last)            <!-- v2:verdict agent=<id> nonce=<nonce> kind=done value=complete|handoff [pr=<n>] -->
 *
 * `pr=<n>` names the delivery PR a completion closes. It is optional, so runs that predate it still verify;
 * a verified done verdict exposes it as `pr` (null when absent).
 *
 * A done verdict closes an intent-review run. It has no hash, is never a spec or review vote, and is
 * not bound by the launch window: an intent review can outlast it (PIPE-V2-D-2696-002).
 *
 * The nonce is published only in the run's verdict, so nothing can be copied before the run has
 * voted. Each nonce is revealed once: a second verdict with the same nonce never counts. A claim
 * counts only when the same run's verdict reveals the nonce that matches its commit.
 */

const { resolveAgent } = require('./issue_pipeline_v2_config');
const { listLaunchRecords } = require('./issue_pipeline_v2_launch');
const { buildLaunchIndex } = require('./issue_pipeline_v2_doorbell_launch');
const { commitOf } = require('./issue_pipeline_v2_secrets');

const VERDICT =
  /<!--\s*v2:verdict\s+agent=([\w-]+)\s+nonce=([a-f0-9]+)\s+kind=(spec|review)\s+hash=(\S+)\s+value=(up|down)(?:\s+sig=[a-f0-9]+)?\s*-->/i;
const DONE = /<!--\s*v2:verdict\s+agent=([\w-]+)\s+nonce=([a-f0-9]+)\s+kind=(done)\s+value=(complete|handoff)(?:\s+pr=([1-9]\d*))?\s*-->/i;
const CLAIM = /<!--\s*v2:claim\s+agent=([\w-]+)\s+kind=(edit)\s+hash=(\S+)\s+commit=([a-f0-9]{64})\s*-->/i;

/** The stage a run must have been launched for to post each kind. */
const KIND_STAGE = { spec: 'To do', review: 'In analysis', edit: 'In analysis', done: 'In Main' };

const DELIVERY_DONE_PURPOSES = new Set(['delivery', 'babysit', 'resume']);
const DELIVERY_STAGE = `${'In'} progress`; // pragma: allowlist secret

/** Whether a `kind=done` verdict may bind to this launch (doorbell / In Main or delivery handoff). */
function doneLaunchFits(launch) {
  const purpose = launch.purpose || 'delivery';
  if (purpose === 'doorbell') {
    return (launch.stage || 'In Main') === 'In Main';
  }
  if (DELIVERY_DONE_PURPOSES.has(purpose)) {
    const stage = launch.stage || DELIVERY_STAGE;
    return stage === DELIVERY_STAGE || stage === 'babysit';
  }
  return false;
}

function parseVerdict(body) {
  const text = String(body || '');
  const m = VERDICT.exec(text);
  if (m) return { agentId: m[1], nonce: m[2].toLowerCase(), kind: m[3], hash: m[4], value: m[5], pr: null };
  const d = DONE.exec(text);
  // `pr=` names the PR a completion closes; a handoff has none, so a stray attribute is never exposed.
  return d ? { agentId: d[1], nonce: d[2].toLowerCase(), kind: d[3], hash: null, value: d[4], pr: d[4] === 'complete' && d[5] ? Number(d[5]) : null } : null;
}

function parseClaim(body) {
  const m = CLAIM.exec(String(body || ''));
  return m ? { agentId: m[1], kind: m[2], hash: m[3], commit: m[4].toLowerCase() } : null;
}

const RESUME_OK =
  /<!--\s*v2:resume\s+agent=([\w-]+)\s+ok=1(?:\s+run=[\w.:-]+)?(?:\s+cursor_agent=[\w.:-]+)?\s+commit=([a-f0-9]{64})\s*-->/i;

/**
 * Successful engine resumes that recorded a nonce commitment, as delivery-stage launches (#3162). A resume
 * without `commit=` (written before this change) binds nothing, so its run's verdict stays unverified.
 */
function resumeLaunches(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  const out = [];
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) continue;
    const match = RESUME_OK.exec(comment.body || '');
    const at = Date.parse(comment.created_at);
    if (!match || !Number.isFinite(at)) continue;
    out.push({ agent: match[1], stage: null, purpose: 'resume', at, runId: null, commit: match[2].toLowerCase(), nonce: null });
  }
  return out;
}

/**
 * Doorbell launches by commit. A launch from before REV3-011 carries the plain nonce; its commit is
 * computed here so verdicts from runs already in flight still verify.
 */
function launchesByCommit(comments, engineLogins) {
  const legacyRecords = [];
  for (const record of listLaunchRecords({ comments, engineLogins })) {
    if (record.kind !== 'launch' || !record.agent) continue;
    const body = record.comment?.body || '';
    if (/\bv=2\b/.test(body)) continue;
    const commit = record.commit || (record.nonce ? commitOf(record.nonce) : null);
    if (commit) {
      legacyRecords.push({
        agent: record.agent,
        stage: record.stage,
        purpose: record.purpose,
        at: record.at,
        runId: record.runId,
        commit,
        nonce: record.nonce,
      });
    }
  }
  legacyRecords.push(...resumeLaunches(comments, engineLogins));
  return buildLaunchIndex({
    comments,
    engineLogins,
    parseLegacyLaunch: () => legacyRecords,
  });
}

/** The launch a post belongs to, when its author, stage and timing fit that launch; otherwise null. */
function launchFor({ launches, commit, agentId, kind, author, at, config, timeoutMs, requireClaimBound = false }) {
  const launch = launches.get(commit);
  const agent = resolveAgent(config, agentId);
  if (!launch || !agent || launch.agent !== agent.id) return null;
  if (String(author || '').toLowerCase() !== String(agent.actsAs || '').toLowerCase()) return null;
  if (kind === 'done') {
    if (!doneLaunchFits(launch)) return null;
  } else if ((launch.stage || 'To do') !== KIND_STAGE[kind]) {
    return null;
  }
  const windowStart = launch.v2 ? launch.startedAt : launch.at;
  if (!Number.isFinite(at) || at < windowStart || at - windowStart > timeoutMs) return null;
  if (launch.v2 && requireClaimBound) {
    if (!Number.isFinite(launch.confirmedAt) || at < launch.confirmedAt) return null;
  }
  return { launch, agent };
}

const byTime = (comments) =>
  [...(comments || [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

/** Every verified reveal, oldest first: the first verdict per nonce, whatever its hash. */
function verifiedReveals({ comments, config, engineLogins, limits }) {
  const timeoutMs = (limits?.reviewTimeoutMin || 30) * 60 * 1000;
  const launches = launchesByCommit(comments, engineLogins);
  const seen = new Set();
  const out = [];
  for (const comment of byTime(comments)) {
    const parsed = parseVerdict(comment.body);
    if (!parsed) continue;
    const at = Date.parse(comment.created_at);
    const commit = commitOf(parsed.nonce);
    // A done verdict is not bound by the launch window (see the header).
    const window = parsed.kind === 'done' ? Infinity : timeoutMs;
    const fit = launchFor({ launches, commit, agentId: parsed.agentId, kind: parsed.kind, author: comment.user?.login, at, config, timeoutMs: window });
    if (!fit || seen.has(commit)) continue;
    seen.add(commit);
    out.push({
      ...parsed,
      agentId: fit.agent.id,
      actsAs: fit.agent.actsAs,
      commit,
      at,
      launchAt: fit.launch.v2 ? fit.launch.confirmedAt : fit.launch.at,
      startedAt: fit.launch.startedAt ?? fit.launch.at,
      confirmedAt: fit.launch.confirmedAt ?? fit.launch.at,
      commentId: comment.id,
    });
  }
  return { reveals: out, launches, timeoutMs };
}

/**
 * Verified done verdicts of intent-review runs, oldest first. Never a vote: `findVerifiedVerdicts`
 * matches on a body hash, which a done verdict does not carry.
 */
function findVerifiedDoneVerdicts({ comments, config, engineLogins, limits }) {
  return verifiedReveals({ comments, config, engineLogins, limits }).reveals.filter((v) => v.kind === 'done');
}

/** Verified verdicts on `bodyHash`, oldest first. Optional `kinds` and `sinceMs` narrow the result. */
function findVerifiedVerdicts({ comments, config, engineLogins, bodyHash, limits, kinds, sinceMs }) {
  if (!bodyHash) return [];
  return verifiedReveals({ comments, config, engineLogins, limits }).reveals.filter(
    (v) => v.hash === bodyHash && (!kinds || kinds.includes(v.kind)) && (!sinceMs || v.at >= sinceMs),
  );
}

/**
 * Edit claims confirmed by their run's verdict, oldest first. A claim names a commit; it counts
 * once a verified verdict by the same identity reveals the nonce behind that commit.
 */
function findConfirmedClaims({ comments, config, engineLogins, limits }) {
  const { reveals, launches, timeoutMs } = verifiedReveals({ comments, config, engineLogins, limits });
  const revealedBy = new Map(reveals.map((v) => [v.commit, v.agentId]));
  const out = [];
  for (const comment of byTime(comments)) {
    const claim = parseClaim(comment.body);
    if (!claim) continue;
    const at = Date.parse(comment.created_at);
    const fit = launchFor({
      launches,
      commit: claim.commit,
      agentId: claim.agentId,
      kind: claim.kind,
      author: comment.user?.login,
      at,
      config,
      timeoutMs,
      requireClaimBound: true,
    });
    if (!fit || revealedBy.get(claim.commit) !== fit.agent.id) continue;
    out.push({ ...claim, agentId: fit.agent.id, actsAs: fit.agent.actsAs, at, commentId: comment.id });
  }
  return out;
}

/**
 * Edit claims whose commit matches a doorbell launch of the same identity, in the stage the claim
 * belongs to, and posted within the launch timeout. No nonce is needed: the claim names a commit
 * the engine published at launch, so the claim is the run's own edit even when the run never votes.
 * An edit is the reviewer's approval of the new version and never a verdict (PIPE-V2-D-REV4-002).
 * Oldest first.
 */
function findLaunchVerifiedClaims({ comments, config, engineLogins, limits }) {
  const { launches, timeoutMs } = verifiedReveals({ comments, config, engineLogins, limits });
  const out = [];
  for (const comment of byTime(comments)) {
    const claim = parseClaim(comment.body);
    if (!claim) continue;
    const at = Date.parse(comment.created_at);
    const fit = launchFor({
      launches,
      commit: claim.commit,
      agentId: claim.agentId,
      kind: claim.kind,
      author: comment.user?.login,
      at,
      config,
      timeoutMs,
      requireClaimBound: true,
    });
    if (!fit) continue;
    out.push({ ...claim, agentId: fit.agent.id, actsAs: fit.agent.actsAs, at, commentId: comment.id });
  }
  return out;
}

module.exports = {
  VERDICT,
  CLAIM,
  commitOf,
  parseVerdict,
  parseClaim,
  DONE,
  findVerifiedVerdicts,
  findVerifiedDoneVerdicts,
  findConfirmedClaims,
  findLaunchVerifiedClaims,
  verifiedReveals,
};
