#!/usr/bin/env node
// Markdown link baseline and destination-only audit (LINKS, P2).
//
//   node scripts/validate_links_baseline.mjs [repoRoot]
//       Unmasked baseline: counts links with code-only and mixed labels, which the
//       current checker hides, plus broken and fallback-only references.
//   node scripts/validate_links_baseline.mjs --destination-only <baseRef> <headRef>
//       Verifies that a commit range changes only the registered link destinations
//       and the registered unlinks. Exits 1 on any other difference.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { findMarkdownFiles, validateLink } = await import(
  pathToFileURL(path.join(REPO_ROOT, 'scripts/lib/validate_markdown_links.mjs')).href
);

export const LINK_RE = /\[([^\]]+)\]\(([^)]+)\)/g;
const EXTERNAL = /^(?:https?:|ftp:|mailto:)/i;

// Registered unlinks (register rows 20-22): link syntax removed, visible text kept.
export const UNLINK_ALLOWED = new Map([
  ['docs/domains/shelter/changes/phase-5-organisation-customisations.md', ['briefs/shelter-dashboard-brief.md']],
  ['docs/domains/pet_profile/changes/guardian-ui-wave2-issue-briefs.md', ['CareEventRow', 'PetEventViewScreen']],
]);

// Registered destination corrections (register rows 1-19 and 23-31), keyed by file and line.
export const REGISTER = [
  ['.cursor/skills/dependabot-batch/SKILL.md', 28, '../../.github/workflows/dependabot-batch-dispatch.yml', '../../../.github/workflows/dependabot-batch-dispatch.yml'],
  ['docs/design/system.md', 590, '../../../flutter_app/lib/core/widgets/shell_plain_back_button.dart', '../../flutter_app/lib/core/widgets/shell_plain_back_button.dart'],
  ['docs/e2e/navigation-contract.md', 51, '../docs/e2e/uat-live-operations-runbook.md', 'uat-live-operations-runbook.md'],
  ['docs/domains/fostering/changes/j1-foster-onboarding.md', 12, 'g0-contract-pack.md', '../features/g0-contract-pack.md'],
  ['docs/domains/fostering/changes/j1-foster-onboarding.md', 12, 'migration-appendix.md', '../features/migration-appendix.md'],
  ['docs/domains/fostering/changes/roadmap-delivery-plan.md', 13, 'g0-contract-pack.md', '../features/g0-contract-pack.md'],
  ['docs/domains/fostering/changes/roadmap-delivery-plan.md', 13, 'migration-appendix.md', '../features/migration-appendix.md'],
  ['docs/domains/fostering/features/g0-contract-pack.md', 21, 'README.md', '../README.md'],
  ['docs/domains/pet_care/features/care-intelligence.md', 295, '../../../.agents/plans/agatha-care-journey.md', '../../../../.agents/plans/agatha-care-journey.md'],
  ['docs/domains/pet_care/features/care-item-evolution.md', 22, '../../../.agents/plans/pet-care-item-model.md', '../../../../.agents/plans/pet-care-item-model.md'],
  ['docs/domains/pet_care/changes/care-classification-taxonomy-spec.md', 22, '../../../.agents/plans/care-family-taxonomy.md', '../../../../.agents/plans/care-family-taxonomy.md'],
  ['docs/domains/pet_care/changes/care-classification-taxonomy-spec.md', 23, '../../../.agents/plans/care-family-required.md', '../../../../.agents/plans/care-family-required.md'],
  ['docs/engineering/pet-care-hardening/README.md', 40, '../../.agents/plans/pet-care-terminology-rename.md', '../../../.agents/plans/pet-care-terminology-rename.md'],
  ['docs/pipelines/promotion-contract.md', 35, '../scripts/ci/assert-uat-tag.sh', '../../scripts/ci/assert-uat-tag.sh'],
  ['docs/pipelines/promotion-contract.md', 274, '../scripts/ci/assert-uat-tag.sh', '../../scripts/ci/assert-uat-tag.sh'],
  ['docs/domains/fostering/changes/phase-4-foster-pet-operations.md', 12, 'briefs/shelter-dashboard-brief.md', '../../shelter/features/shelter-dashboard-brief.md'],
  ['docs/domains/pet_profile/changes/phase-2-guardian-journey.md', 13, 'briefs/guardian-dashboard-brief.md', '../features/guardian-dashboard-brief.md'],
  ['docs/domains/shelter/changes/phase-3-organisation-presentation.md', 18, 'briefs/shelter-dashboard-brief.md', '../features/shelter-dashboard-brief.md'],
  ['docs/domains/shelter/changes/phase-3-ui-design-review.md', 12, 'briefs/shelter-dashboard-brief.md', '../features/shelter-dashboard-brief.md'],
  ...['care-family-taxonomy', 'care-presentation-primitives', 'care-status-consolidation', 'pet-profile-care-surface', 'care-copy-and-terminology', 'care-management-surfaces', 'care-family-required']
    .map((id) => [`.agents/plans/${id}.md`, 13, '../../docs/domains/pet_care/changes/care-item-model-delivery-plan.md', '../../docs/domains/pet_care/changes/archive/care-item-model-delivery-plan-2026-09-13.md']),
  ['.agents/plans/organisation-v4-people-perms.md', 5, '../../docs/experience-program/organisation-people-permissions-v4-delivery-plan.md', '../../docs/domains/shelter/changes/organisation-people-permissions-v4-delivery-plan.md'],
  ['.agents/plans/organisation-ux-v3-badd.md', 14, '../../docs/experience-program/organisation-ux-v3-delivery-plan.md', '../../docs/domains/shelter/changes/organisation-ux-v3-delivery-plan.md'],
];

export function codeSpanMask(line) {
  const mask = new Array(line.length).fill(false);
  const re = /(`+)([\s\S]*?[^`])\1(?!`)/g;
  let m;
  while ((m = re.exec(line)) !== null) {
    for (let i = m.index; i < m.index + m[0].length; i++) mask[i] = true;
  }
  return mask;
}

function unwrapAllowedUnlinks(line, file) {
  const allowed = UNLINK_ALLOWED.get(file) ?? [];
  return line.replace(/\[`([^`]+)`\]\(([^)]+)\)/g, (whole, bare) =>
    allowed.includes(bare) ? `\`${bare}\`` : whole,
  );
}

function linkDestinations(line) {
  return [...line.matchAll(LINK_RE)].map((m) => m[2]);
}

// Approved frontmatter repair (extra P2 scope): status active -> proposed, plus folds_into and status_since.
// Each fold target is a canonical features/*.md verified against the change doc's subject.
export const FRONTMATTER_REPAIR = new Map([
  ['docs/domains/fostering/changes/j1-foster-onboarding.md', 'docs/domains/fostering/features/journeys.md'],
  ['docs/domains/fostering/changes/roadmap-delivery-plan.md', 'docs/domains/fostering/features/g0-contract-pack.md'],
  ['docs/domains/shelter/changes/phase-3-ui-design-review.md', 'docs/domains/shelter/features/shelter-dashboard-brief.md'],
]);
export const REPAIR_STATUS_SINCE = '2026-12-29';

function frontmatterLength(lines) {
  if (lines[0] !== '---') return 0;
  const end = lines.indexOf('---', 1);
  return end === -1 ? 0 : end + 1;
}

// Pure comparison of one file's base and head text. Returns a list of error strings.
// Line numbers in errors and in REGISTER refer to the base file.
export function checkDestinationOnly(baseText, headText, file) {
  const errors = [];
  const baseLines = baseText.split('\n');
  const headLines = headText.split('\n');
  const fold = FRONTMATTER_REPAIR.get(file);
  let baseStart = 0;
  let headStart = 0;
  if (fold) {
    baseStart = frontmatterLength(baseLines);
    headStart = frontmatterLength(headLines);
    const expected = baseLines.slice(0, baseStart).flatMap((l) => (l === 'status: active'
      ? ['status: proposed', `folds_into: ${fold}`, `status_since: ${REPAIR_STATUS_SINCE}`]
      : [l]));
    if (JSON.stringify(expected) !== JSON.stringify(headLines.slice(0, headStart))) {
      errors.push(`${file}: frontmatter differs from the approved repair`);
    }
  }
  const base = baseLines.slice(baseStart);
  const head = headLines.slice(headStart);
  if (base.length !== head.length) {
    return [...errors, `${file}: line count changed (${base.length} -> ${head.length})`];
  }
  base.forEach((baseLine, i) => {
    const headLine = head[i];
    if (baseLine === headLine) return;
    const lineNo = baseStart + i + 1;
    const baseNorm = unwrapAllowedUnlinks(baseLine, file).replace(LINK_RE, (m, label) => `[${label}](*)`);
    const headNorm = headLine.replace(LINK_RE, (m, label) => `[${label}](*)`);
    if (baseNorm !== headNorm) {
      errors.push(`${file}:${lineNo}: non-destination change`);
      return;
    }
    const allowedUnlinks = UNLINK_ALLOWED.get(file) ?? [];
    const baseDests = linkDestinations(baseLine.replace(/\[`([^`]+)`\]\(([^)]+)\)/g, (w, bare) => (allowedUnlinks.includes(bare) ? '' : w)));
    const headDests = linkDestinations(headLine);
    if (baseDests.length !== headDests.length) {
      errors.push(`${file}:${lineNo}: link count changed`);
      return;
    }
    baseDests.forEach((from, k) => {
      const to = headDests[k];
      if (from === to) return;
      const registered = REGISTER.some(([f, l, rf, rt]) => f === file && l === lineNo && rf === from && rt === to);
      if (!registered) errors.push(`${file}:${lineNo}: unregistered destination ${from} -> ${to}`);
    });
  });
  return errors;
}

function git(args) {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

export function destinationOnly(baseRef, headRef) {
  const files = git(['diff', '--name-only', baseRef, headRef, '--', '*.md']).split('\n').filter(Boolean);
  const errors = [];
  for (const file of files) {
    let baseText = '';
    let headText = '';
    try { baseText = git(['show', `${baseRef}:${file}`]); } catch { baseText = ''; }
    try { headText = git(['show', `${headRef}:${file}`]); } catch { headText = ''; }
    errors.push(...checkDestinationOnly(baseText, headText, file));
  }
  return { files, errors };
}

export function baseline(repo) {
  const out = { plainEvaluated: 0, codeLabelRealLinks: 0, codeLabelBroken: [], plainBroken: [], fallbackOnly: [], inlineCodeExamples: 0 };
  const files = findMarkdownFiles(repo).sort();
  for (const file of files) {
    const rel = path.relative(repo, file);
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const mask = codeSpanMask(line);
      for (const m of line.matchAll(LINK_RE)) {
        const loc = `${rel}:${i + 1}`;
        if (mask[m.index]) { out.inlineCodeExamples++; continue; }
        const target = m[2];
        if (EXTERNAL.test(target.trim())) continue;
        const codeLabel = m[1].includes('`');
        if (codeLabel) out.codeLabelRealLinks++; else out.plainEvaluated++;
        const err = validateLink(repo, file, target);
        if (err) {
          (codeLabel ? out.codeLabelBroken : out.plainBroken).push(`${loc} -> ${target}`);
        } else if (!codeLabel && target.split('#')[0].startsWith('docs/')) {
          const p = path.resolve(path.dirname(file), target.split('#')[0]);
          if (!fs.existsSync(p) && !fs.existsSync(`${p}.md`)) out.fallbackOnly.push(`${loc} -> ${target}`);
        }
      }
    });
  }
  return { filesScanned: files.length, ...out };
}

function main(argv) {
  if (argv[0] === '--destination-only') {
    const [, baseRef, headRef] = argv;
    if (!baseRef || !headRef) { console.error('usage: --destination-only <baseRef> <headRef>'); return 2; }
    const { files, errors } = destinationOnly(baseRef, headRef);
    console.log(`destination-only: ${files.length} markdown file(s) changed, ${REGISTER.length} registered destinations, ${UNLINK_ALLOWED.size} unlink file(s)`);
    for (const e of errors) console.error(`  ${e}`);
    console.log(errors.length === 0 ? 'destination-only: passed' : `destination-only: ${errors.length} failure(s)`);
    return errors.length === 0 ? 0 : 1;
  }
  const repo = path.resolve(argv[0] ?? REPO_ROOT);
  const b = baseline(repo);
  const { codeLabelBroken, plainBroken, fallbackOnly, ...counts } = b;
  console.log(JSON.stringify({ ...counts, codeLabelBroken: codeLabelBroken.length, plainBroken: plainBroken.length, fallbackOnly: fallbackOnly.length }));
  for (const [title, list] of [['CODE-LABEL BROKEN', codeLabelBroken], ['PLAIN BROKEN', plainBroken], ['FALLBACK-ONLY', fallbackOnly]]) {
    console.log(`${title}:`);
    for (const x of list) console.log(`  ${x}`);
  }
  return 0;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
