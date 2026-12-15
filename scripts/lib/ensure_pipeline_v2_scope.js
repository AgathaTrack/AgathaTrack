'use strict';

/**
 * Enroll an issue in live pipeline v2 when `ISSUE_PIPELINE_V2_LABEL` scopes writes.
 * Mirrors `v2Owns` / tick `inScope` in `issue_pipeline_v2.js`.
 */

const { labelNames, pipelineV2ScopeLabel } = require('../../.github/scripts/pipeline-v2-owner');

/**
 * @param {{ labels?: string[]|object, env?: object }} args
 * @returns {{ action: 'skip'|'noop'|'add', scopeLabel?: string, reason?: string }}
 */
function planEnsurePipelineV2Scope({ labels, env = process.env } = {}) {
  const scopeLabel = pipelineV2ScopeLabel(env);
  if (!scopeLabel) {
    return { action: 'skip', reason: 'no_scope_label_configured' };
  }
  const names = labelNames(labels);
  if (names.includes(scopeLabel)) {
    return { action: 'noop', scopeLabel, reason: 'already_labeled' };
  }
  return { action: 'add', scopeLabel };
}

/**
 * Resolve soak scope: `ISSUE_PIPELINE_V2_LABEL` env, else `fetchVariable(name)`.
 * When `repoAuthoritative` is set (delivery guard repo reads), the repo variable wins and local env
 * cannot diverge.
 * @param {{ env?: object, fetchVariable?: (name: string) => Promise<string>, repoAuthoritative?: boolean }} [args]
 */
async function resolveConfiguredScopeLabel({
  env = process.env,
  fetchVariable,
  repoAuthoritative = false,
} = {}) {
  const fromEnv = pipelineV2ScopeLabel(env);
  if (fetchVariable) {
    if (!repoAuthoritative && fromEnv) {
      return fromEnv;
    }
    const value = await fetchVariable('ISSUE_PIPELINE_V2_LABEL');
    return String(value || '').trim();
  }
  return fromEnv || '';
}

module.exports = {
  planEnsurePipelineV2Scope,
  resolveConfiguredScopeLabel,
};