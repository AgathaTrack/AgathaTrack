'use strict';

function launchPrompts() {
  const { CLOSEOUT_PROMPT, RESUME_DELIVERY_NOTE, METHOD_PROMPTS, fillPrompt } =
    require('./issue_pipeline_v2_launch');
  return { CLOSEOUT_PROMPT, RESUME_DELIVERY_NOTE, METHOD_PROMPTS, fillPrompt };
}

/** Stages with a doorbell task prompt; delivery uses {@link METHOD_PROMPTS} instead. */
const DOORBELL_STAGES = new Set(['To do', 'In analysis', 'In Main', 'acceptance']);

/** A full commit sha — the only form {@link buildRunTask} accepts for merge or scope-relaunch facts. */
const MERGE_SHA = /^[0-9a-f]{40}$/;

const RESUME_SECOND_PROGRAMME_SENTENCE = 'Do not open a second PR, plan or integration branch.';

/** One-shot Claude Actions delivery: open PR and hand off merge to engine babysit fallback. */
const CLAUDE_ACTIONS_DELIVERY_APPEND =
  'This is a one-shot Actions run (about 45 minutes). Post a short start comment on the issue, implement, push, open one `Refs` PR into `main`, add label `auto-babysit+` to that PR, then record `node scripts/pipeline_verdict.js done handoff` and leave `busy` set. Do not babysit CI or reviews in this job; engine `progress.babysit-fallback` resumes merge when idle.';

// A blocking acceptance fix (quality, or implementation) is one PR, babysat to merge; no follow-up issues (PIPE-AAT-D-021).
const SCOPE_RELAUNCH_BLOCKING =
  'This run follows an acceptance {{reason}} fail for merge {{sha}}. Land the blocking fix as one PR that says Refs (never Closes) for this issue, then babysit that PR with /babysit-plus until it merges. It must not open a second plan or a second integration branch, and must not file follow-up issues for the blocking fix: the merge of that PR re-runs acceptance.';

const SCOPE_RELAUNCH_SCOPE =
  'This run continues the existing programme after an acceptance scope fail for merge {{sha}}. It must not open a second plan or a second integration branch.';

function validateScopeRelaunchInputs({ scopeRelaunchSha, relaunchReason }) {
  if (relaunchReason && !['quality', 'implementation', 'scope', 'delivery-dod'].includes(relaunchReason)) {
    throw new Error(`scope relaunch relaunch_reason must be quality, implementation, scope or delivery-dod; refusing: ${relaunchReason}`);
  }
  if (relaunchReason && !scopeRelaunchSha) {
    throw new Error('scope relaunch has relaunch_reason but no scope_relaunch_sha; refusing to start');
  }
  if (scopeRelaunchSha) {
    const sha = String(scopeRelaunchSha);
    if (!MERGE_SHA.test(sha)) {
      throw new Error('scope relaunch has no valid scope_relaunch_sha; refusing to start');
    }
    if (!relaunchReason) {
      throw new Error('scope relaunch has scope_relaunch_sha but no relaunch_reason; refusing to start');
    }
  }
}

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
  openPrNumbers,
  unlinkedPrNumbers,
  scopeRelaunchSha,
  relaunchReason,
  actionsOneShot,
}) {
  validateScopeRelaunchInputs({ scopeRelaunchSha, relaunchReason });
  const { CLOSEOUT_PROMPT, RESUME_DELIVERY_NOTE, METHOD_PROMPTS, fillPrompt } = launchPrompts();

  const prNumbers = Array.isArray(mergedPrNumbers) ? mergedPrNumbers.join(', ') : mergedPrNumbers;
  let task;

  if (stage === 'babysit') {
    task = METHOD_PROMPTS.PR;
    // A babysit run is aimed at the open PR(s) that triggered it, so an acceptance or other issue-level
    // state never turns it into a new delivery (#3046 was missed this way: no PR in the run's task).
    const open = Array.isArray(openPrNumbers) ? openPrNumbers : [];
    if (open.length) {
      task = [
        task,
        `Babysit target: open PR ${open.map((n) => `#${n}`).join(', ')} into \`main\` for this issue. ` +
          'Run `/babysit-plus` on each of them through squash merge. Do not open a new PR or a second delivery for this issue, ' +
          'and do not stop at "delivery already complete" while one of these PRs is open.',
      ].join('\n\n');
    } else if (Array.isArray(unlinkedPrNumbers) && unlinkedPrNumbers.length) {
      // A spin-off or acceptance nit PR names this issue in prose only, so it does not link it.
      task = [
        task,
        `Babysit target: open PR ${unlinkedPrNumbers.map((n) => `#${n}`).join(', ')} into \`main\`, mentioned on this issue but not linked to it (no \`Refs\`). ` +
          'It is a spin-off or an acceptance nit. Run `/babysit-plus` on each of them through squash merge. Do not open a new PR or a second delivery for this issue, ' +
          'and do not stop at "delivery already complete" while one of these PRs is open.',
      ].join('\n\n');
    }
  } else if (stage && DOORBELL_STAGES.has(stage)) {
    if (stage === 'acceptance') {
      if (!MERGE_SHA.test(String(mergeSha || ''))) {
        throw new Error('acceptance run has no valid merge_sha; refusing to start without the merge it judges');
      }
      task = fillPrompt(prompts[stage], { number, mergeSha });
      if (mergeDir) {
        task = `${task}\n\nThe merge under test is checked out at ${mergeDir}. Read the behaviour there and do not edit it.`;
      }
    } else {
      task = fillPrompt(prompts[stage], { number, mergeSha });
    }
  } else if (purpose === 'closeout') {
    task = fillPrompt(CLOSEOUT_PROMPT, { number, mergeSha, prNumbers });
    if (mergeDir) task += `\n\nRead the exact merge tree at ${mergeDir}.`;
  } else {
    task = METHOD_PROMPTS[method] || METHOD_PROMPTS.PR;
    if (purpose === 'delivery' || purpose === 'resume') {
      task += `\n\nUse the issue scope and acceptance criteria above. For current Stage, holds, or ownership run \`node scripts/issue_pipeline_v2_ship_status.js --issue ${number}\`. For an open PR start with \`node scripts/pipeline_pr_context.js pr --pr <number>\`; after a fix push add \`--since <previous-head-sha>\` for the file delta. Read only the unresolved threads or failed jobs required for the next action. Use the existing workflow gates for authority and evidence.`;
    }
    if (purpose === 'resume') {
      const resumeNote = `${RESUME_DELIVERY_NOTE}\n\n${RESUME_SECOND_PROGRAMME_SENTENCE}`;
      task = [task, resumeNote].join('\n\n');
    }
    if (actionsOneShot && (purpose === 'delivery' || purpose === 'resume')) {
      task = [task, CLAUDE_ACTIONS_DELIVERY_APPEND].join('\n\n');
    }
  }

  if (!actionsOneShot && (purpose === 'delivery' || purpose === 'resume' || purpose === 'babysit')) {
    task += '\n\n' + fillPrompt(CLOSEOUT_PROMPT, { number, mergeSha: '<your merged PR squash SHA>', prNumbers: '<merged PR>' })
      .replace('Do not open a new PR, edit the issue, or run finish-work.', 'After merge, leave the issue checklist for the engine.');
  }
  if (scopeRelaunchSha) {
    if (relaunchReason === 'delivery-dod') {
      return [
        task,
        `Repair delivery DoD at merge ${scopeRelaunchSha}. Read the current unchecked delivery rows in issue #${number}. Implement every row the close-out found missing, and add the tests or measurements needed for rows it found inconclusive (out-of-scope work stays out). Land one PR that Refs #${number}, with (#${number}) in its title. Babysit it through squash merge, then record done complete --pr <merged PR>. The engine verifies the new merge. Keep the issue checklist and Stage unchanged during the run.`,
      ].join('\n\n');
    }
    const scopeNote = relaunchReason === 'scope'
      ? SCOPE_RELAUNCH_SCOPE.replaceAll('{{sha}}', String(scopeRelaunchSha))
      : SCOPE_RELAUNCH_BLOCKING.replaceAll('{{reason}}', relaunchReason).replaceAll('{{sha}}', String(scopeRelaunchSha));
    task = [task, scopeNote].filter(Boolean).join('\n\n');
  }

  return task;
}

module.exports = {
  buildRunTask,
  validateScopeRelaunchInputs,
  DOORBELL_STAGES,
  MERGE_SHA,
};
