'use strict';

const { parseIssueFields } = require('./issue_pipeline_v2_fields');
const { buildHold, isEngineHold } = require('./issue_pipeline_v2_holds');
const {
  buildCloseoutUnauthorizedAlert,
  closeoutUnauthorizedAlertPrs,
} = require('./lib/pipeline_closeout_unauthorized_hold');

async function applyCloseoutUnauthorizedSetBlocked(ctx, action, { request, base, buildWrites, buildIssueFieldPatch, comment, applied }) {
  if (action.row !== 'progress.closeout-unauthorized' || !isEngineHold(action.reason)) {
    return false;
  }
  const pr = action.detail?.pr;
  const alertPrs = ctx.facts?.closeoutUnauthorizedAlertPrs || closeoutUnauthorizedAlertPrs(ctx.facts?.comments);
  let mergedParsed = ctx.parsed;
  if (!ctx.dryRun) {
    const issue = await request('GET', base);
    mergedParsed = parseIssueFields(issue, ctx.fields);
    if (!ctx.facts.comments) {
      ctx.facts.comments = [];
    }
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
  if (pr != null && !alertPrs.has(Number(pr))) {
    await comment(
      buildCloseoutUnauthorizedAlert({
        pr,
        reason: action.detail?.reason || 'The merge is missing close-out authority evidence.',
        remedy:
          action.detail?.remedy ||
          'Wait for engine close-out after an authorized delivery relaunch, or use the owner ship-closeout-adoption path.',
      }),
      'comment:closeout-unauthorized-alert',
    );
  }
  await comment(
    buildHold({ reason: action.reason, row: action.row, detail: action.detail }),
    'comment:hold',
  );
  return true;
}

module.exports = { applyCloseoutUnauthorizedSetBlocked };