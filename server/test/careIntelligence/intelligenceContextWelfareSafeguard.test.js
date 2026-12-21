import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { ELIGIBILITY_RULE } from '../../lib/careIntelligence/eligibility.js';
import { PROFILE_FACT_KIND } from '../../lib/careIntelligence/profileFactSemantics.js';
import { evaluateWeightSafeguard } from '../../routes/careIntelligence/weightSafeguardEvaluator.js';
import { evaluateMicrochipWelfare } from '../../routes/careIntelligence/welfare/microchipWelfareEvaluator.js';
import { evaluateNeuterWelfare } from '../../routes/careIntelligence/welfare/neuterWelfareEvaluator.js';
import { evaluateVaccinationWelfare } from '../../routes/careIntelligence/welfare/vaccinationWelfareEvaluator.js';
import { weightContextFromPetRow } from '../../lib/careIntelligence/provenance.js';

const decliningSeries = [
  { date: '2026-01-01', weight: 6.0, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-01-20', weight: 5.7, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-02-10', weight: 5.3, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-03-01', weight: 5.0, unit: 'kg', measurement_source: 'guardian' },
];

const dog = {
  id: 'p1',
  species: 'dog',
  date_of_birth: '2018-01-01',
  passed_away: false,
  name: 'Rex',
  identification_status: 'no',
  chip_id: '',
  chip_dismissed: false,
  neuter_status: 'unknown',
  neuter_dismissed: false,
  weight_management_context: 'none',
};

function fakeDb(responses = {}) {
  return {
    query: async (sql, params) => {
      if (sql.includes('FROM pets')) return { rows: responses.pet ? [responses.pet] : [] };
      if (sql.includes('FROM weight_entries') && sql.includes('ORDER BY date ASC')) {
        return { rows: responses.weightSafeguard || [] };
      }
      if (sql.includes('FROM weight_entries')) return { rows: responses.weight || [] };
      if (sql.includes('pet_vaccination_records')) {
        return { rows: responses.vaccinationRows || [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

describe('buildIntelligenceContext welfare and safeguard (R-035)', () => {
  test('loads safeguard measurements ASC and vaccination summary for welfare rules', async () => {
    const db = {
      query: async (sql) => {
        if (sql.includes('ORDER BY date ASC')) {
          return { rows: [{ weight: 5, unit: 'kg', date: '2026-01-01', measurement_source: 'guardian' }] };
        }
        if (sql.includes('pet_vaccination_records')) return { rows: [] };
        throw new Error(sql);
      },
    };
    const ctxWeight = await buildIntelligenceContext(db, 'p1', {
      rules: [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD],
      clock: new Date('2026-06-01'),
      pet: dog,
    });
    expect(ctxWeight.weightSafeguardMeasurements).toHaveLength(1);
    expect(ctxWeight.weightSafeguardMeasurements[0].measurement_source).toBe('guardian');

    const ctxWelfare = await buildIntelligenceContext(db, 'p1', {
      rules: [ELIGIBILITY_RULE.VACCINATION_WELFARE],
      clock: new Date('2026-06-01'),
      pet: dog,
    });
    expect(ctxWelfare.vaccinationSummary.record_count).toBe(0);
    expect(ctxWelfare.facts.vaccination_records.kind).toBe(PROFILE_FACT_KIND.KNOWN);
  });

  test('fact kinds on pet profile fields', async () => {
    const ctx = await buildIntelligenceContext(fakeDb({ pet: dog }), 'p1', {
      rules: [ELIGIBILITY_RULE.MICROCHIP_WELFARE],
      clock: new Date('2026-06-01'),
      pet: dog,
    });
    expect(ctx.facts.identification_status.kind).toBe(PROFILE_FACT_KIND.EXPLICITLY_NEGATIVE);
    expect(ctx.facts.neuter_status.kind).toBe(PROFILE_FACT_KIND.UNKNOWN);
  });
});

describe('evaluator parity via shared context (golden-style)', () => {
  test('weight safeguard matches direct fixture evaluation', async () => {
    const db = fakeDb({ weightSafeguard: decliningSeries });
    const ctx = await buildIntelligenceContext(db, 'p1', {
      rules: [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD],
      clock: new Date('2026-06-15'),
      pet: dog,
    });
    const weightContext = weightContextFromPetRow(dog);
    const viaContext = evaluateWeightSafeguard({
      pet: dog,
      measurements: ctx.weightSafeguardMeasurements,
      weightContext,
      intelligenceContext: ctx,
    });
    const direct = evaluateWeightSafeguard({
      pet: dog,
      measurements: decliningSeries,
      weightContext,
    });
    expect(viaContext?.safeguard_type).toBe(direct?.safeguard_type);
    expect(Boolean(viaContext)).toBe(Boolean(direct));
  });

  test('welfare evaluators agree with and without intelligence context', async () => {
    const vaccDb = {
      query: async (sql) => {
        if (sql.includes('pet_vaccination_records')) return { rows: [] };
        throw new Error(sql);
      },
    };
    const ctx = await buildIntelligenceContext(vaccDb, 'p1', {
      rules: [
        ELIGIBILITY_RULE.MICROCHIP_WELFARE,
        ELIGIBILITY_RULE.NEUTER_WELFARE,
        ELIGIBILITY_RULE.VACCINATION_WELFARE,
      ],
      clock: new Date('2026-06-01'),
      pet: dog,
    });
    expect(evaluateMicrochipWelfare(dog, ctx)?.subject_key).toBe(
      evaluateMicrochipWelfare(dog)?.subject_key,
    );
    expect(evaluateNeuterWelfare(dog, ctx)?.subject_key).toBe(
      evaluateNeuterWelfare(dog)?.subject_key,
    );
    expect(evaluateVaccinationWelfare(dog, { vaccinationSummary: ctx.vaccinationSummary }, ctx)?.subject_key).toBe(
      evaluateVaccinationWelfare(dog, { vaccinationSummary: ctx.vaccinationSummary })?.subject_key,
    );
  });

  test('a failed vaccination read rejects the welfare context build', async () => {
    const failing = {
      query: async (sql) => {
        if (sql.includes('pet_vaccination_records')) throw new Error('db read failed');
        return { rows: [] };
      },
    };
    await expect(
      buildIntelligenceContext(failing, 'p1', {
        rules: [ELIGIBILITY_RULE.VACCINATION_WELFARE],
        clock: new Date('2026-06-01'),
        pet: dog,
      }),
    ).rejects.toThrow('db read failed');
  });
});