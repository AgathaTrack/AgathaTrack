'use strict';

const { resolveAgent } = require('./issue_pipeline_v2_config');
const { buildLaunchPending, buildLaunchRecord, listLaunchRecords } = require('./issue_pipeline_v2_launch');
const { parseVerdict } = require('./issue_pipeline_v2_verdict');
const { commitOf, randomNonceHex } = require('./issue_pipeline_v2_secrets');
const { deriveHoldFacts } = require('./issue_pipeline_v2_holds');
const { classifyMergeCloseoutEligibility } = require('./lib/pipeline_delivery_closeout_evidence');
const { buildDeliveredComment, DELIVERED_MARKER } = require('./lib/github_issue_workflow_markers');
const { SHA, deliveryChecklist, parseAttestation, evidenceBody } = require('./lib/delivery_dod');
const { createGitHubClient } = require('./lib/execute_plan_github');
const { findOpenLinkedPrsStrict } = require('./lib/strict_open_linked_prs');
const { parseIssueFields } = require('./issue_pipeline_v2_fields');
const { prLinksIssue } = require('./lib/list_linked_prs');
const { rest } = require('../.github/scripts/github-project-lib');

const MIN = 60000;
const EXIT_PURPOSES = new Set(['delivery', 'babysit', 'resume', 'closeout']);

function verifiedExits({ comments, config, launches }) {
  const committed = new Map(launches.filter((launch) => launch.kind === 'launch' && launch.commit && EXIT_PURPOSES.has(launch.purpose))
    .map((launch) => [launch.commit, launch]));
  const exits = new Map();
  for (const comment of [...comments].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)) {
    const verdict = parseVerdict(comment.body);
    if (!verdict) continue;
    const commit = commitOf(verdict.nonce);
    const launch = committed.get(commit);
    const at = Date.parse(comment.created_at);
    if (!launch || verdict.agentId !== launch.agent || !(at >= launch.at) || exits.has(commit)
      || comment.user?.login !== resolveAgent(config, launch.agent)?.actsAs) continue;
    // The first reveal consumes the nonce even if the operation is invalid. The report
    // and reveal must be in the same original comment, so an edited report cannot count.
    exits.set(commit, verdict.kind === 'done' && comment.created_at === comment.updated_at
      ? { at, value: verdict.value, report: parseAttestation(comment.body) }
      : null);
  }
  return exits;
}

async function verifyReference(reference, { request, api, url, merges, merge }) {
  const { kind, id, path } = reference;
  try {
    if (kind === 'pr') {
      return merges.some((pr) => pr.number === id) ? `[PR #${id}](${url}/pull/${id})` : null;
    }
    if (kind === 'file') {
      const file = path.split('/').map(encodeURIComponent).join('/');
      const content = await request(`${api}/contents/${file}?ref=${merge.mergeSha}`);
      return content?.type === 'file' ? `[${path}](${url}/blob/${merge.mergeSha}/${file})` : null;
    }
    const run = await request(`${api}/actions/runs/${id}`);
    const exactCommit = [merge.mergeSha, merge.headSha].filter(Boolean).includes(run?.head_sha);
    return exactCommit && run?.conclusion === 'success' ? `[CI #${id}](${url}/actions/runs/${id})` : null;
  } catch {
    return null; // An unreadable reference is inconclusive, including transient GitHub failures.
  }
}

async function loadCloseout({ facts, entry, owner, repo, token, comments, config, now, io }) {
  if (!facts.delivery.mergedIntoMain || facts.delivery.openLinkedPrs) return null;
  const merges = facts.linkedPrs.filter((pr) => pr.merged && pr.base === 'main')
    .sort((a, b) => Date.parse(a.mergedAt) - Date.parse(b.mergedAt) || a.number - b.number);
  const merge = merges.at(-1);
  if (!merge || !SHA.test(merge.mergeSha)) return null;
  const { rows, hash } = deliveryChecklist(entry.issue.body);
  const engineLogins = config.engine.logins;
  const authorized = classifyMergeCloseoutEligibility({
    comments, engineLogins, mergedAt: merge.mergedAt, issueNumber: entry.number, pullNumber: merge.number,
    mergeSha: merge.mergeSha, engineDeliveryPr: merge.autoBabysit, pull: merge, config,
    labels: (entry.issue.labels || []).map((label) => label.name || label),
    ownerAssignee: config.limits.ownerAssignee,
  }) === 'confirmed-eligible';
  if (!authorized) {
    return facts.delivery.engineLaunched
      ? { authorized, pr: merge.number, mergeSha: merge.mergeSha }
      : null;
  }
  const launches = listLaunchRecords({ comments, engineLogins });
  const exits = verifiedExits({ comments, config, launches });
  const retrySince = deriveHoldFacts(comments, engineLogins).releasedAt ?? 0;
  const inCycle = (launch) => launch.dodHash && launch.at >= retrySince;
  const attempts = launches.filter((launch) => inCycle(launch) && launch.mergeSha === merge.mergeSha
    && (launch.repair || launch.dodHash === hash));
  const liveAttempt = launches.filter((launch) => inCycle(launch) && launch.mergeSha === merge.mergeSha).at(-1);
  const last = attempts.at(-1);
  const worker = launches.filter((launch) => launch.kind === 'launch' && EXIT_PURPOSES.has(launch.purpose)).at(-1);
  const exit = exits.get(worker?.commit);
  const workerExited = exit?.value === 'complete' && exit.at >= Date.parse(merge.mergedAt);
  // The latest worker's first verified exit was `handoff` and no newer worker launch is pending: that run has
  // ended, so a leftover `busy` is stale. No linked PR is open (checked above), so no babysit fallback is
  // pending either (PIPE-V2-D-HANDOFF-002, #3136).
  // `launch-acked` is a receipt (it parses as purpose=delivery), not a run: only a newer launch or pending one is.
  const newestWorker = launches.filter((launch) => ['launch', 'launch-pending'].includes(launch.kind)
    && EXIT_PURPOSES.has(launch.purpose)).at(-1);
  const workerHandedOff = exit?.value === 'handoff' && newestWorker === worker;
  const verifier = attempts.filter((launch) => !launch.repair).at(-1);
  const verification = exits.get(verifier?.commit);
  const direct = workerExited && worker.purpose !== 'closeout' && worker.at <= Date.parse(merge.mergedAt);
  const report = verification?.value === 'complete' ? verification.report : direct ? exit.report : null;
  const reportMatches = report?.merge === merge.mergeSha && report.rows.length === rows.length
    && rows.every(({ text }, index) => text === report.rows[index].text);
  const api = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const url = `https://github.com/${owner}/${repo}`;
  const links = new Map();
  const results = [];
  if (reportMatches) {
    for (const result of report.rows) {
      const key = JSON.stringify(result.reference);
      if (result.status === 'met' && !links.has(key)) {
        links.set(key, await verifyReference(result.reference, {
          request: (path) => (io.restFn || rest)('GET', path, token), api, url, merges, merge,
        }));
      }
      const link = links.get(key);
      results.push(result.status === 'met' && !link
        ? { ...result, status: 'inconclusive', evidence: 'Evidence reference could not be verified' }
        : { ...result, link });
    }
  }
  return {
    authorized, mergeSha: merge.mergeSha, pr: merge.number, hash, rows: rows.length, results, workerExited, workerHandedOff,
    body: evidenceBody(entry.issue.body, results), rowText: rows.map(({ text }) => text),
    delivered: comments.some((comment) => engineLogins.includes(comment.user?.login)
      && Number(DELIVERED_MARKER.exec(comment.body || '')?.[1]) === merge.number),
    verificationAttempts: attempts.filter((launch) => !launch.repair).length,
    repairAttempts: attempts.filter((launch) => launch.repair).length,
    repairsStarted: launches.filter((launch) => inCycle(launch) && launch.repair && launch.kind !== 'launch-failed').length,
    repairForMerge: attempts.some((launch) => launch.repair && launch.kind !== 'launch-failed'),
    last,
    running: liveAttempt && liveAttempt.kind !== 'launch-failed' && !exits.has(liveAttempt.commit)
      && now - liveAttempt.at < (liveAttempt.repair ? config.limits.stalledInactivityHours * 60 : (config.aat?.timeoutMin ?? 120)) * MIN,
  };
}

async function closeoutStillCurrent({ ctx, request, base, pr, mergeSha }) {
  if (ctx.dryRun) return true;
  const [current, pull] = await Promise.all([
    request('GET', base),
    request('GET', base.replace(/\/issues\/\d+$/, `/pulls/${pr}`)),
  ]);
  if (current?.state !== 'open' || current.body !== ctx.facts.body
    || !pull?.merged || pull.base?.ref !== 'main' || pull.merge_commit_sha !== mergeSha
    || !prLinksIssue(pull, ctx.issueNumber)) return false;
  const parsed = parseIssueFields(current, ctx.fields);
  if (parsed.stage !== 'In progress' || parsed.blocked) return false;
  const client = ctx.closeoutClient || createGitHubClient({ repo: `${ctx.owner}/${ctx.repo}`, token: ctx.token, ccr: false });
  return (await findOpenLinkedPrsStrict(client, ctx.issueNumber)).length === 0;
}

async function applyCloseoutLaunch({ action, ctx, applied, comment, editComment, request, base, deleteBusyLabel }) {
  const closeout = action.closeoutScope;
  if (!await closeoutStillCurrent({ ctx, request, base, pr: closeout.pr, mergeSha: closeout.mergeSha })) return;
  const purpose = closeout.repair ? 'delivery' : 'closeout';
  const nonce = randomNonceHex();
  const pendingText = buildLaunchPending({ agent: action.agent, purpose, closeout });
  const pending = await comment(pendingText, 'comment:closeout-attempt');
  let run;
  try {
    if (closeout.repair) {
      await deleteBusyLabel();
      applied.push('labels:busy-removed');
    }
    run = ctx.dryRun ? { runId: 'dry-run' } : await ctx.launchFn({
      agent: action.agent, method: action.method, purpose, nonce,
      ...(closeout.repair
        ? { scopeRelaunchSha: closeout.mergeSha, relaunchReason: 'delivery-dod', issueBody: action.closeout?.body }
        : { mergeSha: closeout.mergeSha, mergedPrNumbers: [closeout.pr] }),
    });
  } catch (error) {
    await editComment(pending.id, pendingText.replace('v2:launch-pending', 'v2:launch-failed')
      .split('\n')[0] + '\nClose-out worker launch failed. The engine will retry.', 'edit:closeout-launch-failed');
    applied.push(`launch-failed:${action.agent}`);
    console.log(JSON.stringify({ event: 'pipeline_v2_closeout_launch_failed', issue: ctx.issueNumber, reason: error.message }));
    return;
  }
  await editComment(pending.id, buildLaunchRecord({ ...run, agent: action.agent, purpose, nonce, closeout }), 'edit:closeout-confirmed');
  applied.push(`launch:${action.agent}`);
}

async function applyCloseoutBody({ action, ctx, request, base, applied, comment }) {
  const { body, pr, mergeSha, delivered } = action.closeout;
  if (!await closeoutStillCurrent({ ctx, request, base, pr, mergeSha })) return false;
  if (body !== ctx.facts.body) {
    const current = await request('GET', base);
    if (current?.body !== ctx.facts.body) return false;
    await request('PATCH', base, { body });
    applied.push('body:delivery-evidence');
  }
  if (action.type === 'set-stage' && !delivered) {
    await comment(buildDeliveredComment(pr), 'comment:delivered');
  }
  return true;
}

function closeoutLaunchIssue(issue, relaunchReason, issueBody) {
  if (relaunchReason !== 'delivery-dod') return issue;
  return { ...issue, body: issueBody ?? issue.body, labels: (issue.labels || []).filter((label) => (label.name || label) !== 'busy') };
}

module.exports = { closeoutLaunchIssue, loadCloseout, applyCloseoutBody, applyCloseoutLaunch, verifiedExits };
