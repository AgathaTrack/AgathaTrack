import {
  isPetEligibleForIntelligenceRule,
  ELIGIBILITY_RULE,
} from '../../lib/careIntelligence/eligibility.js';
import { ageMonthsAsOf } from '../../lib/careIntelligence/calendarAge.js';
import {
  ENGINE_VERSION,
  KNOWLEDGE_VERSION,
  SUGGESTION_CATALOG,
  todayCalendarDate,
} from './shared.js';
import {
  deriveLegacyHealthEntryType,
  defaultsForCareFamily,
} from '../../lib/care/taxonomy/index.js';

function isRecurring(entry) {
  return entry.frequency && entry.frequency !== 'once';
}

function entryCareFamily(entry) {
  return entry.care_family || null;
}

export function hasActiveRecurringCare(entries, careFamily) {
  return entries.some((entry) => (
    isRecurring(entry) && entryCareFamily(entry) === careFamily
  ));
}

function hasVetCadence(entries, careFamily) {
  return entries.some((entry) => (
    entryCareFamily(entry) === careFamily
    && entry.care_source === 'vet_instruction'
  ));
}

function isSuppressedByResponse(existingRows, careFamily) {
  return existingRows.some((row) => (
    row.care_family === careFamily
    && (row.status === 'not_relevant' || row.status === 'accepted' || row.status === 'adjusted')
  ));
}

function isDismissedRecently(existingRows, careFamily) {
  return existingRows.some((row) => (
    row.care_family === careFamily && row.status === 'dismissed'
  ));
}

/**
 * Crisp candidate rules for Phase C — three families only.
 */
export function evaluateCareRecommendationCandidates({
  pet,
  healthEntries,
  existingRecommendations,
  now = new Date(),
}) {
  if (!isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.RHYTHM)) {
    return [];
  }

  // Unknown age (null) meets no threshold (D-029).
  const ageMonths = ageMonthsAsOf(pet.date_of_birth, now);
  const candidates = [];

  const maybeAdd = (catalogKey, predicate) => {
    const template = SUGGESTION_CATALOG[catalogKey];
    if (!template) return;
    const { care_family: careFamily } = template;
    if (!predicate()) return;
    if (hasActiveRecurringCare(healthEntries, careFamily)) return;
    if (hasVetCadence(healthEntries, careFamily)) return;
    if (isSuppressedByResponse(existingRecommendations, careFamily)) return;
    if (isDismissedRecently(existingRecommendations, careFamily)) return;
    candidates.push({
      ...template,
      engine_version: ENGINE_VERSION,
      knowledge_version: KNOWLEDGE_VERSION,
    });
  };

  maybeAdd('weight_monitoring_rhythm', () => ageMonths !== null && ageMonths >= 6);
  maybeAdd('dental_review_rhythm', () => ageMonths !== null && ageMonths >= 12);
  maybeAdd('wellness_review_rhythm', () => ageMonths !== null && ageMonths >= 12);

  return candidates;
}

export function buildRecommendationInsertValues(petId, candidate, id) {
  return [
    id,
    petId,
    candidate.care_family,
    candidate.suggestion_key,
    'pending',
    candidate.engine_version,
    candidate.knowledge_version,
    candidate.suggested_name,
    candidate.suggested_frequency,
    candidate.suggested_frequency_interval,
    candidate.rationale_key,
  ];
}

export function buildAcceptedHealthEntry({
  petId,
  userId,
  recommendation,
  adjust,
}) {
  const frequency = adjust?.frequency || recommendation.suggested_frequency;
  const frequencyInterval = adjust?.frequency_interval
    ?? adjust?.frequencyInterval
    ?? recommendation.suggested_frequency_interval;
  const startDate = todayCalendarDate();
  const familyDefaults = defaultsForCareFamily(recommendation.care_family);
  const careSetting = adjust?.care_setting
    ?? adjust?.careSetting
    ?? familyDefaults.care_setting;
  const careImportance = adjust?.care_importance
    ?? adjust?.careImportance
    ?? familyDefaults.care_importance;
  const legacyType = deriveLegacyHealthEntryType(recommendation.care_family, careSetting);
  const adjustedName = typeof adjust?.name === 'string' ? adjust.name.trim() : '';
  const name = adjustedName.length > 0
    ? adjustedName
    : recommendation.suggested_name;
  return {
    petId,
    userId,
    name,
    type: legacyType,
    frequency,
    frequencyInterval,
    startDate,
    nextDueDate: startDate,
    careFamily: recommendation.care_family,
    careSetting,
    carePlanning: 'planned',
    careImportance,
    importanceOverridden: false,
    careSource: adjust ? 'agatha_adjusted' : 'agatha_accepted',
  };
}
