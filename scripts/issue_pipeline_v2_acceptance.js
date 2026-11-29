'use strict';

/**
 * Pipeline v2 acceptance gate (#2448). Marker facts, `aatSatisfied`, and the In Main / In progress
 * rows that run when `aat.enabled` is on and both org fields exist. `decide()` stays pure: search
 * I/O and the field-missing log live in the runner.
 *
 * A verdict is actionable when a listed agent posted it for that sha, newer than the latest
 * `v2:aat-launch` for that sha, and a fail names reason=scope|implementation|quality.
 */

const { agentActsAs, launchableAgents, nextInLine, startableIds } = require('./issue_pipeline_v2_config');
const { autoSkipEligible } = require('./lib/aat_autoskip_eligibility');
const { launchBackoffMs } = require('./issue_pipeline_v2_holds');

const FAIL_REASONS = new Set(['scope', 'implementation', 'quality']);
const MIN = 60 * 1000;
const MARKER = /<!--\s*(v2:aat(?:-relaunch|-launch|-reset|-waive)?)\b([^>]*)-->/;

function aatGateOn(facts, config) {
  return Boolean(config?.aat?.enabled && facts?.aatFieldsPresent && !facts?.isFollowUp);
}

function byTime(a, b) {
  return a.createdAt - b.createdAt || (a.id || 0) - (b.id || 0);
}

function parseAttrs(text) {
  const out = {};
  for (const match of String(text || '').matchAll(/([A-Za-z0-9_]+)=(\S+)/g)) {
    out[match[1]] = match[2];
  }
  return out;
}

function deriveAatState({ comments, engineLogins, agentLogins }) {
  const engine = new Set(engineLogins || []);
  const agents = new Set(agentLogins || []);
  const state = { launches: [], verdicts: [], waives: [], resets: [], relaunches: [] };
  for (const comment of comments || []) {
    const match = MARKER.exec(comment.body || '');
    if (!match) continue;
    const attr = parseAttrs(match[2]);
    const sha = String(attr.merge || '').toLowerCase();
    if (!sha) continue;
    const item = {
      sha,
      createdAt: Date.parse(comment.created_at),
      id: comment.id || 0,
      login: comment.user?.login,
    };
    if (!Number.isFinite(item.createdAt)) continue;
    const kind = match[1];
    if (kind === 'v2:aat') {
      if (!agents.has(item.login)) continue;
      const verdict = attr.verdict;
      if (verdict !== 'pass' && verdict !== 'fail' && verdict !== 'inconclusive') continue;
      state.verdicts.push({ ...item, verdict, reason: String(attr.reason || '').toLowerCase() });
      continue;
    }
    if (!engine.has(item.login)) continue;
    if (kind === 'v2:aat-launch') {
      const agentId = attr.agent || null;
      state.launches.push({ ...item, failed: attr.failed === '1', runId: attr.run || null, agentId });
    } else if (kind === 'v2:aat-reset') {
      state.resets.push(item);
    } else if (kind === 'v2:aat-waive') {
      const acceptance = String(attr.acceptance || '').toLowerCase();
      const source = attr.source === 'paths' ? 'paths' : null;
      if (acceptance === 'manual' || acceptance === 'skipped') state.waives.push({ ...item, acceptance, source });
    } else if (kind === 'v2:aat-relaunch') {
      state.relaunches.push({
        ...item,
        failed: attr.failed === '1',
        reason: String(attr.reason || '').toLowerCase(),
        agentId: attr.agent || null,
      });
    }
  }
  return state;
}

function stateOf(facts) {
  return facts.aat || { launches: [], verdicts: [], waives: [], resets: [], relaunches: [] };
}

function latestOf(list, sha) {
  return (list || []).filter((item) => item.sha === sha).sort(byTime).at(-1) || null;
}

function knownFail(verdict) {
  return verdict.verdict !== 'fail' || FAIL_REASONS.has(verdict.reason);
}

/** Actionable verdicts for one sha, newest last. Compared to that sha's latest launch that started. */
function actionableVerdicts(state, sha) {
  const launch = latestOf(state.launches.filter((item) => !item.failed), sha);
  if (!launch) return [];
  return state.verdicts
    .filter((verdict) => verdict.sha === sha && verdict.createdAt > launch.createdAt && knownFail(verdict))
    .sort(byTime);
}

function newestActionable(state, sha) {
  return actionableVerdicts(state, sha).at(-1) || null;
}

function verdictsInWindow(state, sha, launch, next) {
  return state.verdicts.filter(
    (verdict) =>
      verdict.sha === sha &&
      verdict.createdAt > launch.createdAt &&
      (!next || verdict.createdAt < next.createdAt) &&
      knownFail(verdict),
  );
}

function launchConcluded(state, sha, launch, next, now, timeoutMs) {
  const window = verdictsInWindow(state, sha, launch, next);
  if (window.some((verdict) => verdict.verdict === 'inconclusive')) return true;
  return window.length === 0 && now - launch.createdAt > timeoutMs;
}

/**
 * The `aat.maxInconclusive` budget for one sha. Only launches that started count; a launch that
 * failed to start is an infrastructure fault, counted in `failedStreak` and retried on the backoff.
 */
function attemptBudget(state, sha, now, timeoutMin) {
  const launches = state.launches.filter((launch) => launch.sha === sha).sort(byTime);
  const timeoutMs = timeoutMin * MIN;
  let count = 0;
  for (let i = 0; i < launches.length; i += 1) {
    if (!launches[i].failed && launchConcluded(state, sha, launches[i], launches[i + 1], now, timeoutMs)) count += 1;
  }
  const latest = launches.at(-1) || null;
  let failedStreak = 0;
  for (let i = launches.length - 1; i >= 0 && launches[i].failed; i -= 1) failedStreak += 1;
  return {
    count,
    latest,
    failedStreak,
    latestConcluded: Boolean(latest) && !latest.failed && launchConcluded(state, sha, latest, undefined, now, timeoutMs),
  };
}

/** No agent can take the work: a board-level error in the run summary, never a flag on the issue. */
function noAgent(row) {
  return { type: 'none', reason: row, boardError: true };
}

function acceptanceValue(facts) {
  return String(facts.acceptance || '').trim().toLowerCase();
}

function waiveBinds(state, sha, acceptance, { source } = {}) {
  return state.waives.some((waive) => {
    if (waive.sha !== sha || waive.acceptance !== acceptance) return false;
    if (source === 'paths') return waive.source === 'paths';
    if (source === 'human') return waive.source !== 'paths';
    return true;
  });
}

function pathsWaiveBinds(state, sha) {
  return waiveBinds(state, sha, 'skipped', { source: 'paths' });
}

function newestPathsWaive(state) {
  return (state.waives || []).filter((waive) => waive.source === 'paths').sort(byTime).at(-1) || null;
}

function autoSkipActive(config) {
  return Boolean(config?.aat?.autoSkip?.enabled);
}

function pickAgent(candidates, facts) {
  return nextInLine(candidates, facts.roundRobinAfter, facts.roundRobinOrder || candidates);
}

function acceptancePool(facts, config) {
  const authors = new Set(facts.prAuthors || []);
  const startable = startableIds(config);
  const independent = startable.filter((id) => !authors.has(agentActsAs(config, id)));
  return independent.length > 0 ? independent : startable;
}

/** Newest actionable pass or fail, across shas, that supports the current field value. */
function supportingVerdict(state, value) {
  const want = value === 'passed' ? 'pass' : value === 'failed' ? 'fail' : null;
  if (!want) return null;
  const shas = new Set([...state.launches.map((launch) => launch.sha), ...state.verdicts.map((verdict) => verdict.sha)]);
  const found = [];
  for (const sha of shas) {
    const verdict = newestActionable(state, sha);
    if (verdict && verdict.verdict === want) found.push(verdict);
  }
  return found.sort(byTime).at(-1) || null;
}

function boundToSha(state, sha) {
  return Boolean(newestActionable(state, sha) || waiveBinds(state, sha, 'manual') || waiveBinds(state, sha, 'skipped'));
}

/**
 * True when acceptance has passed for this sha: an actionable pass, or a Manual/Skipped value
 * bound by a waive for this sha. A waiver outranks a newer fail. A bare Passed does not count.
 */
function aatSatisfied(facts, sha) {
  const state = stateOf(facts);
  const value = acceptanceValue(facts);
  if (value === 'manual' && waiveBinds(state, sha, 'manual')) return true;
  if (value === 'skipped' && waiveBinds(state, sha, 'skipped')) return true;
  const newest = newestActionable(state, sha);
  return Boolean(newest && newest.verdict === 'pass');
}

function passWrites(kind, value) {
  if (kind !== 'pass' || value === 'manual' || value === 'skipped') return {};
  return { acceptance: 'Passed', acceptanceFailReason: null };
}

function launchWrites(state, sha, value) {
  if (value === 'manual' || value === 'skipped') return {};
  const newest = newestActionable(state, sha);
  const passOrFail = newest && (newest.verdict === 'pass' || newest.verdict === 'fail');
  if (value === '' || value === 'pending' || ((value === 'passed' || value === 'failed') && !passOrFail)) {
    return { acceptance: 'Pending', acceptanceFailReason: null };
  }
  return {};
}

function none(reason, extra = {}) {
  return { type: 'none', reason, ...extra };
}

/** Quiet for `stalledInactivityHours` since `at`. A release (`v2:release`) restarts the clock, so a retry is not re-stalled at once. */
function quietSince(facts, config, at) {
  if (at == null || !Number.isFinite(at)) return false;
  const released = facts.holds?.releasedAt;
  const since = Number.isFinite(released) ? Math.max(at, released) : at;
  return facts.now - since >= config.limits.stalledInactivityHours * 60 * MIN;
}

function acceptanceInMain(facts, config) {
  const sha = facts.delivery?.lastMergeSha;
  if (!sha) return none('main.no-merge');
  const state = stateOf(facts);
  const value = acceptanceValue(facts);

  if (autoSkipActive(config)) {
    const pathsWaive = newestPathsWaive(state);
    if (pathsWaive && pathsWaive.sha !== sha && !autoSkipEligible(facts, config).eligible) {
      return {
        type: 'aat-reset',
        mergeSha: sha,
        row: 'aat.autoskip-reset',
        acceptance: 'Pending',
        acceptanceFailReason: null,
      };
    }
    const skipCheck = autoSkipEligible(facts, config);
    if (skipCheck.eligible) {
      if (value === '') {
        return {
          type: 'aat-waive',
          mergeSha: sha,
          waiveAcceptance: 'skipped',
          acceptance: 'Skipped',
          source: 'paths',
          row: 'aat.autoskip',
        };
      }
      if (value === 'skipped' && !pathsWaiveBinds(state, sha)) {
        return {
          type: 'aat-waive',
          mergeSha: sha,
          waiveAcceptance: 'skipped',
          source: 'paths',
          row: 'aat.autoskip',
        };
      }
    }
  }

  if (value === 'skipped' && !waiveBinds(state, sha, 'skipped')) {
    return { type: 'aat-waive', mergeSha: sha, acceptance: 'skipped', row: 'aat.waive-skipped' };
  }
  if (value === 'manual' && !waiveBinds(state, sha, 'manual')) {
    const manuals = state.waives.filter((waive) => waive.acceptance === 'manual');
    const reset = latestOf(state.resets, sha);
    const fresh = manuals.length === 0 || (reset && manuals.every((waive) => reset.createdAt > waive.createdAt));
    if (fresh) return { type: 'aat-waive', mergeSha: sha, acceptance: 'manual', row: 'aat.waive-manual' };
  }
  if (!boundToSha(state, sha)) {
    if (value === 'passed' || value === 'failed') {
      const support = supportingVerdict(state, value);
      if (support && support.sha !== sha) {
        return {
          type: 'aat-reset',
          mergeSha: sha,
          row: 'aat.reset',
          acceptance: 'Pending',
          acceptanceFailReason: null,
        };
      }
    } else if (value === 'manual') {
      const newest = state.waives.filter((waive) => waive.acceptance === 'manual').sort(byTime).at(-1);
      const reset = latestOf(state.resets, sha);
      if (newest && newest.sha !== sha && !(reset && reset.createdAt > newest.createdAt)) {
        return {
          type: 'aat-reset',
          mergeSha: sha,
          row: 'aat.reset',
          acceptance: 'Pending',
          acceptanceFailReason: null,
        };
      }
    }
  }

  const satisfied = value === 'skipped' && waiveBinds(state, sha, 'skipped')
    ? 'skipped'
    : value === 'manual' && waiveBinds(state, sha, 'manual')
      ? 'manual'
      : newestActionable(state, sha)?.verdict === 'pass'
        ? 'pass'
        : null;
  if (satisfied) {
    const writes = passWrites(satisfied, value);
    if (facts.uatContainsLatestMerge) return { type: 'set-stage', to: 'In UAT', row: 'main.uat', ...writes };
    return none('aat.waiting-uat', writes);
  }

  const budget = attemptBudget(state, sha, facts.now, config.aat.timeoutMin);
  if (!budget.latest) {
    const pool = acceptancePool(facts, config);
    const agent = pickAgent(pool, facts);
    if (!agent) return noAgent('aat.no-launchable-agent');
    return { type: 'launch-aat', agent, mergeSha: sha, row: 'aat.launch', ...launchWrites(state, sha, value) };
  }

  const newest = newestActionable(state, sha);
  if (newest && newest.verdict === 'fail' && newest.reason === 'quality') {
    return qualityFix(facts, config, sha, state);
  }
  if (newest && newest.verdict === 'fail' && (newest.reason === 'scope' || newest.reason === 'implementation')) {
    return {
      type: 'set-stage',
      to: 'In progress',
      row: `aat.fail-${newest.reason}`,
      acceptance: 'Failed',
      acceptanceFailReason: newest.reason,
    };
  }
  const retry = budget.latest.failed || budget.latestConcluded;
  if (retry && budget.count >= config.aat.maxInconclusive) {
    return { type: 'set-blocked', reason: 'stalled', row: 'aat.inconclusive-cap' };
  }
  if (budget.latest.failed) {
    if (budget.failedStreak > config.limits.launchBackoffMin.length) {
      return { type: 'set-blocked', reason: 'launch-failed', row: 'aat.launch-failed' };
    }
    if (facts.now - budget.latest.createdAt < launchBackoffMs(budget.failedStreak, config)) {
      return none('aat.backoff');
    }
  }
  if (retry) {
    const pool = acceptancePool(facts, config);
    const agent = pickAgent(pool, facts);
    if (!agent) return noAgent('aat.no-launchable-agent');
    return { type: 'launch-aat', agent, mergeSha: sha, row: 'aat.relaunch', ...launchWrites(state, sha, value) };
  }
  return none('aat.waiting-verdict');
}

/**
 * Relaunch markers for one sha, oldest first. The start marker is written before the handoff, and a
 * handoff that fails adds a failure marker after it. A relaunch started only when the newest marker is
 * not a failure, so a failed handoff is retried on the backoff, and a started one is never repeated.
 */
function relaunchState(relaunches) {
  const last = relaunches.at(-1) || null;
  let failedStreak = 0;
  for (let i = relaunches.length - 1; i >= 0 && relaunches[i].failed; i -= 1) failedStreak += 1;
  return { started: Boolean(last && !last.failed), failedStreak, last };
}

/**
 * A `quality` fail: the behaviour matches and only small fixes remain. The acceptance agent files
 * follow-up task issues (same marker as implementation); the engine waits while one exists for this
 * merge and stalls when none is filed after the quiet window. Legacy `v2:aat-relaunch reason=quality`
 * markers are ignored for launch (supersedes PIPE-AAT-D-020 relaunch). The issue stays In Main until
 * a newer merge into `main`.
 */
function qualityFix(facts, config, sha, state) {
  const writes = { acceptance: 'Failed', acceptanceFailReason: 'quality' };
  const delivery = facts.delivery || {};
  if ((delivery.openLinkedPrs || 0) > 0) return none('aat.quality-waiting', writes);
  if (facts.implementationSearchError) return none('aat.quality-search-error', writes);
  if ((facts.openFollowUps || 0) > 0) return none('aat.quality-followup-open', writes);
  const fail = newestActionable(state, sha);
  const lastActivity = Number.isFinite(delivery.lastActivityAt) ? delivery.lastActivityAt : 0;
  const quietAnchor = Math.max(fail?.createdAt ?? 0, lastActivity);
  if (quietSince(facts, config, quietAnchor)) {
    return { type: 'set-blocked', reason: 'stalled', row: 'aat.quality-no-followup', ...writes };
  }
  return none('aat.quality-waiting', writes);
}

function scopeHold(facts, config, sha) {
  const state = stateOf(facts);
  const delivery = facts.delivery || {};
  if ((delivery.openLinkedPrs || 0) > 0) return none('aat.scope-waiting');
  const relaunches = state.relaunches.filter((item) => item.sha === sha && item.reason !== 'quality').sort(byTime);
  const { started, failedStreak, last } = relaunchState(relaunches);
  const quiet = quietSince(facts, config, delivery.lastActivityAt);
  if (delivery.busy && quiet) return { type: 'set-blocked', reason: 'stalled', row: 'aat.scope-quiet' };
  if (delivery.busy) return none('aat.scope-busy');
  if (!started) {
    // A relaunch that could not start is an infrastructure fault: retried on the launch backoff.
    if (failedStreak > config.limits.launchBackoffMin.length) {
      return { type: 'set-blocked', reason: 'launch-failed', row: 'aat.scope-relaunch-failed' };
    }
    if (failedStreak > 0 && facts.now - last.createdAt < launchBackoffMs(failedStreak, config)) {
      return none('aat.scope-backoff');
    }
    const method = facts.deliveryMethod || 'PR';
    const agent = pickAgent(launchableAgents(config, method), facts);
    if (!agent) return noAgent('aat.scope-no-agent');
    return { type: 'aat-relaunch', agent, method, mergeSha: sha, row: 'aat.scope-relaunch' };
  }
  if (quiet) return { type: 'set-blocked', reason: 'stalled', row: 'aat.scope-quiet' };
  return none('aat.scope-waiting');
}

function implementationHold(facts, config, sha) {
  if (facts.implementationSearchError) return none('aat.implementation-search-error');
  const delivery = facts.delivery || {};
  if ((facts.openFollowUps || 0) > 0 || (delivery.openLinkedPrs || 0) > 0) {
    return none('aat.implementation-waiting');
  }
  const fail = newestActionable(stateOf(facts), sha);
  if (quietSince(facts, config, fail?.createdAt)) {
    return { type: 'set-blocked', reason: 'stalled', row: 'aat.implementation-quiet' };
  }
  return none('aat.implementation-waiting');
}

/** In progress rows that suppress finished/resume. Null when this sha is not a scope or implementation fail. */
function acceptanceInProgress(facts, config) {
  if (!aatGateOn(facts, config)) return null;
  const sha = facts.delivery?.lastMergeSha;
  if (!sha) return null;
  const newest = newestActionable(stateOf(facts), sha);
  if (!newest || newest.verdict !== 'fail') return null;
  if (newest.reason === 'scope') return scopeHold(facts, config, sha);
  if (newest.reason === 'implementation') return implementationHold(facts, config, sha);
  return null;
}

function implementationFailActive(facts) {
  const sha = facts.delivery?.lastMergeSha;
  if (!sha) return false;
  const newest = newestActionable(stateOf(facts), sha);
  return Boolean(newest && newest.verdict === 'fail' && newest.reason === 'implementation');
}

function qualityFailActive(facts) {
  const sha = facts.delivery?.lastMergeSha;
  if (!sha) return false;
  const newest = newestActionable(stateOf(facts), sha);
  return Boolean(newest && newest.verdict === 'fail' && newest.reason === 'quality');
}

function buildAatLaunch({ mergeSha, runId, failed, reason, agent }) {
  const who = agent ? ` agent=${agent}` : '';
  const marker = failed
    ? `<!-- v2:aat-launch merge=${mergeSha} failed=1${who} -->`
    : `<!-- v2:aat-launch merge=${mergeSha} run=${runId}${who} -->`;
  const detail = failed && reason ? `: ${String(reason).slice(0, 300)}` : '';
  const text = failed
    ? `Starting acceptance failed${detail}. It is retried on the launch backoff and does not use the acceptance attempt budget.`
    : `Acceptance started for merge ${mergeSha}.`;
  return `${marker}\n${text}`;
}

function buildAatReset({ mergeSha }) {
  return `<!-- v2:aat-reset merge=${mergeSha} -->\nThe latest merge into \`main\` changed. Acceptance for the previous merge no longer applies.`;
}

function buildAatWaive({ mergeSha, acceptance, source }) {
  const src = source === 'paths' ? ' source=paths' : '';
  return `<!-- v2:aat-waive merge=${mergeSha} acceptance=${acceptance}${src} -->\nAcceptance \`${acceptance}\` is recorded for this merge.`;
}

function buildAatStateMarker({ acceptance, acceptanceFailReason }) {
  const reason = acceptanceFailReason ? ` reason=${acceptanceFailReason}` : '';
  return `<!-- v2:aat-state acceptance=${String(acceptance).toLowerCase()}${reason} -->\nAcceptance field set to **${acceptance}**.`;
}

function buildAatRelaunch({ mergeSha, failed, reason = 'scope', agent = null }) {
  const why = reason === 'quality' ? 'quality' : 'scope';
  // The agent is recorded so the derived holder (#2727) can name the run in flight.
  const who = agent ? ` agent=${agent}` : '';
  const marker = failed
    ? `<!-- v2:aat-relaunch merge=${mergeSha} reason=${why}${who} failed=1 -->`
    : `<!-- v2:aat-relaunch merge=${mergeSha} reason=${why}${who} -->`;
  const text = failed
    ? `Relaunching delivery after the acceptance ${why} fail failed. It is retried on the launch backoff.`
    : why === 'quality'
      ? 'Legacy marker: quality relaunch was superseded by follow-up issues (PIPE-AAT-D-020, #2717 D3).'
      : 'Delivery was relaunched once after an acceptance scope fail. It continues the existing programme.';
  return `${marker}\n${text}`;
}

/**
 * Open issues whose trimmed body starts with this issue's follow-up marker.
 * Search text is the marker words, not the comment wrapper. Pages are followed.
 */
async function loadImplementationFollowUps({
  owner, repo, issueNumber, token, restFn, sinceMs = null, includeClosed = false, log = console.log,
}) {
  try {
    return {
      openFollowUps: await countOpenFollowUps({
        owner, repo, issueNumber, token, restFn, sinceMs, includeClosed,
      }),
    };
  } catch (error) {
    log(JSON.stringify({
      event: 'aat.implementation-search-error',
      issue: issueNumber,
      message: error?.message ?? String(error),
    }));
    return { implementationSearchError: true };
  }
}

async function countOpenFollowUps({
  owner, repo, issueNumber, token, restFn, sinceMs = null, includeClosed = false,
}) {
  const marker = `<!-- v2:follow-up of=#${issueNumber} -->`;
  const openPart = includeClosed ? '' : ' is:open';
  const q = `repo:${owner}/${repo} is:issue${openPart} in:body "v2:follow-up of=#${issueNumber}"`;
  const seen = new Set();
  let count = 0;
  for (let page = 1; page <= 10; page += 1) {
    const data = await restFn('GET', `/search/issues?q=${encodeURIComponent(q)}&per_page=100&page=${page}`, token);
    const items = data?.items || [];
    for (const item of items) {
      if (seen.has(item.number)) continue;
      seen.add(item.number);
      const issue = await restFn(
        'GET',
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${item.number}`,
        token,
      );
      if (!String(issue?.body || '').trim().startsWith(marker)) continue;
      if (sinceMs != null) {
        const created = Date.parse(issue?.created_at);
        if (!Number.isFinite(created) || created < sinceMs) continue;
      }
      count += 1;
    }
    if (items.length < 100) break;
  }
  return count;
}

async function loadQualityFollowUps({ facts, owner, repo, issueNumber, token, restFn, log = console.log }) {
  const sha = facts.delivery?.lastMergeSha;
  const launch = latestOf(stateOf(facts).launches.filter((item) => !item.failed), sha);
  const sinceMs = launch?.createdAt ?? 0;
  return loadImplementationFollowUps({
    owner, repo, issueNumber, token, restFn, log, sinceMs, includeClosed: true,
  });
}

module.exports = {
  aatGateOn,
  aatSatisfied,
  deriveAatState,
  newestActionable,
  pathsWaiveBinds,
  waiveBinds,
  acceptanceInMain,
  acceptanceInProgress,
  implementationFailActive,
  qualityFailActive,
  countOpenFollowUps,
  loadImplementationFollowUps,
  loadQualityFollowUps,
  buildAatLaunch,
  buildAatReset,
  buildAatWaive,
  buildAatStateMarker,
  buildAatRelaunch,
};
