'use strict';

/**
 * Pipeline v2 launch support (#2385 run B, P4b): the records the engine leaves on an issue when it
 * starts a Cursor run, the facts read back from them, and the launcher itself. Nothing here decides
 * anything; `decide()` reads `facts.launch` and returns a `launch` action, `applyAction` calls `launchIssue`.
 *
 * Records (engine-authored comments, the only record of a run the engine started):
 *   <!-- v2:launch run=<id> agent=<login> -->           a run was started
 *   <!-- v2:launch-failed agent=<login> -->             the API call failed (nothing started)
 *   <!-- v2:launch-acked run=<id> -->                   the run reported busy; the cycle is over
 * The newest of the three decides: an `acked` record means no launch is pending.
 */

const {
  METHODS,
  deliveryPlanSection,
  deliveryMethod,
  buildMethodOwnerOnlyComment,
  EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE,
} = require('./issue_pipeline_v2_delivery_plan');
const { resolveAgent } = require('./issue_pipeline_v2_config');
const { commitOf } = require('./issue_pipeline_v2_secrets');
const { DELIVERED_MARKER } = require('./lib/github_issue_workflow_markers');

const DEFAULT_RUNNERS = () => ({
  cursor: require('./pipeline_runners/cursor'),
  claude: require('./pipeline_runners/claude'),
});

function buildLaunchRecord({ runId, agent, agentUrl, purpose = 'delivery', stage, nonce, cursorAgentId, closeout }) {
  const attrs = [`run=${runId}`, `agent=${agent}`];
  if (purpose) {
    attrs.push(`purpose=${purpose}`);
  }
  if (stage) {
    attrs.push(`stage=${stage}`);
  }
  if (nonce) {
    // A promise, not the nonce: the run reveals the nonce only in its verdict (PIPE-V2-D-REV3-011).
    attrs.push(`commit=${commitOf(nonce)}`);
  }
  if (cursorAgentId) {
    // Provider agent id for archive ownership (#2905); `run=` and `agent=` keep their meaning.
    attrs.push(`cursor_agent=${cursorAgentId}`);
  }
  if (closeout) attrs.push(`merge=${closeout.mergeSha}`, `dod=${closeout.hash}`, `repair=${Number(closeout.repair)}`);
  const label =
    purpose === 'doorbell'
      ? 'Doorbell'
      : purpose === 'babysit'
        ? 'Babysit'
        : purpose === 'closeout'
          ? 'Close-out'
          : 'Delivery';
  return [
    `<!-- v2:launch ${attrs.join(' ')} -->`,
    `Started a ${label.toLowerCase()} run for \`${agent}\`${agentUrl ? `: ${agentUrl}` : ''}` +
      (purpose === 'delivery' ? '. The agent has the acknowledge window to mark the issue `busy`.' : '.'),
  ].join('\n');
}

const RISKY_SCOPE_PREFLIGHT = /preflight:\s*risky scope detected/i;

function isRiskyScopeLaunchFailure(comment) {
  const body = comment?.body || '';
  return RISKY_SCOPE_PREFLIGHT.test(body);
}

function buildLaunchFailed({ agent, reason }) {
  const tail = reason && RISKY_SCOPE_PREFLIGHT.test(String(reason))
    ? ' The engine sets `Blocked=sensitive` on the next tick. Clear `Blocked`, add label `owner-approved-delivery`, and retry (or run delivery manually).'
    : ' The engine retries with backoff.';
  return [
    `<!-- v2:launch-failed agent=${agent} -->`,
    `Launching ${agent} failed${reason ? `: ${String(reason).slice(0, 300)}` : ''}.${tail}`,
  ].join('\n');
}

/**
 * Written before the handoff. A launch that starts but never gets its `launch` record leaves this
 * as the newest delivery record, so `deriveLaunchFacts` counts it as one failed start.
 */
function buildLaunchPending({ agent, purpose = 'delivery', closeout }) {
  const scope = closeout ? ` merge=${closeout.mergeSha} dod=${closeout.hash} repair=${Number(closeout.repair)}` : '';
  return `<!-- v2:launch-pending agent=${agent} purpose=${purpose}${scope} -->\nLaunching ${agent} (run recorded when the agent starts).`;
}

function buildLaunchAcked({ runId, purpose }) {
  const purposeAttr =
    purpose && purpose !== 'delivery' ? ` purpose=${purpose}` : '';
  return `<!-- v2:launch-acked run=${runId}${purposeAttr} -->\nRun ${runId} is working on this issue.`;
}

const RECORD = new RegExp(
  '<!--\\s*v2:(launch|launch-pending|launch-failed|launch-acked)' +
    '(?:\\s+v=2)?' +
    '(?:\\s+run=([\\w.:-]+))?(?:\\s+agent=([\\w-]+))?(?:\\s+purpose=(delivery|doorbell|babysit|closeout|resume))?' +
    '(?:\\s+stage=(To do|In analysis|In Main|In progress|Ready|In UAT|Backlog|Done|babysit))?' +
    '(?:\\s+nonce=([a-f0-9]+))?(?:\\s+commit=([a-f0-9]{64}))?(?:\\s+cursor_agent=([\\w.:-]+))?' +
    '(?:\\s+merge=([a-f0-9]{40})\\s+dod=([a-f0-9]{64})\\s+repair=([01]))?\\s*-->',
  'i',
);

/**
 * Launch facts from the issue's comments. `failures` is the `Attempts` field: it counts runs that
 * never reported busy and calls that failed, and the engine writes it on every launch.
 */
function parseLaunchComment(comment) {
  const match = RECORD.exec(comment.body || '');
  if (!match) {
    return null;
  }
  const purpose = (match[4] || 'delivery').toLowerCase();
  return {
    kind: match[1],
    runId: match[2] || null,
    agent: match[3] || null,
    purpose,
    stage: match[5] ? match[5].trim() : null,
    nonce: match[6] || null, // legacy records only
    commit: match[7] ? match[7].toLowerCase() : null,
    cursorAgentId: match[8] || null,
    ...(match[9] && { mergeSha: match[9], dodHash: match[10], repair: match[11] === '1' }),
    at: Date.parse(comment.created_at),
    comment,
  };
}

function launchRecordPurpose(records, record) {
  if (!record) {
    return 'delivery';
  }
  if (record.purpose !== 'delivery') {
    return record.purpose;
  }
  if (record.kind !== 'launch-acked' || !record.runId) {
    return record.purpose;
  }
  const prior = records
    .filter(
      (r) =>
        (r.kind === 'launch' || r.kind === 'launch-pending') &&
        r.runId === record.runId,
    )
    .at(-1);
  return prior?.purpose || record.purpose;
}

function listLaunchRecords({ comments, engineLogins }) {
  const engine = new Set(engineLogins || []);
  return (comments || [])
    .filter((comment) => engine.has(comment.user?.login))
    .map((comment) => parseLaunchComment(comment))
    .filter(Boolean)
    .sort((a, b) => a.comment.created_at.localeCompare(b.comment.created_at));
}

function newestDeliveryLaunchAgentId({ comments, engineLogins }) {
  const delivery = listLaunchRecords({ comments, engineLogins }).filter(
    // A pending record counts too: the run may have started before its run record was written.
    (record) => ['launch', 'launch-pending'].includes(record.kind) && record.purpose === 'delivery',
  );
  return delivery.at(-1)?.agent || null;
}

const {
  hasDoorbellLaunchSince: doorbellLaunchSince,
  doorbellRingFailed: doorbellRingFailedInner,
} = require('./issue_pipeline_v2_doorbell_launch');

function hasDoorbellLaunchSince(ctx) {
  return doorbellLaunchSince({ ...ctx, listLaunchRecords });
}

async function doorbellRingFailed(ctx) {
  return doorbellRingFailedInner({ ...ctx, listLaunchRecords });
}

/** Newest `v2:delivered` comment time; delivery launches before this are from a prior programme. */
function newestDeliveredCommentAt(comments) {
  let newest = 0;
  for (const comment of comments || []) {
    if (!DELIVERED_MARKER.test(comment.body || '')) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (Number.isFinite(at) && at > newest) {
      newest = at;
    }
  }
  return newest;
}

function launchRecordCountsForCurrentAttempt(latest, deliveredAt) {
  if (!latest || !Number.isFinite(latest.at)) {
    return false;
  }
  return latest.at > deliveredAt;
}

function deriveLaunchFacts({ comments, engineLogins, labels, attempts }) {
  const deliveryRecords = listLaunchRecords({ comments, engineLogins }).filter(
    (record) =>
      ['launch', 'launch-pending', 'launch-failed', 'launch-acked'].includes(record.kind) &&
      (record.purpose === 'delivery' || record.purpose === 'babysit' || record.purpose === 'closeout'),
  );
  const latest = deliveryRecords.at(-1);
  const busy = (labels || []).includes('busy');
  const failures = Number.isFinite(attempts) ? attempts : 0;
  const deliveredAt = newestDeliveredCommentAt(comments);
  const currentAttempt = launchRecordCountsForCurrentAttempt(latest, deliveredAt);
  // #2727: the agent that holds a busy run, for the derived assignee (`expectedHolder`).
  const holder = currentHolderAgent({ comments, engineLogins, records: deliveryRecords });
  if (!latest) {
    return { failures, busy, confirmedDeliveryLaunch: false, ...(holder ? { deliveryAgentId: holder } : {}) };
  }
  if (latest.kind === 'launch-acked') {
    const matchedLaunch = deliveryRecords
      .filter(
        (record) =>
          (record.kind === 'launch' || record.kind === 'launch-pending') &&
          (!latest.runId || record.runId === latest.runId),
      )
      .at(-1);
    const startedAt = matchedLaunch?.at ?? latest.at;
    // Receipt is written before the stage PATCH; `busy` means the agent handoff completed.
    return {
      failures,
      busy,
      confirmedDeliveryLaunch: busy && currentAttempt,
      runId: latest.runId || undefined,
      startedAt,
      ...(holder ? { deliveryAgentId: holder } : {}),
    };
  }
  if (latest.kind === 'launch-pending') {
    // `busy` is set right after the pending record. Without it the handoff never happened, so the
    // attempt is one failed start; with it, the run is in flight and `busy` holds the issue.
    return busy && currentAttempt
      ? { failures, busy, confirmedDeliveryLaunch: true, ...(holder ? { deliveryAgentId: holder } : {}) }
      : {
          failures: busy ? failures : failures + 1,
          busy,
          confirmedDeliveryLaunch: false,
          ...(busy ? {} : { lastFailureAt: latest.at }),
        };
  }
  if (latest.kind === 'launch-failed') {
    return {
      failures,
      busy,
      confirmedDeliveryLaunch: false,
      lastFailureAt: latest.at,
      riskyScopePreflight: isRiskyScopeLaunchFailure(latest.comment),
    };
  }
  return {
    runId: latest.runId,
    startedAt: latest.at,
    failures,
    busy,
    confirmedDeliveryLaunch: busy && currentAttempt,
    deliveryAgentId: latest.agent,
  };
}

function currentHolderAgent({ comments, engineLogins, records }) {
  const started = records.filter((record) => record.kind === 'launch' || record.kind === 'launch-pending').at(-1);
  const engine = new Set(engineLogins || []);
  let resume = null;
  for (const comment of comments || []) {
    const match = /<!--\s*v2:resume\s+agent=([\w-]+)\s+ok=1(?:\s+[a-z_]+=[\w.:-]+)*\s*-->/.exec(comment.body || '');
    const at = Date.parse(comment.created_at);
    if (match && engine.has(comment.user?.login) && Number.isFinite(at) && (!resume || at > resume.at)) {
      resume = { agent: match[1], at };
    }
  }
  if (resume && (!started || resume.at > started.at)) return resume.agent;
  return started?.agent || null;
}

/** True when `Method:` is `PR` but the Delivery plan section looks like a multi-phase programme (PIPE-V2-D-DELIVER-006). */
function deliveryMethodProgrammeMismatch(body) {
  if (deliveryMethod(body) !== 'PR') {
    return false;
  }
  const section = deliveryPlanSection(body);
  if (!section) {
    return false;
  }
  const methodField =
    /^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)?\|?\s*[*_]*(?:method|mechanism)[*_]*\s*[:|]/i;
  let phases = 0;
  for (const line of section) {
    if (methodField.test(line)) {
      continue;
    }
    if (/^\s*[-*+]\s+\[[ xX]\]\s+P\d+\b/i.test(line)) {
      phases += 1;
    } else if (/^\s*[-*+]\s+P\d+\s+[—–-]/i.test(line)) {
      phases += 1;
    }
  }
  return phases >= 2;
}

/**
 * Start one Cursor run for the issue. Reuses the existing launcher and prompt builder, so the
 * run is the same as an old-engine launch. `deps` is for tests.
 */
const CLOSEOUT_PROMPT =
  'Verify the Definition of Done for issue #{{number}} at exact merge {{mergeSha}} (delivery PRs {{prNumbers}}). ' +
  'Check every delivery checkbox in order, even ticked rows. Skip rows explicitly marked dod:post-merge or soak-dod:defer. ' +
  'Do not open a new PR, edit the issue, or run finish-work. As your last action run ' +
  'node scripts/pipeline_verdict.js done complete --dod-evidence <file>. Submit JSON {"merge":"<full SHA>","rows":[{"text":"<exact checkbox text without any engine evidence suffix>","status":"met","evidence":"<what you verified>","reference":{"kind":"file","path":"<repository path>"}}]}. ' +
  'References for met rows are a file at the merge, a linked merged PR (kind pr, numeric id), or successful CI on the merge or its PR head (kind ci, numeric id). ' +
  'For missing implementation use missing, for insufficient evidence use inconclusive, and for a genuine human decision use decision. Explain each finding.';

const RESUME_DELIVERY_NOTE =
  'This is a resume of an existing delivery. Read the issue comments and linked PRs first. Continue the existing PR, light-plan integration branch or execute-plan programme; never open a second one. ' +
  'When this run pushes commits, keep the linked `Refs` PR open on that branch (`node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base main --title "<title>" --role delivery-worker` before opening one). ' +
  'Do not run `node scripts/pipeline_verdict.js done handoff` until that PR exists — the CLI refuses when the branch is ahead of `main` without an open linked PR on the same head. ' +
  'Before you end the turn, if you made no commit, PR or verdict, post one issue comment saying why ' +
  '(for example already merged — record the completion verdict). ' +
  'Then, as your last action, run `node scripts/pipeline_verdict.js done complete` if the issue is delivered, or `node scripts/pipeline_verdict.js done handoff` if it is not. Record one verdict only (the CLI refuses a second): after `done handoff` do no more merges, babysitting or verdicts. ' +
  'A comment alone does not record completion on this login.';

const METHOD_PROMPTS = {
  PR:
    'Delivery method: PR. After you push implementation commits, run `node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base main --title "<title>" --role delivery-worker`, then open a `Refs` PR. ' +
    'After you open the PR, do not finish yet. Pick the driver from autonomous-pr-policy §Driver routing (rows 10–11; both `/babysit-plus`). ' +
    'Read `.cursor/skills/babysit-plus/SKILL.md` (or `.claude/skills/babysit-plus/SKILL.md` in Claude Code) and follow it to completion. Do not invoke it through the Skill tool. ' +
    'Watch the PR until CI and reviews are terminal (Cursor: cursor-subscriptions; Claude Code: background watch or ScheduleWakeup per `.claude/skills/delivery-issue/SKILL.md`). ' +
    'Run `node scripts/babysit_pr_reviews.js wait --pr <url>` and complete babysit-plus through squash merge (`gate` then merge). ' +
    'If the run cannot continue, apply `auto-babysit+` to each ready PR into main you are handing to the engine (`gh pr edit <pr-url> --add-label auto-babysit+`). Then record the next babysit step on the issue, leave `busy` set, and do not set `Blocked` — engine `progress.babysit-fallback` resumes when idle. ' +
    'After squash merge the engine verifies and ticks the DoD. Pre-UAT runs async in Actions. ' +
    'As your last action, record the completion verdict: `node scripts/pipeline_verdict.js done complete` after the squash merge (add --pr <merged PR>), or `node scripts/pipeline_verdict.js done handoff` if you left `busy` set for a babysit fallback. A run records one verdict and the CLI refuses a second: `done handoff` ends the run, so after it do no more merges, babysitting or verdicts, even if you are woken by a later merge or review; if the merge may still land in this session, wait for it and record only `done complete --pr <n>`. ' +
    'If you can verify the exact merge tree, add --dod-evidence <file> to done complete. The Close-out task format follows. Otherwise the engine assigns verification. ' +
    'The CLI reveals your run nonce from `PIPELINE_RUN_NONCE`; never type or print it. A comment or a reaction does not record completion.',
  'light-plan':
    'Delivery method: light-plan. Deliver this issue with the procedure in `.cursor/skills/light-plan/SKILL.md` (integration branch, phase PRs, one release PR that `Refs` this issue). ' +
    'As your last action, record `node scripts/pipeline_verdict.js done complete`, or `done handoff` if the release is left for a later run. The CLI reveals your run nonce from `PIPELINE_RUN_NONCE`; never type or print it.',
  'execute-plan':
    'Delivery method: execute-plan. Deliver this issue with the procedure in `.cursor/skills/execute-plan/SKILL.md` (a frozen v2 plan driven by `tick`).',
};

/**
 * Doorbell prompts: a run started because the engine asked an agent to work on the issue's spec,
 * review, or intent review. They are not deliveries and no PR is expected; the launcher still marks
 * `busy` so humans can see the agent working (the engine clears it when the stage task completes).
 */
const STAGE_PROMPTS = {
  'To do':
    'Stage task: SPEC PASS (the engine assigned you this issue; do not implement it). Read the issue and its comments. ' +
    'If there is not enough information to write a proper spec, write a best-effort spec into the issue body, ask your ' +
    'question in a comment, and set `Blocked` to `question` (agent-owned write; the engine wakes you when a human replies). ' +
    'If there is enough, write the full spec into the issue body: intent, acceptance criteria, a `## Delivery plan` section ' +
    'with a `Method:` line (`PR`, `light-plan` or `execute-plan`), the planned work, an `agent-paths` block and the ' +
    'Definition of Done checkboxes. Run `node scripts/pipeline_verdict.js await-launch` before any write, then `read` on this issue, review the body it prints, ' +
    'and, as your last action, record `node scripts/pipeline_verdict.js spec up --hash <hash>` when the Definition of Ready passes. ' +
    'Post one verdict only: it reveals your run nonce, which the CLI reads from `PIPELINE_RUN_NONCE`; never type or print it. ' +
    'Reactions are not votes. The engine moves the issue to In analysis for the first adversarial review. ' +
    'Each Definition of Done row must be satisfiable before `finish-work` (mergeable work and automated checks only). ' +
    'Do not put post-merge gates (Pre-UAT, AAT, UAT, prod, or another issue delivered/merged/closed) in DoD — use ' +
    '`<!-- dod:post-merge -->` only for legacy rows, `blocked-by` links, or a dependency note. ' +
    'Follow `docs/agent-efficiency/github-issue-workflow.md` §Pipeline v2.',
  'In analysis':
    'Stage task: ADVERSARIAL REVIEW (the engine assigned you this issue; do not implement it). Review the issue body as a spec: ' +
    'challenge intent, scope, delivery method, acceptance criteria and risks. Run `node scripts/pipeline_verdict.js await-launch` before any write, then `read`. ' +
    'Post one review comment with **Blocking:** (must fix before up; you may edit once) and **Nits:** (implementer or a later PR); use `- (none)` when empty (PIPE-V2-D-REV5-001). ' +
    'Edit the body only for Blocking items you can fix in one pass: `node scripts/pipeline_verdict.js edit --from <hash> --file <path>`. Do not edit for Nits alone. ' +
    'An edit is your approval of the new version: it closes your round, another run reviews the new hash, and you post NO verdict after an edit. ' +
    'If an earlier round on this same hash ended in `review down`, read that review\'s **Blocking** items first: fix them with your one body edit, or explain in your review comment why each does not block; do not post `review up` while one is unanswered; a `review down` without an edit closes your round and another run reviews the same version. ' +
    'If you did not edit and Blocking is empty, record `node scripts/pipeline_verdict.js review up --hash <hash>` even when Nits remain. ' +
    'If Blocking is non-empty and you did not edit, record `node scripts/pipeline_verdict.js review down --hash <hash>`. ' +
    'Post at most one verdict, as your last action; it reveals your run nonce, which the CLI reads from `PIPELINE_RUN_NONCE`; never type or print it. ' +
    'Reactions are not votes. Follow `.cursor/skills/review-agent/SKILL.md`.',
  'In Main':
    'Stage task: INTENT REVIEW (the engine assigned you this issue; do not implement or edit it). Follow ' +
    '`.cursor/skills/intent-review-agent/SKILL.md`: review what shipped (the merged PRs named in the engine\'s latest ' +
    '`v2:intent-review` comment) against the issue\'s original intent, file each real finding as a follow-up issue that ' +
    'starts with `<!-- v2:follow-up of=#<this issue> -->`, post one summary comment. Reactions are not read: intent review is non-gating (PIPE-V2-D-2428-004). ' +
    'Run `node scripts/pipeline_verdict.js await-launch` before any write. When finished, release the session (`node scripts/github_issue_workflow.js release-work --issue <n>`). ' +
    'As your last action, record `node scripts/pipeline_verdict.js done complete`; it reveals your run nonce from `PIPELINE_RUN_NONCE`, never type or print it.',
  acceptance:
    'Stage task: AGENT ACCEPTANCE (non-interactive; do not ask questions and do not implement). Follow ' +
    '`.cursor/skills/agent-acceptance/SKILL.md` for issue #{{number}} and merge {{mergeSha}}. Record the verdict with ' +
    '`node scripts/github_issue_workflow.js` (`aat-pass`, `aat-fail --reason scope|implementation|quality`, or `aat-inconclusive`). ' +
    'On FAIL `implementation` or `quality`, file no issue and open no PR for the blocking fix: the engine relaunches delivery for it (Phase 7 of that skill). Non-blocking items follow Phase 7 too. ' +
    'Do not set the `busy` label.',
};

function fillPrompt(template, { number, mergeSha, prNumbers } = {}) {
  return String(template || '')
    .replaceAll('{{number}}', String(number ?? ''))
    .replaceAll('{{mergeSha}}', String(mergeSha ?? ''))
    .replaceAll('{{prNumbers}}', String(prNumbers ?? ''));
}

// Every agent votes with a signed verdict (PIPE-V2-D-REV4-001). Reactions are never votes, so there is one
// prompt set. The alias keeps the signed name for callers that asked for it.
const STAGE_PROMPTS_SIGNED = STAGE_PROMPTS;

function stagePromptsForConfig() {
  return STAGE_PROMPTS;
}

/**
 * Under pipeline v2 the approval the legacy preflight looks for is the engine's own: an issue is
 * only launched from Ready, after a converged review. The legacy labels are retired, so the
 * engine supplies them for a delivery launch. The blocking-label check stays; the v2 launch runs without the keyword risky-scope scan (PIPE-V2-D-REV4-004).
 * Spec, review and intent-review doorbells start no delivery and skip the preflight; they still set `busy`.
 */
const V2_APPROVAL_LABELS = ['agent-approved', 'human-reviewed'];

async function launchIssue({
  owner,
  repo,
  issue,
  token,
  apiKey,
  agent,
  method = 'PR',
  stage,
  purpose = 'delivery',
  nonce,
  config,
  mergeSha,
  mergedPrNumbers,
  scopeRelaunchSha,
  relaunchReason,
  deps = {},
}) {
  const { preflightIssue } = deps.safety || require('../.github/scripts/agent-safety-lib');
  const lib = deps.lib || require('../.github/scripts/github-project-lib');
  const entry = resolveAgent(config, agent);
  if (!entry) {
    throw new Error(`unknown agent ${agent}`);
  }

  const labels = (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
  if (purpose === 'delivery' && !stage) {
    const preflightLabels = [...new Set([...labels, ...V2_APPROVAL_LABELS])];
    // keywordScan: false, PIPE-V2-D-REV4-004. The legacy launchers keep the keyword scan.
    const preflight = preflightIssue(
      { title: issue.title, body: issue.body, labels: preflightLabels.map((name) => ({ name })) },
      { keywordScan: false },
    );
    if (!preflight.ok) {
      throw new Error(`preflight: ${preflight.reason}`);
    }
  }
  const mark =
    stage === 'acceptance'
      ? async () => {}
      : (add, remove) => lib.setLabels(owner, repo, issue.number, add, remove, token);
  await mark(['busy'], []);

  const runners = deps.runners || DEFAULT_RUNNERS();
  const runner = runners[entry.runner];
  if (!runner?.launch) {
    await mark([], ['busy']);
    throw new Error(`no runner for ${entry.runner}`);
  }
  try {
    const launched = await runner.launch({
      agent: entry,
      issue,
      owner,
      repo,
      stage,
      method,
      nonce,
      purpose,
      apiKey,
      config,
      mergeSha,
      scopeRelaunchSha,
      relaunchReason,
      deps: {
        ...deps,
        mergedPrNumbers,
      },
    });
    return {
      runId: launched.runId,
      agentUrl: launched.agentUrl || null,
      cursorAgentId: launched.cursorAgentId || null,
    };
  } catch (error) {
    await mark([], ['busy']);
    throw error;
  }
}

module.exports = {
  parseLaunchComment,
  newestDeliveredCommentAt,
  METHODS,
  CLOSEOUT_PROMPT,
  RESUME_DELIVERY_NOTE,
  METHOD_PROMPTS,
  STAGE_PROMPTS,
  STAGE_PROMPTS_SIGNED,
  stagePromptsForConfig,
  fillPrompt,
  V2_APPROVAL_LABELS,
  buildLaunchRecord,
  buildLaunchFailed,
  isRiskyScopeLaunchFailure,
  RISKY_SCOPE_PREFLIGHT,
  buildLaunchAcked,
  launchRecordPurpose,
  buildLaunchPending,
  listLaunchRecords,
  newestDeliveryLaunchAgentId,
  hasDoorbellLaunchSince,
  doorbellRingFailed,
  deriveLaunchFacts,
  deliveryPlanSection,
  deliveryMethod,
  deliveryMethodProgrammeMismatch,
  EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE,
  buildMethodOwnerOnlyComment,
  launchIssue,
};

Object.assign(module.exports, require('./issue_pipeline_v2_run_task'));
