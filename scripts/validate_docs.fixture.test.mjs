import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  extractMarkdownLinks,
  findMarkdownFiles,
  headingAnchorSlug,
  stripInlineCode,
  validateLink,
  validateRepoMarkdownLinks,
} from './lib/validate_markdown_links.mjs';
import { baseline, checkDestinationOnly } from './validate_links_baseline.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function copyCheckDocPlacement(root) {
  const scriptsDir = path.join(root, 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.copyFileSync(
    path.join(REPO_ROOT, 'scripts/check_doc_placement.js'),
    path.join(scriptsDir, 'check_doc_placement.js'),
  );
  fs.mkdirSync(path.join(root, 'server/node_modules'), { recursive: true });
  fs.cpSync(
    path.join(REPO_ROOT, 'server/node_modules/js-yaml'),
    path.join(root, 'server/node_modules/js-yaml'),
    { recursive: true },
  );
}

test('check_doc_placement fails on deliberate misplaced root doc (docs validation gate)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-fixture-'));
  copyCheckDocPlacement(root);
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'stray.md'), '# stray\n');

  const res = spawnSync(process.execPath, [path.join(root, 'scripts/check_doc_placement.js')], {
    encoding: 'utf8',
  });
  assert.equal(res.status, 1);
  assert.match(res.stderr + res.stdout, /Misplaced root doc/);
});

test('check_doc_placement passes on allowed root docs layout', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-fixture-'));
  copyCheckDocPlacement(root);
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'README.md'), '# ok\n');

  const res = spawnSync(process.execPath, [path.join(root, 'scripts/check_doc_placement.js')], {
    encoding: 'utf8',
  });
  assert.equal(res.status, 0);
});

test('link checker: labels, relatives, repo root, fence, and spaces in filenames', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-links-'));
  fs.mkdirSync(path.join(root, 'docs', 'guides'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'docs', 'guides', 'my guide.md'),
    '# My Guide\n\nSee [API](/docs/api.md).\n',
  );
  fs.writeFileSync(path.join(root, 'docs', 'api.md'), '# API\n');
  const page = path.join(root, 'docs', 'index.md');
  const body = [
    '# Index',
    '',
    '[one](./sibling.md)',
    '[Multi Word Label](./guides/my guide.md)',
    '[sibling](./sibling.md)',
    '[root](/docs/api.md)',
    '',
    '```markdown',
    '[fenced example](./guides/my guide.md)',
    '```',
    '',
  ].join('\n');
  fs.writeFileSync(page, body);
  fs.writeFileSync(path.join(root, 'docs', 'sibling.md'), '# sibling\n');

  const lineLinks = extractMarkdownLinks(stripInlineCode('[API](./target.md) and [Multi Word Label](./guides/my guide.md)'));
  assert.equal(lineLinks.length, 2);

  assert.equal(validateLink(root, page, './guides/my guide.md'), null);
  assert.equal(validateLink(root, page, '/docs/api.md'), null);
  assert.match(validateLink(root, page, './missing.md'), /missing target/);

  const issues = validateRepoMarkdownLinks(root);
  assert.deepEqual(issues, []);
});

test('universal_babysit.sh documents --pr and --dry-run in usage', () => {
  const script = fs.readFileSync(path.join(REPO_ROOT, 'scripts/universal_babysit.sh'), 'utf8');
  assert.match(script, /--pr/);
  assert.match(script, /--dry-run/);
  assert.match(script, /push_iteration_changes/);
});

test('auto_fix_docs.sh is executable bash with documented --pr invocation', () => {
  const scriptPath = path.join(REPO_ROOT, 'scripts/auto_fix_docs.sh');
  const text = fs.readFileSync(scriptPath, 'utf8');
  const mode = fs.statSync(scriptPath).mode & 0o111;
  assert.ok(mode, 'auto_fix_docs.sh must be executable');
  assert.match(text.split('\n').slice(0, 5).join('\n'), /^#!\/bin\/bash/);
  assert.match(text, /--pr/);
});

test('heading anchor slug never leaves angle brackets (CodeQL incomplete sanitization)', () => {
  assert.equal(headingAnchorSlug('## My Heading'), 'my-heading');
  assert.doesNotMatch(headingAnchorSlug('## <scr<script>ipt>x'), /[<>]/);
});

test('heading anchors: valid fragment passes, missing fragment fails', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-anchors-'));
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'target.md'), '# Target\n\n## My Heading\n');
  const page = path.join(root, 'docs', 'index.md');
  fs.writeFileSync(page, '# Index\n');
  assert.equal(validateLink(root, page, './target.md#my-heading'), null);
  assert.match(validateLink(root, page, './target.md#missing-heading'), /missing heading anchor/);
});

test('relative ./ and ../ targets resolve only from their source file (no fallback match)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-relative-'));
  fs.mkdirSync(path.join(root, 'docs', 'guides'), { recursive: true });
  fs.writeFileSync(path.join(root, 'README.md'), '# root readme\n');
  const page = path.join(root, 'docs', 'guides', 'page.md');
  fs.writeFileSync(page, '# Page\n');
  // A repo-root README exists, but ../README.md from docs/guides/ is a dead link.
  assert.match(validateLink(root, page, '../README.md'), /missing target/);
});

test('findMarkdownFiles scans .agents/ and documents regulatory/ as an intentional exclusion', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-scope-'));
  for (const rel of ['.agents/plans/a.md', 'regulatory/legal/en/b.md', 'docs/c.md']) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), '# x\n');
  }
  const files = findMarkdownFiles(root).map((p) => path.relative(root, p)).sort();
  assert.deepEqual(files, ['.agents/plans/a.md', 'docs/c.md']);
});

// --- LINKS P2: destination-only audit and baseline characterisation -------------

const J1 = 'docs/domains/fostering/changes/j1-foster-onboarding.md';
const PHASE5 = 'docs/domains/shelter/changes/phase-5-organisation-customisations.md';
const onLine = (n, text) => `${'\n'.repeat(n - 1)}${text}\n`;

test('destination-only: accepts a registered destination correction on its registered line', () => {
  const base = onLine(12, 'See [`g0-contract-pack.md`](g0-contract-pack.md).');
  const head = onLine(12, 'See [`g0-contract-pack.md`](../features/g0-contract-pack.md).');
  assert.deepEqual(checkDestinationOnly(base, head, J1), []);
});

test('destination-only: accepts a registered unlink that keeps the visible text', () => {
  const base = onLine(12, 'Source: [`briefs/shelter-dashboard-brief.md`](briefs/shelter-dashboard-brief.md)');
  const head = onLine(12, 'Source: `briefs/shelter-dashboard-brief.md`');
  assert.deepEqual(checkDestinationOnly(base, head, PHASE5), []);
});

test('destination-only: rejects prose changed alongside a destination', () => {
  const base = onLine(12, 'See [`g0-contract-pack.md`](g0-contract-pack.md).');
  const head = onLine(12, 'Read [`g0-contract-pack.md`](../features/g0-contract-pack.md).');
  assert.match(checkDestinationOnly(base, head, J1).join('\n'), /non-destination change/);
});

test('destination-only: rejects a destination that is not in the register', () => {
  const base = onLine(12, 'See [`g0-contract-pack.md`](g0-contract-pack.md).');
  const head = onLine(12, 'See [`g0-contract-pack.md`](../features/other.md).');
  assert.match(checkDestinationOnly(base, head, J1).join('\n'), /unregistered destination/);
});

test('destination-only: rejects an unlink whose label is not registered for that file', () => {
  const base = onLine(12, 'Source: [`other.md`](other.md)');
  const head = onLine(12, 'Source: `other.md`');
  assert.match(checkDestinationOnly(base, head, PHASE5).join('\n'), /non-destination change/);
});

test('destination-only: rejects a changed line count', () => {
  const base = 'one\ntwo\n';
  const head = 'one\n';
  assert.match(checkDestinationOnly(base, head, J1).join('\n'), /line count changed/);
});

test('destination-only: accepts the approved frontmatter repair and rejects any other metadata edit', () => {
  const base = '---\ntitle: J1\nstatus: active\n---\n# J1\n';
  const approved = '---\ntitle: J1\nstatus: proposed\nfolds_into: docs/domains/fostering/features/journeys.md\nstatus_since: 2026-12-29\n---\n# J1\n';
  assert.deepEqual(checkDestinationOnly(base, approved, J1), []);
  const extraKey = approved.replace('title: J1', 'title: Changed');
  assert.match(checkDestinationOnly(base, extraKey, J1).join('\n'), /frontmatter differs/);
  const wrongFold = approved.replace('journeys.md', 'specs.md');
  assert.match(checkDestinationOnly(base, wrongFold, J1).join('\n'), /frontmatter differs/);
});

// LINKS P3 regression: these fail on the masked checker (labels stripped) and pass once labels are validated.
function repoWithPage(text) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-p3-'));
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'index.md'), text);
  return root;
}

test('link checker (P3): broken code-only label is reported', () => {
  const root = repoWithPage('See [`missing.md`](missing.md).\n');
  assert.equal(validateRepoMarkdownLinks(root).length, 1);
});

test('link checker (P3): broken mixed label is reported', () => {
  const root = repoWithPage('See [the `missing.md` file](missing.md).\n');
  assert.equal(validateRepoMarkdownLinks(root).length, 1);
});

test('link checker (P3): complete link example inside inline code is still ignored', () => {
  const root = repoWithPage('Write `[x](missing.md)` to link.\n');
  assert.equal(validateRepoMarkdownLinks(root).length, 0);
});

test('link checker (P3): an unmatched backtick run cannot open a span that hides a real link', () => {
  const root = repoWithPage('Stray ``ticks then `[x](missing.md) is a real link.\n');
  assert.equal(validateRepoMarkdownLinks(root).length, 1);
});

test('link checker (P3): repo-root fallback and valid code-only labels still pass', () => {
  const root = repoWithPage('See [API](docs/api.md) and [`api.md`](api.md).\n');
  fs.writeFileSync(path.join(root, 'docs', 'api.md'), '# API\n');
  assert.equal(validateRepoMarkdownLinks(root).length, 0);
});

test('baseline: counts code-only and mixed labels that the masked checker hides', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-baseline-'));
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'api.md'), '# API\n');
  const page = path.join(root, 'docs', 'index.md');
  fs.writeFileSync(page, [
    '# Index',
    '',
    'Broken code label: [`missing.md`](missing.md).',
    'Broken plain label: [missing plain](missing-plain.md).',
    'Inline example only: `[x](missing.md)`.',
    'Fallback only: [API](docs/api.md).',
    '',
  ].join('\n'));
  const result = baseline(root);
  assert.equal(result.codeLabelBroken.length, 1);
  assert.equal(result.plainBroken.length, 1);
  assert.equal(result.inlineCodeExamples, 1);
  assert.deepEqual(result.fallbackOnly, ['docs/index.md:6 -> docs/api.md']);
});
