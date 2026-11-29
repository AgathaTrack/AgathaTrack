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
  deliveryMethod,
  buildMethodOwnerOnlyComment,
  EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE,
} = require('./issue_pipeline_v2_delivery_plan');
const { resolveAgent } = require('./issue_pipeline_v2_config');
const { commitOf } = require('./issue_pipeline_v2_secrets');

const DEFAULT_RUNNERS = () => ({
  cursor: require('./pipeline_runners/cursor'),
  claude: require('./pipeline_runners/claude'),
});

function buildLaunchRecord({ runId, agent, agentUrl, purpose = 'delivery', stage, nonce }) {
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
function buildLaunchPending({ agent, purpose = 'delivery' }) {
  return `<!-- v2:launch-pending agent=${agent} purpose=${purpose} -->\nLaunching ${agent} (run recorded when the agent starts).`;
}

function buildLaunchAcked({ runId }) {
  return `<!-- v2:launch-acked run=${runId} -->\nRun ${runId} is working on this issue.`;
}

const RECORD = new RegExp(
  '<!--\\s*v2:(launch|launch-pending|launch-failed|launch-acked)' +
    '(?:\\s+run=([\\w.:-]+))?(?:\\s+agent=([\\w-]+))?(?:\\s+purpose=(delivery|doorbell|babysit|closeout|resume))?' +
    '(?:\\s+stage=(To do|In analysis|In Main|In progress|Ready|In UAT|Backlog|Done|babysit))?' +
    '(?:\\s+nonce=([a-f0-9]+))?(?:\\s+commit=([a-f0-9]{64}))?\\s*-->',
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
    at: Date.parse(comment.created_at),
    comment,
  };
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

function hasDoorbellLaunchSince({ comments, engineLogins, agentId, stage, sinceMs }) {
  return listLaunchRecords({ comments, engineLogins }).some(
    (record) =>
      record.kind === 'launch' &&
      record.purpose === 'doorbell' &&
      record.agent === agentId &&
      (!stage || record.stage === stage) &&
      record.at >= sinceMs,
  );
}

/** Missing doorbell record, or adapter `status()` reports failure (#2428 D9). */
async function doorbellRingFailed({ comments, engineLogins, config, agentId, stage, sinceMs, owner, repo, token, io = {} }) {
  if (!hasDoorbellLaunchSince({ comments, engineLogins, agentId, stage, sinceMs })) {
    return true;
  }
  const latest = listLaunchRecords({ comments, engineLogins })
    .filter(
      (record) =>
        record.kind === 'launch' &&
        record.purpose === 'doorbell' &&
        record.agent === agentId &&
        (!stage || record.stage === stage) &&
        record.at >= sinceMs,
    )
    .at(-1);
  if (!latest?.runId) {
    return false;
  }
  const runnerName = resolveAgent(config, agentId)?.runner;
  const runners = io.runners || DEFAULT_RUNNERS();
  const runner = runners[runnerName];
  if (!runner?.status) {
    return false;
  }
  try {
    const state = await runner.status({
      runId: latest.runId,
      owner,
      repo,
      deps: { dispatchToken: token, restFn: io.restFn },
    });
    return state === 'failed';
  } catch {
    return false;
  }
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
  // #2727: the agent that holds a busy run, for the derived assignee (`expectedHolder`).
  const holder = currentHolderAgent({ comments, engineLogins, records: deliveryRecords });
  if (!latest || latest.kind === 'launch-acked') {
    return { failures, busy, ...(holder ? { deliveryAgentId: holder } : {}) };
  }
  if (latest.kind === 'launch-pending') {
    // `busy` is set right after the pending record. Without it the handoff never happened, so the
    // attempt is one failed start; with it, the run is in flight and `busy` holds the issue.
    return busy
      ? { failures, busy, ...(holder ? { deliveryAgentId: holder } : {}) }
      : { failures: failures + 1, busy, lastFailureAt: latest.at };
  }
  if (latest.kind === 'launch-failed') {
    return {
      failures,
      busy,
      lastFailureAt: latest.at,
      riskyScopePreflight: isRiskyScopeLaunchFailure(latest.comment),
    };
  }
  return { runId: latest.runId, startedAt: latest.at, failures, busy, deliveryAgentId: latest.agent };
}

/**
 * The agent that holds the delivery run now: the newest engine launch, or the newest successful resume
 * (`v2:resume ok=1`) when that came after it. A resume restarts the run with the agent it names.
 */
function currentHolderAgent({ comments, engineLogins, records }) {
  const started = records.filter((record) => record.kind === 'launch' || record.kind === 'launch-pending').at(-1);
  const engine = new Set(engineLogins || []);
  let resume = null;
  for (const comment of comments || []) {
    const match = /<!--\s*v2:resume\s+agent=([\w-]+)\s+ok=1\s*-->/.exec(comment.body || '');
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
  const lines = String(body || '').split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,4}\s*Delivery plan\s*$/i.test(line));
  if (start < 0) {
    return false;
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,4}\s/.test(line));
  const section = end < 0 ? rest : rest.slice(0, end);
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
  'Close-out (delivery already merged into `main`, merge {{mergeSha}}, PR {{prNumbers}}). Do not open a new PR. ' +
  'Check each unticked Definition of Done row against `main`; tick it with evidence when met; when a row cannot be met by delivery ' +
  '(post-merge gate, another issue, live soak), prefix it with `<!-- dod:post-merge -->`; then run ' +
  '`node scripts/github_issue_workflow.js finish-work --issue {{number}}`; if a row is genuinely unmet, set `Blocked=question` and list the rows.';

const RESUME_DELIVERY_NOTE =
  'This is a resume of an existing delivery. Read the issue comments and linked PRs first. Continue the existing PR, light-plan integration branch or execute-plan programme; never open a second one. ' +
  'Before you end the turn, if you made no commit, PR or verdict, post one issue comment saying why ' +
  '(for example already delivered — run `node scripts/github_issue_workflow.js finish-work --issue <n> --pr <merged PR>`). ' +
  'Then, as your last action, run `node scripts/pipeline_verdict.js done complete` if the issue is delivered, or `node scripts/pipeline_verdict.js done handoff` if it is not. ' +
  'A comment alone does not record completion on this login.';

const METHOD_PROMPTS = {
  PR:
    'Delivery method: PR. After you open the PR, do not finish yet. Pick the driver from autonomous-pr-policy §Driver routing (rows 10–11; both `/babysit-plus`). ' +
    'Read `.cursor/skills/babysit-plus/SKILL.md` (or `.claude/skills/babysit-plus/SKILL.md` in Claude Code) and follow it to completion. Do not invoke it through the Skill tool. ' +
    'Watch the PR until CI and reviews are terminal (Cursor: cursor-subscriptions; Claude Code: background watch or ScheduleWakeup per `.claude/skills/delivery-issue/SKILL.md`). ' +
    'Run `node scripts/babysit_pr_reviews.js wait --pr <url>` and complete babysit-plus through squash merge (`gate` then merge). ' +
    'If the run cannot continue, comment the next babysit step on the PR and issue, leave `busy` set, and do not set `Blocked` — engine `progress.babysit-fallback` resumes when idle. ' +
    'After squash merge, tick the DoD and run `node scripts/github_issue_workflow.js finish-work --issue <n> --pr <merged PR>`. Pre-UAT runs async in Actions. ' +
    'As your last action, record the completion verdict: `node scripts/pipeline_verdict.js done complete` after the squash merge and finish-work, or `node scripts/pipeline_verdict.js done handoff` if you left `busy` set for a babysit fallback. ' +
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
    'Definition of Done checkboxes. Then run `node scripts/pipeline_verdict.js read` on this issue, review the body it prints, ' +
    'and, as your last action, record `node scripts/pipeline_verdict.js spec up --hash <hash>` when the Definition of Ready passes. ' +
    'Post one verdict only: it reveals your run nonce, which the CLI reads from `PIPELINE_RUN_NONCE`; never type or print it. ' +
    'Reactions are not votes. The engine moves the issue to In analysis for the first adversarial review. ' +
    'Each Definition of Done row must be satisfiable before `finish-work` (mergeable work and automated checks only). ' +
    'Do not put post-merge gates (Pre-UAT, AAT, UAT, prod, or another issue delivered/merged/closed) in DoD — use ' +
    '`<!-- dod:post-merge -->` only for legacy rows, `blocked-by` links, or a dependency note. ' +
    'Follow `docs/agent-efficiency/github-issue-workflow.md` §Pipeline v2.',
  'In analysis':
    'Stage task: ADVERSARIAL REVIEW (the engine assigned you this issue; do not implement it). Review the issue body as a spec: ' +
    'challenge intent, scope, delivery method, acceptance criteria and risks. Run `node scripts/pipeline_verdict.js read` first. ' +
    'If the body needs changes, make them with `node scripts/pipeline_verdict.js edit --from <hash> --file <path>` and say what changed in a comment. ' +
    'An edit is your approval of the new version: it closes your round, another run reviews the new hash, and you post NO verdict after an edit. ' +
    'If you did not edit and the version is sound as written, record `node scripts/pipeline_verdict.js review up --hash <hash>`. ' +
    'If it is not sound and you did not edit, record `node scripts/pipeline_verdict.js review down --hash <hash>` and explain why in a comment. ' +
    'Post at most one verdict, as your last action; it reveals your run nonce, which the CLI reads from `PIPELINE_RUN_NONCE`; never type or print it. ' +
    'Reactions are not votes. Follow `docs/agent-efficiency/github-issue-workflow.md` §Pipeline v2.',
  'In Main':
    'Stage task: INTENT REVIEW (the engine assigned you this issue; do not implement or edit it). Follow ' +
    '`.cursor/skills/intent-review-agent/SKILL.md`: review what shipped (the merged PRs named in the engine\'s latest ' +
    '`v2:intent-review` comment) against the issue\'s original intent, file each real finding as a follow-up issue that ' +
    'starts with `<!-- v2:follow-up of=#<this issue> -->`, post one summary comment. Reactions are not read: intent review is non-gating (PIPE-V2-D-2428-004). ' +
    'When finished, remove the `busy` label (`node scripts/github_issue_workflow.js finish-work --issue <n>`). ' +
    'As your last action, record `node scripts/pipeline_verdict.js done complete`; it reveals your run nonce from `PIPELINE_RUN_NONCE`, never type or print it.',
  acceptance:
    'Stage task: AGENT ACCEPTANCE (non-interactive; do not ask questions and do not implement). Follow ' +
    '`.cursor/skills/agent-acceptance/SKILL.md` for issue #{{number}} and merge {{mergeSha}}. Record the verdict with ' +
    '`node scripts/github_issue_workflow.js` (`aat-pass`, `aat-fail --reason scope|implementation|quality`, or `aat-inconclusive`). ' +
    'On FAIL `quality`, file the required task follow-up issues in Phase 7 of that skill (do not open a remediation PR yourself). ' +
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

/** Stages with a doorbell task prompt; delivery uses {@link METHOD_PROMPTS} instead. */
const DOORBELL_STAGES = new Set(['To do', 'In analysis', 'In Main', 'acceptance']);

/** A full commit sha — the only form {@link buildRunTask} accepts for merge or scope-relaunch facts. */
const MERGE_SHA = /^[0-9a-f]{40}$/;

const RESUME_SECOND_PROGRAMME_SENTENCE = 'Do not open a second PR, plan or integration branch.';

const SCOPE_RELAUNCH_QUALITY =
  'This run follows an acceptance quality fail for merge {{sha}}. Land the remaining small fix as one PR that says Refs (never Closes) for this issue. It must not open a second plan or a second integration branch.';

const SCOPE_RELAUNCH_SCOPE =
  'This run continues the existing programme after an acceptance scope fail for merge {{sha}}. It must not open a second plan or a second integration branch.';

/**
 * Extra task text (after the agent payload) for a pipeline v2 launch. Shared by Cursor and Claude runners (#2749).
 */
function buildRunTask({
  prompts,
  stage,
  method,
  purpose,
  number,
  mergeSha,
  mergeDir,
  mergedPrNumbers,
  scopeRelaunchSha,
  relaunchReason,
}) {
  if (scopeRelaunchSha) {
    const sha = String(scopeRelaunchSha);
    if (!MERGE_SHA.test(sha)) {
      throw new Error('scope relaunch has no valid scope_relaunch_sha; refusing to start');
    }
    if (relaunchReason !== 'quality' && relaunchReason !== 'scope') {
      throw new Error(`scope relaunch relaunch_reason must be quality or scope; refusing: ${relaunchReason}`);
    }
  }

  const prNumbers = Array.isArray(mergedPrNumbers) ? mergedPrNumbers.join(', ') : mergedPrNumbers;
  let task;

  if (stage === 'babysit') {
    task = METHOD_PROMPTS.PR;
  } else if (stage && DOORBELL_STAGES.has(stage)) {
    if (stage === 'acceptance') {
      if (!MERGE_SHA.test(String(mergeSha || ''))) {
        throw new Error('acceptance run has no valid merge_sha; refusing to start without the merge it judges');
      }
      if (!mergeDir) {
        throw new Error('acceptance run has no checkout of the merge under test; refusing to start');
      }
      task = fillPrompt(prompts[stage], { number, mergeSha });
      task = `${task}\n\nThe merge under test is checked out at ${mergeDir}. Read the behaviour there and do not edit it.`;
    } else {
      task = fillPrompt(prompts[stage], { number, mergeSha });
    }
  } else if (purpose === 'closeout') {
    task = fillPrompt(CLOSEOUT_PROMPT, { number, mergeSha, prNumbers });
  } else {
    task = METHOD_PROMPTS[method] || METHOD_PROMPTS.PR;
    if (purpose === 'resume') {
      const resumeNote = `${RESUME_DELIVERY_NOTE}\n\n${RESUME_SECOND_PROGRAMME_SENTENCE}`;
      task = [task, resumeNote].join('\n\n');
    }
  }

  if (scopeRelaunchSha) {
    const template = relaunchReason === 'quality' ? SCOPE_RELAUNCH_QUALITY : SCOPE_RELAUNCH_SCOPE;
    const scopeNote = template.replaceAll('{{sha}}', String(scopeRelaunchSha));
    task = [task, scopeNote].filter(Boolean).join('\n\n');
  }

  return task;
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
    return { runId: launched.runId, agentUrl: launched.agentUrl || null };
  } catch (error) {
    await mark([], ['busy']);
    throw error;
  }
}

module.exports = {
  parseLaunchComment,
  METHODS,
  CLOSEOUT_PROMPT,
  RESUME_DELIVERY_NOTE,
  METHOD_PROMPTS,
  STAGE_PROMPTS,
  STAGE_PROMPTS_SIGNED,
  stagePromptsForConfig,
  fillPrompt,
  buildRunTask,
  DOORBELL_STAGES,
  MERGE_SHA,
  V2_APPROVAL_LABELS,
  buildLaunchRecord,
  buildLaunchFailed,
  isRiskyScopeLaunchFailure,
  RISKY_SCOPE_PREFLIGHT,
  buildLaunchAcked,
  buildLaunchPending,
  listLaunchRecords,
  newestDeliveryLaunchAgentId,
  hasDoorbellLaunchSince,
  doorbellRingFailed,
  deriveLaunchFacts,
  deliveryMethod,
  deliveryMethodProgrammeMismatch,
  EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE,
  buildMethodOwnerOnlyComment,
  launchIssue,
};
