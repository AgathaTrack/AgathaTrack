'use strict';

const fs = require('fs');
const path = require('path');

const {
  FAST_MODEL_PATTERN,
  IMPLEMENTATION_MODEL,
  assertImplementationModelNotFast,
  composerFastPinRequested,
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
  '.github/scripts/launch-cursor-agent.test.js',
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

const ABORT_FETCH_TIMEOUT_MS = 30_000;

/**
 * @param {Record<string, unknown>} agentHints
 * @param {Record<string, unknown>} runHints
 * @returns {{ state: 'pending' | 'ok' | 'fast' | 'reject', value?: string }}
 */
function modelHintsCompatibleWithComposerPin(hints) {
  if (!hints || typeof hints !== 'object') {
    return true;
  }
  const originals = originalModelNameHintValues(hints);
  if (originals.length > 0) {
    return originals.every((value) => value === IMPLEMENTATION_MODEL);
  }
  const entries = Object.entries(hints);
  if (entries.length === 0) {
    return true;
  }
  return entries.every(([, value]) => String(value) === IMPLEMENTATION_MODEL);
}

function pinGetRequestsSucceeded(report) {
  return Boolean(report?.requests?.agent?.ok && report?.requests?.run?.ok);
}

function evaluateLaunchSkuFromAgentAndRunHints(agentHints, runHints) {
  if (modelHintsIndicateFastSku(agentHints) || modelHintsIndicateFastSku(runHints)) {
    return { state: 'fast' };
  }
  const values = [
    ...originalModelNameHintValues(agentHints),
    ...originalModelNameHintValues(runHints),
  ];
  if (values.length === 0) {
    return { state: 'pending' };
  }
  const unexpected = values.find((value) => value !== IMPLEMENTATION_MODEL);
  if (unexpected) {
    return { state: 'reject', value: unexpected };
  }
  return { state: 'ok' };
}

/**
 * Stop a POST that failed the fast guard so it does not keep billing (cancel run, delete agent).
 * @param {{ apiKey: string, agentId: string, runId?: string, fetchFn?: typeof fetch, reason: string }} params
 * @returns {Promise<{ ok: boolean, skipped?: boolean }>}
 */
async function abortLaunchedCursorAgent({ apiKey, agentId, runId, fetchFn, reason }) {
  if (!apiKey || !agentId) {
    return { ok: false, skipped: true };
  }
  if (!fetchFn) {
    console.error(
      JSON.stringify({
        event: 'cursor_launch_abort_skipped',
        agent: agentId,
        run: runId ?? null,
        reason: 'missing fetchFn',
      }),
    );
    return { ok: false, skipped: true };
  }
  const headers = { Authorization: `Bearer ${apiKey}` };
  const signal = AbortSignal.timeout(ABORT_FETCH_TIMEOUT_MS);
  try {
    if (runId) {
      const cancelRes = await fetchFn(`${CURSOR_API_BASE}/v1/agents/${agentId}/runs/${runId}/cancel`, {
        method: 'POST',
        headers,
        signal,
      });
      if (!cancelRes.ok) {
        const body = typeof cancelRes.text === 'function' ? await cancelRes.text() : '';
        if (cancelRes.status === 409 && /run_not_cancellable|already finished/i.test(body)) {
          console.log(
            JSON.stringify({
              event: 'cursor_launch_abort_skip_cancel',
              agent: agentId,
              run: runId,
              reason: 'run already finished',
            }),
          );
        } else {
          throw new Error(`cancel ${cancelRes.status}: ${body.slice(0, 200)}`);
        }
      }
    }
    const deleteRes = await fetchFn(`${CURSOR_API_BASE}/v1/agents/${agentId}`, {
      method: 'DELETE',
      headers,
      signal,
    });
    if (!deleteRes.ok) {
      const body = typeof deleteRes.text === 'function' ? await deleteRes.text() : '';
      throw new Error(`delete ${deleteRes.status}: ${body.slice(0, 200)}`);
    }
    console.log(JSON.stringify({ event: 'cursor_launch_aborted', agent: agentId, run: runId ?? null, reason }));
    return { ok: true };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'cursor_launch_abort_failed',
        agent: agentId,
        run: runId ?? null,
        error: String(error?.message || error),
      }),
    );
    return { ok: false };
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

/** True when the launch explicitly requested a model id that is not a Composer model. */
function isNonComposerModelSelection(modelSelection) {
  const id = modelSelection && typeof modelSelection.id === 'string' ? modelSelection.id.trim() : '';
  return id.length > 0 && !/^composer-/i.test(id);
}

/**
 * Fail closed when Cursor serves composer-2.5-fast after POST /v1/agents (pawpet-engine / pipeline launches).
 * Set CURSOR_LAUNCH_FAIL_ON_FAST=false only for local probes.
 * @param {{ apiKey: string, launched: object, fetchFn?: typeof fetch, launcher: string, modelSelection?: object }} params
 */
async function assertCursorLaunchServedNotFast({ apiKey, launched, fetchFn, launcher, modelSelection }) {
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
      throw new Error(
        `refusing Cursor launch (${launcher}): cannot verify served model — missing apiKey, agent id, or run id after POST /v1/agents`,
      );
    }
    if (isNonComposerModelSelection(modelSelection)) {
      // The GET guard exists for the composer-2.5 vs composer-2.5-fast billing trap (AEC-D-008..012). A
      // non-Composer pipeline model (cursor-b) has no fast variant to resolve to and the GET responses expose
      // no model fields, so polling can never succeed. Keep the explicit fast-id ban and the POST check above.
      assertImplementationModelNotFast(modelSelection.id);
      console.log(
        JSON.stringify({
          event: 'cursor_launch_model_verify_skipped',
          launcher,
          agent: agentId,
          run: runId,
          model: modelSelection.id,
          note: 'non-Composer model: GET originalModelName guard is Composer-fast specific (AEC-D-016)',
        }),
      );
      return;
    }
    const client = fetchFn ?? fetch;
    const { attempts, delayMs } = launchAuditRetryConfig();
    let lastReport = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const report = await auditCursorLaunchModel({ apiKey, agentId, runId, fetchFn: client });
      lastReport = report;
      const sku = evaluateLaunchSkuFromAgentAndRunHints(report.agentHints, report.runHints);
      if (sku.state === 'fast') {
        throw new Error(
          `refusing Cursor launch (${launcher}): served model is composer-2.5-fast for agent ${agentId} — pipeline launch aborted`,
        );
      }
      if (sku.state === 'reject') {
        throw new Error(
          `refusing Cursor launch (${launcher}): originalModelName is ${sku.value} (expected ${IMPLEMENTATION_MODEL}) for agent ${agentId}`,
        );
      }
      if (sku.state === 'ok') {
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
      if (attempt < attempts) {
        await sleep(delayMs);
      }
    }
    if (
      composerFastPinRequested(modelSelection) &&
      !modelHintsIndicateFastSku(responseHints) &&
      lastReport &&
      pinGetRequestsSucceeded(lastReport) &&
      !modelHintsIndicateFastSku(lastReport.agentHints) &&
      !modelHintsIndicateFastSku(lastReport.runHints) &&
      modelHintsCompatibleWithComposerPin(lastReport.modelHints)
    ) {
      console.log(
        JSON.stringify({
          event: 'cursor_launch_model_verified_pin',
          launcher,
          agent: agentId,
          run: runId,
          attempts,
          note:
            'GET never exposed originalModelName; accepted because POST pinned fast=false for composer-2.5 (pr-review-cost-efficiency.md)',
          requests: lastReport?.requests || null,
        }),
      );
      return;
    }
    throw new Error(
      `refusing Cursor launch (${launcher}): could not verify non-fast served model for agent ${agentId} after ${attempts} GET attempt(s) (last keys: ${JSON.stringify(lastReport?.requests || {})}) — fail closed; originalModelName may be delayed on the API — see pr-review-cost-efficiency.md`,
    );
  } catch (error) {
    const client = fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
    if (apiKey && agentId) {
      const abort = await abortLaunchedCursorAgent({
        apiKey,
        agentId,
        runId,
        fetchFn: client,
        reason: String(error?.message || error),
      });
      if (abort.ok === false && !abort.skipped) {
        throw new Error(
          `${String(error?.message || error)}; cursor launch cleanup failed for agent ${agentId}`,
        );
      }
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
  modelHintsCompatibleWithComposerPin,
  pinGetRequestsSucceeded,
  evaluateLaunchSkuFromAgentAndRunHints,
  abortLaunchedCursorAgent,
  assertLaunchModelAllowed,
  assertCursorLaunchServedNotFast,
  launchAuditRetryConfig,
};