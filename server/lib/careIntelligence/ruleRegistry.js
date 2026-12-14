/**
 * Care Intelligence V2 — inventory-only rule registry (01A).
 * No runtime consumers in 01A; evaluators remain authoritative until later issues wire this in.
 */

/** Inventory versions mirror today’s shipped evaluators; not wired into runtime in 01A. */
const REGISTRY_ENGINE_VERSION = '1.0.0';
const REGISTRY_KNOWLEDGE_VERSION = '1.0.0';

/** @typedef {'routine' | 'observation' | 'safeguard' | 'welfare'} RuleFamily */
/** @typedef {'suggestion' | 'safeguard' | 'welfare'} RuleKind */

/**
 * @typedef {object} RuleRegistryEntry
 * @property {string} ruleId
 * @property {RuleFamily} family
 * @property {RuleKind} kind
 * @property {string[]} species
 * @property {number} minAgeMonths
 * @property {{ id: string, required: boolean }[]} sources
 * @property {string[]} triggers
 * @property {string | null} freshnessTtl
 * @property {string} candidateKey
 * @property {{ start: string, end: string, gapDays: number | null }} episode
 * @property {{ later: boolean, notRelevant: boolean, reopenTriggers: string[] }} lifecycle
 * @property {{ decide: string, personal: string }} authority
 * @property {string[]} surfaces
 * @property {boolean} projectToInbox
 * @property {string} engineVersion
 * @property {string} knowledgeVersion
 * @property {string} clinicalOwner
 * @property {string[]} tests
 * @property {string[]} [legacyAliases]
 */

const DEFAULT_AUTHORITY = {
  decide: 'pet_capability_policy.shared_decision',
  personal: 'intelligence_feedback.personal_suppression',
};

const DEFAULT_EPISODE = {
  start: 'first_applicable_evidence',
  end: 'not_applicable_or_suppressed',
  gapDays: null,
};

const DEFAULT_LIFECYCLE = {
  later: true,
  notRelevant: true,
  reopenTriggers: ['material_change', 'registry_material_change'],
};

/** @type {RuleRegistryEntry[]} */
export const RULE_REGISTRY = [
  {
    ruleId: 'routine.weight_monitoring',
    family: 'routine',
    kind: 'suggestion',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [
      { id: 'health_entries.weight_monitoring', required: true },
      { id: 'care_recommendations.status', required: false },
    ],
    triggers: ['read_recommendations', 'health_entry_change'],
    freshnessTtl: null,
    candidateKey: 'care_family:weight_monitoring',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide', 'care_compact'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: [
      'server/test/careIntelligence/recommendations.test.js',
      'e2e/bdd/features/pet_care/agatha_care_journey.feature',
    ],
    legacyAliases: ['weight_monitoring_rhythm'],
  },
  {
    ruleId: 'routine.dental_review',
    family: 'routine',
    kind: 'suggestion',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [{ id: 'health_entries.dental', required: true }],
    triggers: ['read_recommendations', 'health_entry_change'],
    freshnessTtl: null,
    candidateKey: 'care_family:dental',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/recommendations.test.js'],
    legacyAliases: ['dental_review_rhythm'],
  },
  {
    ruleId: 'routine.wellness_review',
    family: 'routine',
    kind: 'suggestion',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [{ id: 'health_entries.wellness_review', required: true }],
    triggers: ['read_recommendations', 'health_entry_change'],
    freshnessTtl: null,
    candidateKey: 'care_family:wellness_review',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/recommendations.test.js'],
    legacyAliases: ['wellness_review_rhythm'],
  },
  {
    ruleId: 'routine.parasite_prevention',
    family: 'routine',
    kind: 'suggestion',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [{ id: 'health_entries.parasite_prevention', required: true }],
    triggers: ['read_suggestions', 'health_entry_change'],
    freshnessTtl: null,
    candidateKey: 'care_family:parasite_prevention',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['for_you', 'notifications_inbox'],
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: [
      'server/test/suggestions/s1MissingRecurringCare.test.js',
      'server/test/notifications/suggestionDismissSuppress.test.js',
    ],
    legacyAliases: ['parasite_prevention:s1'],
  },
  {
    ruleId: 'observation.weight_trend',
    family: 'observation',
    kind: 'suggestion',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [
      { id: 'weight_entries.series', required: true },
      { id: 'care_intelligence.review_relevance', required: false },
    ],
    triggers: ['read_suggestions', 'weight_entry_change'],
    freshnessTtl: null,
    candidateKey: 'weight_trend_window',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['for_you', 'notifications_inbox'],
    projectToInbox: true,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'clinical',
    tests: [
      'server/lib/suggestions/s2WeightTrend.js',
      'server/test/careIntelligence/reviewRelevance.test.js',
    ],
    legacyAliases: ['weight_trend', 'review_relevance.weight_trend'],
  },
  {
    ruleId: 'safeguard.weight_decline',
    family: 'safeguard',
    kind: 'safeguard',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [{ id: 'weight_entries.trend', required: true }],
    triggers: ['read_safeguards', 'weight_entry_change'],
    freshnessTtl: null,
    candidateKey: 'safeguard:weight_trend_down',
    episode: { ...DEFAULT_EPISODE, gapDays: 90 },
    lifecycle: { ...DEFAULT_LIFECYCLE, later: false },
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide', 'care_compact'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'clinical',
    tests: ['server/test/careIntelligence/safeguards.test.js'],
    legacyAliases: ['weight_trend_down'],
  },
  {
    ruleId: 'welfare.microchip',
    family: 'welfare',
    kind: 'welfare',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [{ id: 'pets.identification_status', required: true }],
    triggers: ['welfare_sync', 'pet_profile_change'],
    freshnessTtl: null,
    candidateKey: 'welfare:microchip',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/welfare/microchipWelfareEvaluator.test.js'],
    legacyAliases: ['microchip_welfare'],
  },
  {
    ruleId: 'welfare.neuter',
    family: 'welfare',
    kind: 'welfare',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [
      { id: 'pets.neuter_status', required: true },
      { id: 'pets.neutered_date', required: false },
    ],
    triggers: ['welfare_sync', 'pet_profile_change'],
    freshnessTtl: null,
    candidateKey: 'welfare:neuter',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'product',
    tests: ['server/test/careIntelligence/welfare/neuterWelfareEvaluator.test.js'],
    legacyAliases: ['neuter_welfare'],
  },
  {
    ruleId: 'welfare.vaccination',
    family: 'welfare',
    kind: 'welfare',
    species: ['cat', 'dog'],
    minAgeMonths: 0,
    sources: [{ id: 'pet_vaccination_records', required: true }],
    triggers: ['welfare_sync', 'vaccination_record_change'],
    freshnessTtl: null,
    candidateKey: 'welfare:vaccination',
    episode: DEFAULT_EPISODE,
    lifecycle: DEFAULT_LIFECYCLE,
    authority: DEFAULT_AUTHORITY,
    surfaces: ['profile', 'care_wide'],
    projectToInbox: false,
    engineVersion: REGISTRY_ENGINE_VERSION,
    knowledgeVersion: REGISTRY_KNOWLEDGE_VERSION,
    clinicalOwner: 'clinical',
    tests: ['server/test/careIntelligence/welfare/vaccinationWelfareEvaluator.test.js'],
    legacyAliases: ['vaccination_welfare'],
  },
];

const REQUIRED_STRING_FIELDS = [
  'ruleId',
  'family',
  'kind',
  'candidateKey',
  'engineVersion',
  'knowledgeVersion',
  'clinicalOwner',
];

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
  for (const field of REQUIRED_STRING_FIELDS) {
    if (typeof e[field] !== 'string' || !e[field].trim()) {
      errors.push(`${field} must be a non-empty string`);
    }
  }
  if (!Array.isArray(e.species) || e.species.length === 0) {
    errors.push('species must be a non-empty array');
  }
  if (typeof e.minAgeMonths !== 'number' || e.minAgeMonths < 0) {
    errors.push('minAgeMonths must be a non-negative number');
  }
  if (!Array.isArray(e.sources) || e.sources.length === 0) {
    errors.push('sources must be a non-empty array');
  }
  if (!Array.isArray(e.triggers) || e.triggers.length === 0) {
    errors.push('triggers must be a non-empty array');
  }
  if (!e.episode || typeof e.episode !== 'object') {
    errors.push('episode must be an object');
  }
  if (!e.lifecycle || typeof e.lifecycle !== 'object') {
    errors.push('lifecycle must be an object');
  }
  if (!e.authority || typeof e.authority !== 'object') {
    errors.push('authority must be an object');
  }
  if (!Array.isArray(e.surfaces) || e.surfaces.length === 0) {
    errors.push('surfaces must be a non-empty array');
  }
  if (typeof e.projectToInbox !== 'boolean') {
    errors.push('projectToInbox must be boolean');
  }
  if (!Array.isArray(e.tests) || e.tests.length === 0) {
    errors.push('tests must be a non-empty array');
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, entry: e };
}

export function getRuleById(ruleId) {
  return RULE_REGISTRY.find((r) => r.ruleId === ruleId) ?? null;
}