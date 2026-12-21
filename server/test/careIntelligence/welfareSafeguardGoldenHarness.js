import {
  ALL_WELFARE_CONTEXT_RULES,
  buildIntelligenceContext,
} from '../../lib/careIntelligence/intelligenceContext.js';
import { ELIGIBILITY_RULE } from '../../lib/careIntelligence/eligibility.js';
import { weightContextFromPetRow } from '../../lib/careIntelligence/provenance.js';
import { evaluateWeightSafeguard } from '../../routes/careIntelligence/weightSafeguardEvaluator.js';
import { evaluateMicrochipWelfare } from '../../routes/careIntelligence/welfare/microchipWelfareEvaluator.js';
import { evaluateNeuterWelfare } from '../../routes/careIntelligence/welfare/neuterWelfareEvaluator.js';
import { evaluateVaccinationWelfare } from '../../routes/careIntelligence/welfare/vaccinationWelfareEvaluator.js';

export function stableSafeguardCandidate(candidate) {
  if (!candidate) return null;
  return {
    safeguard_type: candidate.safeguard_type,
    safeguard_key: candidate.safeguard_key,
    copy_key: candidate.copy_key,
    policy_version: candidate.policy_version,
    evidence: {
      measurement_count: candidate.evidence?.measurement_count ?? null,
      direction: candidate.evidence?.direction ?? null,
      classification: candidate.evidence?.classification ?? null,
      delta_pct: candidate.evidence?.delta_pct ?? null,
    },
  };
}

export function stableWelfareCandidate(candidate) {
  if (!candidate) return null;
  return {
    subject_key: candidate.subject_key,
    dedupe_key: candidate.dedupe_key,
    rationale_key: candidate.rationale_key,
    engine_version: candidate.engine_version,
    severity: candidate.severity,
  };
}

/** Pre-#3150 direct evaluator path (no shared context). */
export function legacySafeguardCandidate(pet, measurements) {
  return stableSafeguardCandidate(
    evaluateWeightSafeguard({
      pet,
      measurements: (measurements || []).map((row) => ({
        weight: Number(row.weight),
        unit: row.unit || 'kg',
        date: row.date,
        measurement_source: row.measurement_source,
      })),
      weightContext: weightContextFromPetRow(pet),
    }),
  );
}

export function legacyWelfareCandidates(pet, vaccinationSummary) {
  return {
    microchip: stableWelfareCandidate(evaluateMicrochipWelfare(pet)),
    neuter: stableWelfareCandidate(evaluateNeuterWelfare(pet)),
    vaccination: stableWelfareCandidate(
      evaluateVaccinationWelfare(pet, { vaccinationSummary }),
    ),
  };
}

export async function contextSafeguardCandidate(db, pet, measurements, clock) {
  const ctx = await buildIntelligenceContext(db, pet.id, {
    rules: [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD],
    clock,
    pet,
  });
  return stableSafeguardCandidate(
    evaluateWeightSafeguard({
      pet: ctx.pet || pet,
      measurements: ctx.weightSafeguardMeasurements || [],
      weightContext: weightContextFromPetRow(ctx.pet || pet),
      intelligenceContext: ctx,
    }),
  );
}

export async function contextWelfareCandidates(db, pet, vaccinationRecordCount, clock) {
  const dbMock = {
    query: async (sql) => {
      if (sql.includes('pet_vaccination_records')) {
        const rows = [];
        for (let i = 0; i < (vaccinationRecordCount || 0); i += 1) {
          rows.push({ id: `vac-${i}`, vaccine_type: 'core' });
        }
        return { rows };
      }
      throw new Error(`unexpected query in welfare golden db: ${sql}`);
    },
  };
  const ctx = await buildIntelligenceContext(dbMock, pet.id, {
    rules: ALL_WELFARE_CONTEXT_RULES,
    clock,
    pet,
  });
  return {
    microchip: stableWelfareCandidate(evaluateMicrochipWelfare(pet, ctx)),
    neuter: stableWelfareCandidate(evaluateNeuterWelfare(pet, ctx)),
    vaccination: stableWelfareCandidate(evaluateVaccinationWelfare(pet, {}, ctx)),
  };
}

export function matrixDbForCase(entry) {
  return {
    query: async (sql) => {
      if (sql.includes('FROM weight_entries') && sql.includes('ORDER BY date ASC')) {
        return { rows: entry.weightMeasurements || [] };
      }
      if (sql.includes('pet_vaccination_records')) {
        const count = entry.vaccinationRecordCount ?? 0;
        const rows = [];
        for (let i = 0; i < count; i += 1) {
          rows.push({ id: `vac-${entry.id}-${i}`, vaccine_type: 'core' });
        }
        return { rows };
      }
      throw new Error(`unexpected matrix db query: ${sql}`);
    },
  };
}