'use strict';

/**
 * Authoritative pipeline v2 mode/scope for delivery guards. Repo Actions variables (when read
 * successfully) define mode and soak scope; local env must not downgrade, upgrade, or diverge.
 */

const { pipelineV2Mode, pipelineV2ScopeLabel } = require('../../.github/scripts/pipeline-v2-owner');
const { resolvePipelineMode } = require('../issue_pipeline_v2_mode');
const { resolveConfiguredScopeLabel } = require('./ensure_pipeline_v2_scope');

/**
 * @typedef {'live-v2'|'confirmed-dry-run'|'pending-enrollment'|'confirmed-legacy'|'unknown'} OwnershipHint
 */

/**
 * @param {{ env?: object, authoritativeMode: string|null, authoritativeModeReadable: boolean, scopeLabel: string|null, scopeReadable: boolean, issueLabels?: string[], explicitV2Session?: boolean }} input
 * @returns {{ ownership: OwnershipHint, mode: 'on'|'dry-run'|'off'|null, scopeLabel: string, reason?: string }}
 */
function resolveOwnershipFromConfig(input) {
  const env = input.env || process.env;
  const labels = input.issueLabels || [];
  const explicitV2Session = Boolean(input.explicitV2Session);

  if (!input.authoritativeModeReadable) {
    return { ownership: 'unknown', mode: null, scopeLabel: '', reason: 'config-unreadable' };
  }

  const mode = resolvePipelineMode(input.authoritativeMode ?? 'off');

  if (mode === 'off') {
    return { ownership: 'confirmed-legacy', mode: 'off', scopeLabel: '' };
  }
  if (mode === 'dry-run') {
    return { ownership: 'confirmed-dry-run', mode: 'dry-run', scopeLabel: '' };
  }

  if (!input.scopeReadable) {
    return { ownership: 'unknown', mode: 'on', scopeLabel: '', reason: 'scope-unreadable' };
  }
  const scope =
    input.scopeReadable !== false
      ? input.scopeLabel != null
        ? String(input.scopeLabel).trim()
        : ''
      : pipelineV2ScopeLabel(env);
  if (scope && !labels.includes(scope)) {
    if (explicitV2Session) {
      return { ownership: 'pending-enrollment', mode: 'on', scopeLabel: scope, reason: 'pending-enrollment' };
    }
    // Without `go`, the engine still finishes delivery; only launches stay dry-run.
    return { ownership: 'live-v2', mode: 'on', scopeLabel: scope, reason: 'no-go-launch-only' };
  }
  return { ownership: 'live-v2', mode: 'on', scopeLabel: scope };
}

/**
 * @param {{ env?: object, fetchVariable?: (name: string) => Promise<string> }} [args]
 */
async function readAuthoritativePipelineConfig({ env = process.env, fetchVariable } = {}) {
  let authoritativeMode = null;
  let authoritativeModeReadable = false;
  let scopeLabel = null;
  let scopeReadable = false;

  if (fetchVariable) {
    try {
      const raw = await fetchVariable('ISSUE_PIPELINE_V2');
      authoritativeMode = raw != null ? String(raw) : '';
      authoritativeModeReadable = true;
    } catch {
      authoritativeModeReadable = false;
    }
    try {
      scopeLabel = await resolveConfiguredScopeLabel({ env, fetchVariable, repoAuthoritative: true });
      scopeReadable = true;
    } catch {
      scopeReadable = false;
    }
  } else {
    const fromEnv = env.ISSUE_PIPELINE_V2;
    if (fromEnv !== undefined && String(fromEnv).trim() !== '') {
      authoritativeMode = String(fromEnv);
      authoritativeModeReadable = true;
    } else {
      authoritativeModeReadable = false;
    }
    scopeLabel = pipelineV2ScopeLabel(env);
    scopeReadable = true;
  }

  return {
    authoritativeMode,
    authoritativeModeReadable,
    scopeLabel,
    scopeReadable,
    effectiveMode: authoritativeModeReadable ? pipelineV2Mode({ ISSUE_PIPELINE_V2: authoritativeMode }) : null,
  };
}

module.exports = {
  readAuthoritativePipelineConfig,
  resolveOwnershipFromConfig,
};