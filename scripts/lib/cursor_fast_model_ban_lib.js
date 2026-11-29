'use strict';

const fs = require('fs');
const path = require('path');

const {
  FAST_MODEL_PATTERN,
  IMPLEMENTATION_MODEL,
  assertImplementationModelNotFast,
} = require('./cursor_implementation_model');

const CURSOR_API_BASE = 'https://api.cursor.com';
const { collectModelHints, auditCursorLaunchModel } = require('./cursor_launch_model_audit_lib');

/** Paths may mention composer-2.5-fast only when documenting the ban or testing refusal. */
const FAST_ID_MENTION_ALLOWLIST = new Set([
  'docs/agent-efficiency/pr-review-cost-efficiency.md',
  'scripts/lib/cursor_implementation_model.js',
  'scripts/lib/cursor_implementation_model.test.js',
  'scripts/lib/cursor_launch_model_audit_lib.js',
  'scripts/lib/cursor_launch_model_audit_lib.test.js',
  'scripts/lib/cursor_fast_model_ban_lib.js',
  'scripts/check_cursor_fast_model_ban.test.js',
  'scripts/cursor_launch_model_audit.test.js',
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
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const name = entry.name;
      if (name === 'node_modules' || name === '.git') continue;
      const rel = path.posix.join(relDir.split(path.sep).join('/'), name);
      const full = path.join(repoRoot, rel);
      if (entry.isDirectory()) {
        walk(rel);
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const ext = path.extname(name);
      if (!SCAN_EXTENSIONS.has(ext)) continue;
      const relPosix = rel.split(path.sep).join('/');
      if (FAST_ID_MENTION_ALLOWLIST.has(relPosix)) continue;
      let text;
      try {
        text = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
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

/** Billed SKU on GET; `modelName` alone can disagree with dashboard usage (AEC-D-010). */
const ORIGINAL_MODEL_NAME_HINT_KEY = /(?:^|\.)(?:originalModelName|original_model_name)$/i;

/**
 * @param {Record<string, unknown>} modelHints
 * @returns {string[]}
 */
function originalModelNameHintValues(modelHints) {
  if (!modelHints || typeof modelHints !== 'object') return [];
  return Object.entries(modelHints)
    .filter(([key]) => ORIGINAL_MODEL_NAME_HINT_KEY.test(key))
    .map(([, value]) => String(value));
}

/**
 * @param {Record<string, unknown>} modelHints
 */
function authoritativeLaunchModelMetadataPresent(modelHints) {
  return originalModelNameHintValues(modelHints).length > 0;
}

/**
 * @param {Record<string, unknown>} modelHints
 */
function originalModelNameConfirmsImplementationSku(modelHints) {
  const values = originalModelNameHintValues(modelHints);
  if (values.length === 0) return false;
  return values.every((value) => value === IMPLEMENTATION_MODEL);
}

/**
 * Stop a POST that failed the fast guard so it does not keep billing (cancel run, delete agent).
 * @param {{ apiKey: string, agentId: string, runId?: string, fetchFn?: typeof fetch, reason: string }} params
 */
async function abortLaunchedCursorAgent({ apiKey, agentId, runId, fetchFn = fetch, reason }) {
  if (!apiKey || !agentId) {
    return;
  }
  const headers = { Authorization: `Bearer ${apiKey}` };
  try {
    if (runId) {
      await fetchFn(`${CURSOR_API_BASE}/v1/agents/${agentId}/runs/${runId}/cancel`, {
        method: 'POST',
        headers,
      }).catch(() => {});
    }
    await fetchFn(`${CURSOR_API_BASE}/v1/agents/${agentId}`, { method: 'DELETE', headers });
    console.log(JSON.stringify({ event: 'cursor_launch_aborted', agent: agentId, run: runId ?? null, reason }));
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cursor_launch_abort_failed',
        agent: agentId,
        run: runId ?? null,
        error: String(error?.message || error),
      }),
    );
  }
}

/**
 * @param {string} modelId
 * @returns {string}
 */
function assertLaunchModelAllowed(modelId) {
  assertImplementationModelNotFast(modelId);
  return modelId;
}

const DEFAULT_LAUNCH_AUDIT_ATTEMPTS = 20;
const DEFAULT_LAUNCH_AUDIT_DELAY_MS = 2000;

function launchAuditRetryConfig() {
  const attempts = Number(process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS);
  const delayMs = Number(process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS);
  return {
    attempts:
      Number.isInteger(attempts) && attempts > 0 ? attempts : DEFAULT_LAUNCH_AUDIT_ATTEMPTS,
    delayMs: Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : DEFAULT_LAUNCH_AUDIT_DELAY_MS,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fail closed when Cursor serves composer-2.5-fast after POST /v1/agents (pawpet-engine / pipeline launches).
 * Set CURSOR_LAUNCH_FAIL_ON_FAST=false only for local probes.
 * @param {{ apiKey: string, launched: object, fetchFn?: typeof fetch, launcher: string }} params
 */
async function assertCursorLaunchServedNotFast({ apiKey, launched, fetchFn, launcher }) {
  if (process.env.CURSOR_LAUNCH_FAIL_ON_FAST === 'false') {
    return;
  }
  const agentId = launched?.agent?.id;
  const runId = launched?.run?.id;
  try {
    const responseHints = collectModelHints(launched);
    if (modelHintsIndicateFastSku(responseHints)) {
      throw new Error(
        `refusing Cursor launch (${launcher}): POST /v1/agents response indicates fast Composer SKU — see pr-review-cost-efficiency.md`,
      );
    }
    if (!apiKey || !agentId || !runId) {
      return;
    }
    const { attempts, delayMs } = launchAuditRetryConfig();
    let lastReport = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const report = await auditCursorLaunchModel({ apiKey, agentId, runId, fetchFn });
      lastReport = report;
      if (modelHintsIndicateFastSku(report.modelHints)) {
        throw new Error(
          `refusing Cursor launch (${launcher}): served model is composer-2.5-fast for agent ${agentId} — pipeline launch aborted`,
        );
      }
      if (originalModelNameConfirmsImplementationSku(report.modelHints)) {
        console.log(
          JSON.stringify({
            event: 'cursor_launch_model_verified',
            launcher,
            agent: agentId,
            run: runId,
            attempt,
            modelHints: report.modelHints,
          }),
        );
        return;
      }
      const originalValues = originalModelNameHintValues(report.modelHints);
      if (originalValues.length > 0) {
        throw new Error(
          `refusing Cursor launch (${launcher}): originalModelName is ${originalValues.join(', ')} (expected ${IMPLEMENTATION_MODEL}) for agent ${agentId}`,
        );
      }
      if (attempt < attempts) {
        await sleep(delayMs);
      }
    }
    throw new Error(
      `refusing Cursor launch (${launcher}): could not verify non-fast served model for agent ${agentId} after ${attempts} GET attempt(s) (last keys: ${JSON.stringify(lastReport?.requests || {})}) — fail closed; originalModelName may be delayed on the API — see pr-review-cost-efficiency.md`,
    );
  } catch (error) {
    if (apiKey && agentId) {
      await abortLaunchedCursorAgent({
        apiKey,
        agentId,
        runId,
        fetchFn,
        reason: String(error?.message || error),
      });
    }
    throw error;
  }
}

module.exports = {
  FAST_ID_MENTION_ALLOWLIST,
  scanRepoForForbiddenFastModelId,
  modelHintsIndicateFastSku,
  authoritativeLaunchModelMetadataPresent,
  originalModelNameConfirmsImplementationSku,
  abortLaunchedCursorAgent,
  assertLaunchModelAllowed,
  assertCursorLaunchServedNotFast,
  launchAuditRetryConfig,
};