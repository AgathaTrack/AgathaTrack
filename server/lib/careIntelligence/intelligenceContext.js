/**
 * One read-only intelligence context per evaluation (01B, R-035/R-036).
 * Loads only the sources the requested rules need, through the caller's
 * client, so it can run inside a reconciler transaction. Never writes.
 */

import { listPetVaccinationRecords } from '../pets/vaccinationRecords.js';
import { ageMonthsAsOf } from './calendarAge.js';
import { isPetEligibleForIntelligenceRule, ELIGIBILITY_RULE } from './eligibility.js';
import { profileStatusFactKind, vaccinationSummaryFact } from './profileFactSemantics.js';

const PET_PROFILE_SELECT = `id, species, date_of_birth, passed_away, name,
  identification_status, chip_id, chip_dismissed, neuter_status, neuter_dismissed,
  weight_reference_value, weight_reference_authority, weight_management_context`;

const SOURCES_BY_RULE = {
  [ELIGIBILITY_RULE.RHYTHM]: ['care'],
  [ELIGIBILITY_RULE.S1]: ['care'],
  [ELIGIBILITY_RULE.S2]: ['weight'],
  [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD]: ['weight_safeguard'],
  [ELIGIBILITY_RULE.MICROCHIP_WELFARE]: [],
  [ELIGIBILITY_RULE.NEUTER_WELFARE]: [],
  [ELIGIBILITY_RULE.VACCINATION_WELFARE]: ['vaccination_summary'],
};

export const ALL_WELFARE_CONTEXT_RULES = [
  ELIGIBILITY_RULE.MICROCHIP_WELFARE,
  ELIGIBILITY_RULE.NEUTER_WELFARE,
  ELIGIBILITY_RULE.VACCINATION_WELFARE,
];

/**
 * Required-source failures are not recoverable inside a transaction (PostgreSQL aborts
 * the transaction on the first error). A failed read therefore rejects the whole build:
 * the caller writes nothing and never treats "unavailable" as an empty source (R-037).
 */

/**
 * @param {{ query: (sql: string, params: unknown[]) => Promise<{ rows: object[] }> }} db
 *   pool or checked-out client
 * @param {string} petId
 * @param {{ rules: string[], clock: Date, pet?: object | null }} options
 *   When `pet` is supplied (e.g. the locked row the caller already holds), the builder
 *   skips the pets lookup and uses it for age and eligibility.
 */
export async function buildIntelligenceContext(db, petId, { rules, clock, pet: knownPet = undefined }) {
  if (!(clock instanceof Date) || Number.isNaN(clock.getTime())) {
    throw new TypeError('buildIntelligenceContext requires a valid clock');
  }
  const wanted = new Set(rules || []);
  const needed = new Set();
  for (const rule of wanted) {
    // Fail closed: a rule without a declared source map is not evaluated on partial facts.
    if (!Object.hasOwn(SOURCES_BY_RULE, rule)) {
      throw new TypeError(`buildIntelligenceContext: no declared sources for rule ${rule}`);
    }
    for (const source of SOURCES_BY_RULE[rule]) needed.add(source);
  }

  let pet = null;
  if (knownPet !== undefined) {
    pet = knownPet;
    if (pet && String(pet.id) !== String(petId)) {
      throw new TypeError('buildIntelligenceContext: pet.id does not match petId');
    }
  } else {
    const petResult = await db.query(
      `SELECT ${PET_PROFILE_SELECT} FROM pets WHERE id = $1`,
      [petId],
    );
    pet = petResult.rows[0] || null;
  }

  const context = {
    petId,
    clock,
    pet,
    ageMonths: pet ? ageMonthsAsOf(pet.date_of_birth, clock) : null,
    eligible: {},
    facts: {},
    careRows: null,
    weightRows: null,
    weightSafeguardMeasurements: null,
    vaccinationSummary: null,
  };

  for (const rule of wanted) {
    context.eligible[rule] = isPetEligibleForIntelligenceRule(pet, rule);
  }

  if (needed.has('care')) {
    const care = await db.query(
      `SELECT care_family, frequency, care_source, status, care_closed_reason
       FROM care_items WHERE pet_id = $1`,
      [petId],
    );
    context.careRows = care.rows;
  }
  if (needed.has('weight')) {
    const weight = await db.query(
      `SELECT weight, unit, date, created_at FROM weight_entries
       WHERE pet_id = $1 ORDER BY date DESC, created_at DESC LIMIT 24`,
      [petId],
    );
    context.weightRows = weight.rows;
  }
  if (needed.has('weight_safeguard')) {
    const weight = await db.query(
      `SELECT weight, unit, date, measurement_source
       FROM weight_entries
       WHERE pet_id = $1
       ORDER BY date ASC`,
      [petId],
    );
    context.weightSafeguardMeasurements = weight.rows.map((row) => ({
      weight: Number(row.weight),
      unit: row.unit || 'kg',
      date: row.date,
      measurement_source: row.measurement_source,
    }));
  }
  if (needed.has('vaccination_summary')) {
    const vaccinationPayload = await listPetVaccinationRecords(db, petId);
    context.vaccinationSummary = vaccinationPayload.summary;
  }

  if (pet) {
    context.facts.identification_status = {
      kind: profileStatusFactKind(pet.identification_status),
      value: String(pet.identification_status ?? 'unknown').toLowerCase(),
    };
    context.facts.neuter_status = {
      kind: profileStatusFactKind(pet.neuter_status),
      value: String(pet.neuter_status ?? 'unknown').toLowerCase(),
    };
  }
  if (context.vaccinationSummary !== null) {
    context.facts.vaccination_records = vaccinationSummaryFact(context.vaccinationSummary);
  }

  return context;
}
