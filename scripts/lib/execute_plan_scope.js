'use strict';

/**
 * Execute-plan v2 scope matcher (pure, no I/O).
 * Spec: docs/agent-efficiency/plans/execute-plan-v2/work-packages-runtime.md §WP2;
 * reference: docs/agent-efficiency/execute-plan-schema.md §v2 scope check.
 */

const { globToRegExp } = require('./execute_plan_schema');
const { isForbiddenPath } = require('../../.github/scripts/agent-safety-lib');

/** Paths no plan PR may change (rule 3b). No brace expansion: one glob per entry. */
const PROTECTED_PATHS = Object.freeze([
  'scripts/execute_plan_runtime.js',
  'scripts/execute_plan_runtime.test.js',
  'scripts/lib/execute_plan_*',
  'scripts/validate_execute_plan_snapshot.js',
  'scripts/test/execute_plan_*',
  'scripts/test/helpers/execute_plan_*',
  'scripts/test/fixtures/execute-plan-v2/**',
  'scripts/pre-push.sh',
  'scripts/pre-push-changed.sh',
  '.github/**',
  '.cursor/rules/**',
  '.cursor/skills/**',
  '.cursor/hooks.json',
  '.claude/**',
  'AGENTS.md',
  'CLAUDE.md',
  '.agents/plans/**',
  'docs/agent-efficiency/plans/execute-plan-v2.md',
  'docs/agent-efficiency/plans/execute-plan-v2/**',
]);

/** Generated and barrel files any plan PR may carry, up to COMPANION_CAP (rule 3g). */
const FIXED_COMPANIONS = Object.freeze([
  '**/generated/**',
  '**/*.g.dart',
  '**/*.freezed.dart',
  'flutter_app/lib/l10n/*.arb',
  'docs/architecture/openapi/*.json',
  'flutter_app/lib/features/*/*.dart',
]);

/** Web bundle ratchet: a companion only for plans with a phase scoped under flutter_app/ (rule 3g). */
const BUNDLE_BUDGET_FILE = 'scripts/ci/web-bundle-budget.json';

/** Exception codes a phase may list in allowed_exceptions (rule 3f). */
const EXCEPTION_GLOBS = Object.freeze({
  tests: Object.freeze([
    '**/test/**',
    '**/*.test.js',
    '**/*.test.mjs',
    '**/*.test.ts',
    '**/*_test.dart',
    'e2e/**/*.spec.ts',
  ]),
  docs: Object.freeze(['docs/**', '**/*.md']),
});

const COMPANION_CAP = 30;
const BUNDLE_NUMERIC_KEYS = ['maxMainDartJsBytes', 'maxTotalBytes'];
const BUNDLE_MAX_INCREASE = 0.015;

/**
 * @returns {string|null} violation message, or null when the ratchet passes
 */
function validateBundleBudgetRatchet(baseText, headText) {
  let base;
  let head;
  try {
    base = JSON.parse(baseText);
    head = JSON.parse(headText);
  } catch {
    return 'web-bundle-budget.json must be valid JSON';
  }
  const headKeys = Object.keys(head);
  const allowedExtra = new Set(['version', 'description']);
  if (headKeys.some((k) => !BUNDLE_NUMERIC_KEYS.includes(k) && !allowedExtra.has(k))) {
    return 'only maxMainDartJsBytes, maxTotalBytes, version, and description may appear in web-bundle-budget.json';
  }
  for (const key of BUNDLE_NUMERIC_KEYS) {
    if (!(key in head) || !(key in base)) return `${key} must be present`;
    if (!Number.isFinite(head[key]) || !Number.isFinite(base[key])) return `${key} must be a finite number`;
    if (head[key] < base[key]) return `${key} may only increase`;
    const cap = Math.ceil(base[key] * (1 + BUNDLE_MAX_INCREASE));
    if (head[key] > cap) return `${key} increase exceeds 1.5% (${base[key]} → ${head[key]}, cap ${cap})`;
  }
  return null;
}

/** Most serious first (rule 4). */
const VIOLATION_PRIORITY = ['drift', 'protected', 'forbidden', 'unclassified', 'companion-cap'];

const regexCache = new Map();

function matchesAny(file, globs) {
  for (const glob of globs) {
    let re = regexCache.get(glob);
    if (!re) {
      re = globToRegExp(glob);
      regexCache.set(glob, re);
    }
    if (re.test(file)) return true;
  }
  return false;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SUPPORT_HEAD_RE = /^cursor\/([a-z0-9][a-z0-9-]{2,48})-support-(\d+)-(\d+)$/;
const UNBLOCKS_LINE_RE = /^Unblocks:\s*plan\s+([a-z0-9][a-z0-9-]{2,48})\s+phase\s+(\d+)\s*$/;

/** @returns {{ planId: string, phaseId: string, sequence: string }|null} */
function parseSupportHeadRef(headRef) {
  const m = SUPPORT_HEAD_RE.exec(String(headRef || ''));
  if (!m) return null;
  return { planId: m[1], phaseId: m[2], sequence: m[3] };
}

/** @returns {{ ok: true, planId: string, phaseId: string }|{ ok: false, reason: 'missing'|'duplicate'|'invalid' }} */
function parseUnblocksFromBody(body) {
  let found = null;
  for (const rawLine of String(body || '').split('\n')) {
    const line = rawLine.replace(/\s+$/, '');
    if (!/^Unblocks:/.test(line.trimStart())) continue;
    const m = UNBLOCKS_LINE_RE.exec(line.trim());
    if (!m) return { ok: false, reason: 'invalid' };
    const entry = { planId: m[1], phaseId: m[2] };
    if (found) return { ok: false, reason: 'duplicate' };
    found = entry;
  }
  if (!found) return { ok: false, reason: 'missing' };
  return { ok: true, planId: found.planId, phaseId: found.phaseId };
}

/**
 * @returns {string|null} human-readable failure, or null when the support PR is linked correctly
 */
function validateSupportLinkage({ body, snapshot, headRef, phaseId }) {
  const head = parseSupportHeadRef(headRef);
  if (!head) return 'head ref is not a support branch';
  if (!snapshot || snapshot.plan_id !== head.planId) return `branch plan id ${head.planId} does not match snapshot`;
  if (String(phaseId) !== head.phaseId) return `branch phase ${head.phaseId} does not match category`;
  const phases = Array.isArray(snapshot.phases) ? snapshot.phases : [];
  if (!phases.some((p) => String(p.id) === String(head.phaseId))) return `phase ${head.phaseId} is not in the approved snapshot`;
  const parsed = parseUnblocksFromBody(body);
  if (!parsed.ok) {
    if (parsed.reason === 'missing') return 'PR body must contain exactly one Unblocks: plan <id> phase <n> line';
    if (parsed.reason === 'invalid') return 'PR body has an invalid Unblocks: line';
    return 'PR body must not contain multiple Unblocks: lines';
  }
  if (parsed.planId !== snapshot.plan_id) return `Unblocks plan ${parsed.planId} does not match snapshot`;
  if (String(parsed.phaseId) !== String(head.phaseId)) return `Unblocks phase ${parsed.phaseId} does not match branch phase ${head.phaseId}`;
  return null;
}

/**
 * @returns {{ category: 'phase'|'sync'|'sync-resolve'|'release'|'remedial'|'support'|'unsupported'|null, phaseId: string|null }}
 */
function categorizePull({ head_ref, base_ref }, snapshot) {
  const none = { category: null, phaseId: null };
  if (!snapshot || typeof snapshot.plan_id !== 'string') return none;
  const integration = snapshot.integration_branch;
  if (typeof integration !== 'string' || integration === '') return none;
  const id = escapeRegExp(snapshot.plan_id);

  if (base_ref === integration) {
    const phase = new RegExp(`^cursor/${id}-p(\\d+)$`).exec(head_ref);
    if (phase) return { category: 'phase', phaseId: phase[1] };
    if (head_ref === 'main') return { category: 'sync', phaseId: null };
    if (new RegExp(`^cursor/${id}-sync-\\d+$`).test(head_ref)) {
      return { category: 'sync-resolve', phaseId: null };
    }
    const support = new RegExp(`^cursor/${id}-support-(\\d+)-\\d+$`).exec(head_ref);
    if (support) return { category: 'support', phaseId: support[1] };
    return { category: 'unsupported', phaseId: null };
  }
  if (base_ref === 'main') {
    if (head_ref === integration) return { category: 'release', phaseId: null };
    if (new RegExp(`^cursor/${id}-remedial-\\d+$`).test(head_ref)) {
      return { category: 'remedial', phaseId: null };
    }
  }
  return none;
}

/**
 * Phases whose rules apply: the PR's own phase for `phase` (none if the id is unknown,
 * so every file ends unclassified), every phase otherwise.
 */
function scopePhases(snapshot, category, phaseId) {
  const phases = Array.isArray(snapshot && snapshot.phases) ? snapshot.phases : [];
  if (category === 'phase' || category === 'support') return phases.filter((p) => String(p.id) === String(phaseId));
  return phases;
}

function collect(phases, key) {
  const out = [];
  for (const p of phases) {
    if (Array.isArray(p[key])) out.push(...p[key]);
  }
  return out;
}

function ownPlanFiles(snapshot) {
  const id = snapshot && snapshot.plan_id;
  return [`.agents/plans/${id}.md`, `.agents/plans/${id}.snapshot.json`];
}

/**
 * Rules 3a–3h for one file, before the companion cap and the own-plan-file verification.
 * `gateMode` 'report-only' classifies a sensitive path like any other file, so the plan's own rules still apply.
 * @returns {{ file, verdict: 'own-plan-file'|'protected'|'forbidden'|'allowed'|'exception:tests'|'exception:docs'|'companion'|'unclassified' }}
 */
function classifyPath(file, { snapshot, category, phaseId, gateMode = 'enforce' }) {
  const verdict = (v) => ({ file, verdict: v });
  if (ownPlanFiles(snapshot).includes(file)) return verdict('own-plan-file');
  if (matchesAny(file, PROTECTED_PATHS)) return verdict('protected');
  const phases = scopePhases(snapshot, category, phaseId);
  if (gateMode === 'enforce' && isForbiddenPath(file)) {
    for (const p of phases) {
      const sensitive = p.approved_sensitive_paths || [];
      if (!sensitive.length || !matchesAny(file, sensitive)) continue;
      if (matchesAny(file, p.forbidden_paths || [])) continue;
      if (!matchesAny(file, p.allowed_paths || [])) continue;
      return verdict('allowed');
    }
    return verdict('forbidden');
  }

  const allowed = collect(phases, 'allowed_paths');
  if (category === 'remedial') allowed.push('e2e/**');
  const forbidden = collect(phases, 'forbidden_paths');

  // Phase PRs: that phase's forbidden_paths beat its allowed_paths. Release / remedial /
  // sync-resolve: union of allowed_paths from every phase wins over another phase's ban
  // (e.g. phase 1 adds a migration, phase 2 forbids migrations — release must still pass).
  if (category === 'phase' || category === 'support') {
    if (matchesAny(file, forbidden)) return verdict('forbidden');
    if (matchesAny(file, allowed)) return verdict('allowed');
  } else if (matchesAny(file, allowed)) {
    return verdict('allowed');
  }

  const exceptions = new Set(collect(phases, 'allowed_exceptions'));
  if (category === 'remedial') exceptions.add('tests');
  for (const code of Object.keys(EXCEPTION_GLOBS)) {
    if (exceptions.has(code) && matchesAny(file, EXCEPTION_GLOBS[code])) {
      return verdict(`exception:${code}`);
    }
  }

  const companions = [...collect(phases, 'companions'), ...FIXED_COMPANIONS];
  if (collect(phases, 'allowed_paths').some((g) => g.startsWith('flutter_app/'))) companions.push(BUNDLE_BUDGET_FILE);
  if (matchesAny(file, companions)) return verdict('companion');

  if (category !== 'phase' && matchesAny(file, forbidden)) return verdict('forbidden');
  return verdict('unclassified');
}

function titleFor(violations) {
  const present = new Set(violations.map((v) => v.reason));
  return VIOLATION_PRIORITY.find((r) => present.has(r)) || 'ok';
}

function isAdvisoryUnclassifiedFile(file) {
  if (matchesAny(file, PROTECTED_PATHS)) return false;
  if (isForbiddenPath(file)) return false;
  if (file.startsWith('.github/')) return false;
  return true;
}

/**
 * @param {{ files: string[], snapshot, category, phaseId, ownPlanFilesVerified: boolean, stopped: { stopped: boolean, reason: string|null }, unchangedOnMain, scopeAckReview?: object|null, gateMode?: 'report-only'|'enforce' }} args
 * @returns {{ conclusion: 'success'|'failure', title: string, violations: {file:string, reason:string}[], companionsUsed: string[], advisorySensitive?: string[], advisoryUnclassified?: string[], ownerApprovedForbidden?: string[], scopeAckReviewId?: number }}
 */
function evaluateDiff({
  files, snapshot, category, phaseId, ownPlanFilesVerified, stopped, unchangedOnMain, scopeAckReview, gateMode = 'enforce',
}) {
  if (stopped && stopped.stopped && category !== 'sync-resolve' && category !== 'remedial' && category !== 'support') {
    return { conclusion: 'failure', title: 'plan-stopped', violations: [], companionsUsed: [] };
  }
  if (category == null || category === 'sync') {
    return { conclusion: 'success', title: 'ok', violations: [], companionsUsed: [] };
  }
  if (category === 'unsupported') {
    return { conclusion: 'failure', title: 'unsupported', violations: [], companionsUsed: [] };
  }

  const skip = unchangedOnMain || new Set();
  const violations = [];
  const companionsUsed = [];
  const ownerApprovedForbidden = [];
  const scopeAckActive = Boolean(scopeAckReview);
  // An owner review stays optional: when given, it still clears sensitive paths outside the phase scope.
  const pathMode = scopeAckActive ? 'enforce' : gateMode;

  if (category === 'release') {
    for (const file of files || []) {
      if (skip.has(file)) continue;
      if (ownPlanFiles(snapshot).includes(file)) {
        if (!ownPlanFilesVerified) violations.push({ file, reason: 'drift' });
      } else if (matchesAny(file, PROTECTED_PATHS)) {
        violations.push({ file, reason: 'protected' });
      }
    }
    return {
      conclusion: violations.length > 0 ? 'failure' : 'success',
      title: titleFor(violations),
      violations,
      companionsUsed,
    };
  }

  for (const file of files || []) {
    if (skip.has(file)) continue;
    const { verdict } = classifyPath(file, { snapshot, category, phaseId, gateMode: pathMode });
    if (verdict === 'own-plan-file') {
      if (!(category === 'release' && ownPlanFilesVerified === true)) {
        violations.push({ file, reason: 'drift' });
      }
    } else if (verdict === 'companion') {
      if (companionsUsed.length < COMPANION_CAP) companionsUsed.push(file);
      else violations.push({ file, reason: 'companion-cap' });
    } else if (verdict === 'protected' || verdict === 'forbidden' || verdict === 'unclassified') {
      if (verdict === 'forbidden' && scopeAckActive) {
        ownerApprovedForbidden.push(file);
        continue;
      }
      violations.push({ file, reason: verdict });
    }
  }

  const advisorySensitive = pathMode === 'enforce'
    ? []
    : (files || []).filter((file) => !skip.has(file) && isForbiddenPath(file));

  let advisoryUnclassified = [];
  if (category === 'phase' && violations.length > 0 && violations.every((v) => v.reason === 'unclassified')) {
    const filesU = violations.map((v) => v.file);
    if (filesU.length <= 10 && filesU.every(isAdvisoryUnclassifiedFile)) {
      advisoryUnclassified = filesU;
      violations.length = 0;
    }
  }

  return {
    conclusion: violations.length > 0 ? 'failure' : 'success',
    title: titleFor(violations),
    violations,
    companionsUsed,
    ...(advisorySensitive.length ? { advisorySensitive } : {}),
    ...(advisoryUnclassified.length ? { advisoryUnclassified } : {}),
    ...(ownerApprovedForbidden.length ? {
      ownerApprovedForbidden,
      scopeAckReviewId: scopeAckReview && scopeAckReview.id,
    } : {}),
  };
}

module.exports = {
  PROTECTED_PATHS,
  FIXED_COMPANIONS,
  BUNDLE_BUDGET_FILE,
  validateBundleBudgetRatchet,
  EXCEPTION_GLOBS,
  categorizePull,
  classifyPath,
  evaluateDiff,
  ownPlanFiles,
  parseSupportHeadRef,
  parseUnblocksFromBody,
  validateSupportLinkage,
};
