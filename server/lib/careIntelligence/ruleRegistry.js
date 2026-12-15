/**
 * Care Intelligence V2 — inventory-only rule registry (01A).
 * No runtime consumers in 01A; evaluators remain authoritative until later issues wire this in.
 *
 * Fields distinguish **shipped** (today's code paths) from **planned** (approved programme contract).
 */

const REGISTRY_ENGINE_VERSION = '1.0.0';
const REGISTRY_KNOWLEDGE_VERSION = '1.0.0';

/**
 * Freshness TTL presets (ISO 8601 durations, days/hours/minutes subset), CARE-INTELLIGENCE-R-033; owner-approved in D-027.
 * Presets group rules by evaluation cadence and are NOT keyed by `family`: consumers read `entry.freshnessTtl`.
 * Max staleness of stored intelligence at read once `ensureFresh` (01C) replaces evaluate-on-read.
 * Until 01I triggers exist for a family, a registry source written after `evaluated_at` also makes state stale.
 */
export const FRESHNESS_TTL_PRESETS = Object.freeze({
  routine: 'P1D',
  scheduled: 'P1D',
  safeguard: 'PT6H',
  welfare: 'P1D',
});

const ELIGIBILITY_SOURCE = Object.freeze({ id: 'pets.eligibility (species, passed_away)', required: true });
/** Age-gated rules only; a missing or invalid DOB stays unknown (D-029). */
const AGE_SOURCE = Object.freeze({ id: 'pets.date_of_birth', required: false });
const RHYTHM_SHIPPED_TRIGGERS = Object.freeze([
  'GET care-intelligence/recommendations (evaluate on read)',
  'S6 inbox projection of pending rows on the same GET (syncPetRecommendationsToInbox)',
]);
const RHYTHM_SURFACES = Object.freeze(['profile', 'care_wide', 'care_compact', 'for_you', 'notifications_inbox']);
const WELFARE_SHIPPED_TRIGGERS = Object.freeze([
  'GET welfare suggestions (syncPetWelfareSuggestions)',
  'pet create and profile PUT (coreWriteRouter → reconcilePetWelfareAfterProfileUpdate)',
]);

/** @typedef {'routine' | 'observation' | 'safeguard' | 'welfare'} RuleFamily */
/** @typedef {'suggestion' | 'safeguard' | 'welfare'} RuleKind */

/**
 * @typedef {object} RuleRegistryEntry
 * @property {string} ruleId
 * @property {RuleFamily} family
 * @property {RuleKind} kind
 * @property {string[] | 'unrestricted' | 'species_helper:neuter' | 'species_helper:vaccination'} speciesShipped
 * @property {number} minAgeMonthsShipped
 * @property {{ id: string, required: boolean }[]} sources
 * @property {string[]} triggersShipped
 * @property {string[]} triggersPlanned
 * @property {string} freshnessTtl ISO 8601 duration, days/hours/minutes subset (P1D, PT6H, PT30M)
 * @property {string} candidateKey
 * @property {{ start: string, end: string, gapDaysApproved: number | null, gapDaysShipped: null }} episode
 * @property {{ shipped: object, planned: object }} lifecycle
 * @property {{ shipped: { decide: string, personal: string }, planned: { decide: string, personal: string } }} authority
 * @property {string[]} surfaces
 * @property {boolean} projectToInbox
 * @property {string} engineVersion
 * @property {string} knowledgeVersion
 * @property {string} clinicalOwner
 * @property {string[]} tests
 * @property {string[]} legacyDedupeKeys
 */

const ROUTINE_EPISODE_APPROVED = {
  start: 'first_applicable_evidence',
  end: 'accepted_resolved_or_withdrawn',
  gapDaysApproved: 7,
  gapDaysShipped: null,
};

const PLANNED_AUTHORITY = {
  decide: 'pet_capability_policy.shared_decision',
  personal: 'intelligence_feedback.personal_suppression',
};

const SHIPPED_ROUTINE_AUTHORITY = {
  decide: 'care_recommendations.respond',
  personal: 'care_recommendations.dismiss_or_not_relevant',
};

const PLANNED_LIFECYCLE = {
  laterCooldownDays: 30,
  notRelevantPersonalDays: 90,
  notRelevantPetRequiresMaterialChange: true,
  reopenTriggers: ['material_change', 'registry_material_change'],
};

const SHIPPED_ROUTINE_LIFECYCLE = {
  dismissIndefinite: true,
  notRelevantPetLevel: true,
  reopenTriggersShipped: ['material_change_inferred'],
};

/** @type {RuleRegistryEntry[]} */
export const RULE_REGISTRY = [
  {
    ruleId: 'routine.weight_monitoring',
    family: 'routine',
    kind: 'suggestion',
    speciesShipped: ['cat', 'dog'],
    minAgeMonthsShipped: 6,
    sources: [
      ELIGIBILITY_SOURCE,
      AGE_SOURCE,
      { id: 'health_entries.care_family', required: true },
      { id: 'care_recommendations.status', required: false },
    ],
    triggersShipped: RHYTHM_SHIPPED_TRIGGERS,
    triggersPlanned: ['health_entry_change', 'reconcile_pet'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.routine,
    candidateKey: 'routine.weight_monitoring:weight_monitoring:<petId>',
    episode: ROUTINE_EPISODE_APPROVED,
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: RHYTHM_SURFACES,
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: [
      'server/test/careIntelligence/recommendations.test.js',
      'e2e/bdd/features/pet_care/agatha_care_journey.feature',
    ],
    legacyDedupeKeys: ['weight_monitoring_rhythm'],
  },
  {
    ruleId: 'routine.dental_review',
    family: 'routine',
    kind: 'suggestion',
    speciesShipped: ['cat', 'dog'],
    minAgeMonthsShipped: 12,
    sources: [ELIGIBILITY_SOURCE, AGE_SOURCE, { id: 'health_entries.care_family', required: true }],
    triggersShipped: RHYTHM_SHIPPED_TRIGGERS,
    triggersPlanned: ['health_entry_change', 'reconcile_pet'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.routine,
    candidateKey: 'routine.dental_review:dental:<petId>',
    episode: ROUTINE_EPISODE_APPROVED,
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: RHYTHM_SURFACES,
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/recommendations.test.js'],
    legacyDedupeKeys: ['dental_review_rhythm'],
  },
  {
    ruleId: 'routine.wellness_review',
    family: 'routine',
    kind: 'suggestion',
    speciesShipped: ['cat', 'dog'],
    minAgeMonthsShipped: 12,
    sources: [ELIGIBILITY_SOURCE, AGE_SOURCE, { id: 'health_entries.care_family', required: true }],
    triggersShipped: RHYTHM_SHIPPED_TRIGGERS,
    triggersPlanned: ['health_entry_change', 'reconcile_pet'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.routine,
    candidateKey: 'routine.wellness_review:wellness_review:<petId>',
    episode: ROUTINE_EPISODE_APPROVED,
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: RHYTHM_SURFACES,
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/recommendations.test.js'],
    legacyDedupeKeys: ['wellness_review_rhythm'],
  },
  {
    ruleId: 'routine.parasite_prevention',
    family: 'routine',
    kind: 'suggestion',
    speciesShipped: ['cat', 'dog'],
    minAgeMonthsShipped: 3,
    sources: [ELIGIBILITY_SOURCE, AGE_SOURCE, { id: 'health_entries.parasite_prevention', required: true }],
    triggersShipped: ['daily suggestionGeneration job'],
    triggersPlanned: ['health_entry_change', 'read_suggestions_with_ensureFresh'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.scheduled,
    candidateKey: 'routine.parasite_prevention:parasite_prevention:<petId>',
    episode: ROUTINE_EPISODE_APPROVED,
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: ['for_you', 'notifications_inbox'],
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: [
      'server/test/suggestions/s1MissingRecurringCare.test.js',
      'server/test/notifications/suggestionDismissSuppress.test.js',
    ],
    legacyDedupeKeys: ['missing_recurring:parasite_prevention:<petId>'],
  },
  {
    ruleId: 'observation.weight_trend',
    family: 'observation',
    kind: 'suggestion',
    speciesShipped: ['cat', 'dog'],
    minAgeMonthsShipped: 0,
    sources: [
      ELIGIBILITY_SOURCE,
      { id: 'weight_entries.series', required: true },
      { id: 'care_intelligence.review_relevance', required: false },
    ],
    triggersShipped: ['daily suggestionGeneration job'],
    triggersPlanned: ['weight_entry_change', 'read_suggestions_with_ensureFresh'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.scheduled,
    candidateKey: 'observation.weight_trend:weight_trend:<petId>',
    episode: {
      start: 'observation_segment_start',
      end: 'trend_below_threshold_or_segment_ends',
      gapDaysApproved: 14,
      gapDaysShipped: null,
    },
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: ['for_you', 'notifications_inbox'],
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'clinical',
    tests: [
      'server/test/suggestions/s2WeightTrend.test.js',
      'server/test/careIntelligence/reviewRelevance.test.js',
    ],
    legacyDedupeKeys: ['weight_trend:<petId>:<window>'],
  },
  {
    ruleId: 'safeguard.weight_decline',
    family: 'safeguard',
    kind: 'safeguard',
    speciesShipped: ['cat', 'dog'],
    minAgeMonthsShipped: 0,
    sources: [ELIGIBILITY_SOURCE, { id: 'weight_entries.trend', required: true }],
    triggersShipped: ['GET care-intelligence/safeguards (evaluate on read)'],
    triggersPlanned: ['weight_entry_change', 'reconcile_pet'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.safeguard,
    candidateKey: 'safeguard.weight_decline:weight_trend_down:<petId>',
    episode: {
      start: 'material_decline_segment_start',
      end: 'not_classified_full_gap',
      gapDaysApproved: 30,
      gapDaysShipped: null,
    },
    lifecycle: {
      shipped: { dismissPetLevel: true, later: false, reopenTriggersShipped: ['hysteresis_bucket_crossing'] },
      planned: PLANNED_LIFECYCLE,
    },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: ['profile', 'care_wide', 'care_compact'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'clinical',
    tests: ['server/test/careIntelligence/safeguards.test.js'],
    legacyDedupeKeys: ['weight_trend_down:<petId>'],
  },
  {
    ruleId: 'welfare.microchip',
    family: 'welfare',
    kind: 'welfare',
    speciesShipped: 'unrestricted',
    minAgeMonthsShipped: 0,
    sources: [
      ELIGIBILITY_SOURCE,
      { id: 'pets.identification_status', required: true },
      { id: 'pets.chip_id', required: false },
      { id: 'pets.chip_dismissed', required: false },
    ],
    triggersShipped: WELFARE_SHIPPED_TRIGGERS,
    triggersPlanned: ['pet_lifecycle_change (01I)'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.welfare,
    candidateKey: 'welfare.microchip:microchip:<petId>',
    episode: {
      start: 'fact_enters_triggering_state',
      end: 'fact_leaves_state',
      gapDaysApproved: 0,
      gapDaysShipped: null,
    },
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/welfare/microchipWelfareEvaluator.test.js'],
    legacyDedupeKeys: ['welfare:microchip:<petId>'],
  },
  {
    ruleId: 'welfare.neuter',
    family: 'welfare',
    kind: 'welfare',
    speciesShipped: 'species_helper:neuter',
    minAgeMonthsShipped: 0,
    sources: [
      ELIGIBILITY_SOURCE,
      { id: 'pets.neuter_status', required: true },
      { id: 'pets.neuter_dismissed', required: false },
    ],
    triggersShipped: WELFARE_SHIPPED_TRIGGERS,
    triggersPlanned: ['pet_lifecycle_change (01I)'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.welfare,
    candidateKey: 'welfare.neuter:neuter:<petId>',
    episode: {
      start: 'fact_enters_triggering_state',
      end: 'fact_leaves_state',
      gapDaysApproved: 0,
      gapDaysShipped: null,
    },
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/welfare/neuterWelfareEvaluator.test.js'],
    legacyDedupeKeys: ['welfare:neuter:<petId>'],
  },
  {
    ruleId: 'welfare.vaccination',
    family: 'welfare',
    kind: 'welfare',
    speciesShipped: 'species_helper:vaccination',
    minAgeMonthsShipped: 0,
    sources: [ELIGIBILITY_SOURCE, { id: 'pet_vaccination_records.summary.record_count', required: true }],
    triggersShipped: WELFARE_SHIPPED_TRIGGERS,
    triggersPlanned: ['vaccination_record_write (01I)', 'pet_lifecycle_change (01I)'],
    freshnessTtl: FRESHNESS_TTL_PRESETS.welfare,
    candidateKey: 'welfare.vaccination:vaccination:<petId>',
    episode: {
      start: 'fact_enters_triggering_state',
      end: 'fact_leaves_state',
      gapDaysApproved: 0,
      gapDaysShipped: null,
    },
    lifecycle: { shipped: SHIPPED_ROUTINE_LIFECYCLE, planned: PLANNED_LIFECYCLE },
    authority: { shipped: SHIPPED_ROUTINE_AUTHORITY, planned: PLANNED_AUTHORITY },
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'clinical',
    tests: ['server/test/careIntelligence/welfare/vaccinationWelfareEvaluator.test.js'],
    legacyDedupeKeys: ['welfare:vaccination:<petId>'],
  },
];

/** Supported subset of ISO 8601 durations: days, hours, minutes. */
const ISO_DURATION = /^P(?=\d|T\d)(\d+D)?(T(?=\d)(\d+H)?(\d+M)?)?$/;

const REQUIRED_STRING_FIELDS = [
  'ruleId',
  'family',
  'kind',
  'candidateKey',
  'engineVersion',
  'knowledgeVersion',
  'clinicalOwner',
];

function validateSpeciesShipped(speciesShipped, errors) {
  if (Array.isArray(speciesShipped)) {
    if (speciesShipped.length === 0) errors.push('speciesShipped array must be non-empty');
    return;
  }
  if (typeof speciesShipped === 'string' && speciesShipped.length > 0) return;
  errors.push('speciesShipped must be a non-empty array or scope string');
}

function validateAuthority(authority, errors, prefix) {
  if (!authority || typeof authority !== 'object') {
    errors.push(`${prefix} authority must be an object`);
    return;
  }
  for (const side of ['shipped', 'planned']) {
    const row = authority[side];
    if (!row || typeof row !== 'object') {
      errors.push(`${prefix} authority.${side} must be an object`);
      continue;
    }
    if (typeof row.decide !== 'string' || !row.decide.trim()) {
      errors.push(`${prefix} authority.${side}.decide required`);
    }
    if (typeof row.personal !== 'string' || !row.personal.trim()) {
      errors.push(`${prefix} authority.${side}.personal required`);
    }
  }
}

function validateEpisode(episode, errors, prefix) {
  if (!episode || typeof episode !== 'object') {
    errors.push(`${prefix} episode must be an object`);
    return;
  }
  if (typeof episode.start !== 'string' || !episode.start.trim()) errors.push(`${prefix} episode.start required`);
  if (typeof episode.end !== 'string' || !episode.end.trim()) errors.push(`${prefix} episode.end required`);
  if (episode.gapDaysShipped !== null) errors.push(`${prefix} episode.gapDaysShipped must stay null in 01A inventory`);
  const gap = episode.gapDaysApproved;
  if (gap !== null && (typeof gap !== 'number' || gap < 0)) {
    errors.push(`${prefix} episode.gapDaysApproved must be null or non-negative number`);
  }
}

/**
 * @param {unknown} entry
 * @returns {{ ok: true, entry: RuleRegistryEntry } | { ok: false, errors: string[] }}
 */
export function validateRuleRegistryEntry(entry) {
  const errors = [];
  if (!entry || typeof entry !== 'object') {
    return { ok: false, errors: ['entry must be an object'] };
  }
  const e = /** @type {RuleRegistryEntry} */ (entry);
  const prefix = e.ruleId ? `[${e.ruleId}]` : '[entry]';
  for (const field of REQUIRED_STRING_FIELDS) {
    if (typeof e[field] !== 'string' || !e[field].trim()) {
      errors.push(`${prefix} ${field} must be a non-empty string`);
    }
  }
  validateSpeciesShipped(e.speciesShipped, errors);
  if (typeof e.minAgeMonthsShipped !== 'number' || e.minAgeMonthsShipped < 0) {
    errors.push(`${prefix} minAgeMonthsShipped must be a non-negative number`);
  }
  if (!Array.isArray(e.sources) || e.sources.length === 0) {
    errors.push(`${prefix} sources must be a non-empty array`);
  } else {
    for (const [i, src] of e.sources.entries()) {
      if (!src || typeof src.id !== 'string' || typeof src.required !== 'boolean') {
        errors.push(`${prefix} sources[${i}] needs id string and required boolean`);
      }
    }
  }
  if (!Array.isArray(e.triggersShipped) || e.triggersShipped.length === 0) {
    errors.push(`${prefix} triggersShipped must be a non-empty array`);
  }
  if (!Array.isArray(e.triggersPlanned)) {
    errors.push(`${prefix} triggersPlanned must be an array`);
  }
  validateEpisode(e.episode, errors, prefix);
  if (!e.lifecycle || typeof e.lifecycle !== 'object' || !e.lifecycle.shipped || !e.lifecycle.planned) {
    errors.push(`${prefix} lifecycle must include shipped and planned objects`);
  }
  validateAuthority(e.authority, errors, prefix);
  if (!Array.isArray(e.surfaces) || e.surfaces.length === 0) {
    errors.push(`${prefix} surfaces must be a non-empty array`);
  }
  if (typeof e.projectToInbox !== 'boolean') {
    errors.push(`${prefix} projectToInbox must be boolean`);
  }
  if (typeof e.freshnessTtl !== 'string' || !ISO_DURATION.test(e.freshnessTtl) || !/[1-9]/.test(e.freshnessTtl)) {
    errors.push(`${prefix} freshnessTtl must be an ISO 8601 duration in days, hours or minutes (e.g. P1D, PT6H, PT30M), greater than zero`);
  }
  if (!Array.isArray(e.tests) || e.tests.length === 0) {
    errors.push(`${prefix} tests must be a non-empty array`);
  }
  if (!Array.isArray(e.legacyDedupeKeys) || e.legacyDedupeKeys.length === 0) {
    errors.push(`${prefix} legacyDedupeKeys must be a non-empty array`);
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, entry: e };
}

export function getRuleById(ruleId) {
  return RULE_REGISTRY.find((r) => r.ruleId === ruleId) ?? null;
}