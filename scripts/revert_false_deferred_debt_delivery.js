#!/usr/bin/env node
'use strict';

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

/**
 * Roll back a deferred `[DEBT]` issue that was advanced by a false delivery linkage
 * (legacy merge handler In Main + erroneous UAT comment). Operator / agent remediation only.
 *
 *   node scripts/revert_false_deferred_debt_delivery.js --issue <n> [--pr <n>] [--dry-run]
 */

const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { resolveRepository, postIssueComment } = require('./lib/execute_plan_project');
const { resolveToken } = require('./lib/execute_plan_github');
const { loadOrgFields, parseIssueFields, writeIssueFields } = require('./issue_pipeline_v2_fields');
const { rest } = require('../.github/scripts/github-project-lib');
const { acceptsDeliveryPrLinkage, isDeferredDebtIssue } = require('./lib/deferred_debt_delivery_linkage');

function usage() {
  console.error('Usage: node scripts/revert_false_deferred_debt_delivery.js --issue <n> [--pr <n>] [--dry-run]');
  process.exit(1);
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const issueNumber = Number(flags.issue);
  const prNumber = flags.pr ? Number(flags.pr) : null;
  const dryRun = Boolean(flags['dry-run']);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    usage();
  }

  const token = resolveToken();
  if (!token) {
    console.error('GH_TOKEN (or PAWPET_CLAUDE_TOKEN) required');
    process.exit(1);
  }
  const projectsPat = process.env.GH_PROJECTS_PAT || process.env.ENGINE_PAT || token;
  const { owner, repo } = resolveRepository();
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const issue = await rest('GET', `${base}/issues/${issueNumber}`, token);

  if (!isDeferredDebtIssue(issue) || acceptsDeliveryPrLinkage(issue)) {
    console.error(
      `Issue #${issueNumber} is not a deferred [DEBT] issue without Delivery plan — refusing.`,
    );
    process.exit(2);
  }

  const fields = await loadOrgFields({ org: owner, token: projectsPat });
  const parsed = parseIssueFields(issue, fields);
  const stage = String(parsed.stage || '').trim();

  if (dryRun) {
    console.log(
      JSON.stringify({
        dryRun: true,
        issue: issueNumber,
        stageBefore: stage || null,
        stageAfter: 'Backlog',
        pr: prNumber,
      }),
    );
    return;
  }

  if (stage && stage !== 'Backlog') {
    await writeIssueFields({
      owner,
      repo,
      issueNumber,
      token: projectsPat,
      fields,
      writes: { stage: 'Backlog' },
      parsed,
      dryRun: false,
    });
  }

  const prLine = prNumber ? `PR #${prNumber}` : 'a merged PR';
  const body = [
    '<!-- v2:delivery-linkage-revert -->',
    '## Delivery linkage corrected',
    '',
    `Formal AAT on this deferred debt issue found no shipped removal work; ${prLine} carried only a contextual \`Refs #${issueNumber}\`.`,
    '',
    '- **Stage** reset to **Backlog** (deferred until removal conditions in the issue body are met).',
    '- Rollback flag and legacy compact shell remain per #2981 / **NAV-D-CF-ROLLBACK-01**.',
    '- Do not treat contextual `Refs` on `[DEBT]` issues without a `## Delivery plan` as delivery.',
  ].join('\n');

  await postIssueComment(issueNumber, body);
  console.log(JSON.stringify({ ok: true, issue: issueNumber, stageWas: stage || null }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});