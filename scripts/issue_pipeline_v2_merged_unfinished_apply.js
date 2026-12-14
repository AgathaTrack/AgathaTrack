'use strict';

const { parseIssueFields } = require('./issue_pipeline_v2_fields');
const {
  buildHold,
  buildMergedUnfinishedAlert,
  respectMergedUnfinishedOwnerClear,
  isEngineHold,
} = require('./issue_pipeline_v2_holds');

/**
 * Spec E: Blocked field write, deduped alert, then hold marker for `progress.merged-unfinished`.
 * @returns {Promise<boolean>} true when merged-unfinished handling ran (caller may skip generic hold comment path).
 */
async function applyMergedUnfinishedSetBlocked(ctx, action, { request, base, buildWrites, buildIssueFieldPatch, comment, applied }) {
  if (action.row !== 'progress.merged-unfinished' || !isEngineHold(action.reason)) {
    return false;
  }
  if (
    respectMergedUnfinishedOwnerClear({
      blocked: ctx.parsed?.blocked,
      holds: ctx.facts?.holds,
      alertPr: ctx.facts?.mergedUnfinishedAlertPr,
    })
  ) {
    return true;
  }
  let mergedParsed = ctx.parsed;
  if (!ctx.dryRun) {
    const issue = await request('GET', base);
    mergedParsed = parseIssueFields(issue, ctx.fields);
  }
  if (
    respectMergedUnfinishedOwnerClear({
      blocked: mergedParsed?.blocked,
      holds: ctx.facts?.holds,
      alertPr: ctx.facts?.mergedUnfinishedAlertPr,
    })
  ) {
    return true;
  }
  const mergedWrites = buildWrites({ action, parsed: mergedParsed });
  if (Object.keys(mergedWrites).length > 0) {
    const earlyPatch = {
      issue_field_values: buildIssueFieldPatch(ctx.fields, mergedWrites, mergedParsed),
    };
    await request('PATCH', base, earlyPatch);
    applied.push(`fields:${Object.keys(mergedWrites).join(',')}`);
    ctx.parsed = { ...ctx.parsed, ...mergedWrites };
  }
  const pr = action.detail?.pr;
  const alertPrs = ctx.facts?.mergedUnfinishedAlertPrs;
  if (pr != null && !(alertPrs && alertPrs.has(Number(pr)))) {
    await comment(
      buildMergedUnfinishedAlert({ pr, issueBody: action.detail?.issueBody ?? ctx.facts?.body }),
      'comment:merged-unfinished-alert',
    );
  }
  await comment(
    buildHold({ reason: action.reason, row: action.row, detail: action.detail }),
    'comment:hold',
  );
  return true;
}

module.exports = { applyMergedUnfinishedSetBlocked };