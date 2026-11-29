'use strict';

const fs = require('fs');
const path = require('path');

const { FAST_MODEL_PATTERN, assertImplementationModelNotFast } = require('./cursor_implementation_model');

/** Paths may mention composer-2.5-fast only when documenting the ban or testing refusal. */
const FAST_ID_MENTION_ALLOWLIST = new Set([
  'docs/agent-efficiency/pr-review-cost-efficiency.md',
  'scripts/lib/cursor_implementation_model.js',
  'scripts/lib/cursor_implementation_model.test.js',
  'scripts/lib/cursor_launch_model_audit_lib.js',
  'scripts/lib/cursor_launch_model_audit_lib.test.js',
  'scripts/lib/cursor_fast_model_ban_lib.js',
  'scripts/check_cursor_fast_model_ban.test.js',
  'docs/agent-efficiency/plans/execute-plan-v2/proof-run-results.md',
]);

const SCAN_ROOTS = ['.github', 'scripts', '.cursor', 'docs/agent-efficiency'];
const SCAN_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.json', '.yml', '.yaml', '.md', '.mdc', '.sh']);

const FAST_DISPLAY_IN_RUN = /\bcomposer\s*2\.5\s*fast\b/i;

/** Config-like uses of the fast id (not prose in comments/docs). */
const FAST_ID_CONFIG_LINE =
  /(?:^|[^a-z0-9_-])(?:model|CURSOR_AGENT_MODEL|MODEL_ID|modelId)\s*[:=]\s*['"]?composer-2\.5-fast\b|['"]model['"]\s*:\s*['"]composer-2\.5-fast['"]|composer-2\.5-fast['"]\s*[,}]/i;

/**
 * @param {string} repoRoot
 * @returns {{ ok: boolean, violations: Array<{ file: string, line: number, text: string }> }}
 */
function scanRepoForForbiddenFastModelId(repoRoot = path.join(__dirname, '..', '..')) {
  const violations = [];

  function walk(relDir) {
    const abs = path.join(repoRoot, relDir);
    if (!fs.existsSync(abs)) return;
    for (const name of fs.readdirSync(abs)) {
      if (name === 'node_modules' || name === '.git') continue;
      const rel = path.posix.join(relDir.split(path.sep).join('/'), name);
      const full = path.join(repoRoot, rel);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        walk(rel);
        continue;
      }
      const ext = path.extname(name);
      if (!SCAN_EXTENSIONS.has(ext)) continue;
      const relPosix = rel.split(path.sep).join('/');
      if (FAST_ID_MENTION_ALLOWLIST.has(relPosix)) continue;
      const text = fs.readFileSync(full, 'utf8');
      const lines = text.split('\n');
      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        if (FAST_ID_CONFIG_LINE.test(line)) {
          violations.push({ file: relPosix, line: index + 1, text: trimmed });
        }
      });
    }
  }

  for (const root of SCAN_ROOTS) {
    walk(root);
  }

  return { ok: violations.length === 0, violations };
}

/**
 * True when API/dashboard model metadata indicates the fast Composer SKU.
 * @param {Record<string, unknown>} modelHints
 */
function modelHintsIndicateFastSku(modelHints) {
  if (!modelHints || typeof modelHints !== 'object') return false;
  for (const value of Object.values(modelHints)) {
    const s = String(value);
    if (FAST_MODEL_PATTERN.test(s)) return true;
    if (FAST_DISPLAY_IN_RUN.test(s)) return true;
  }
  return false;
}

/**
 * @param {string} modelId
 * @returns {string}
 */
function assertLaunchModelAllowed(modelId) {
  assertImplementationModelNotFast(modelId);
  return modelId;
}

module.exports = {
  FAST_ID_MENTION_ALLOWLIST,
  scanRepoForForbiddenFastModelId,
  modelHintsIndicateFastSku,
  assertLaunchModelAllowed,
};