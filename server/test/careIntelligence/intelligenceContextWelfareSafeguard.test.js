import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { ELIGIBILITY_RULE } from '../../lib/careIntelligence/eligibility.js';
import { PROFILE_FACT_KIND } from '../../lib/careIntelligence/profileFactSemantics.js';
import { syncPetSafeguardsOnLockedPet } from '../../routes/careIntelligence/safeguardsService.js';
import { syncPetWelfareSuggestions } from '../../routes/careIntelligence/welfare/syncPetWelfareSuggestions.js';
import {
  contextSafeguardCandidate,
  contextWelfareCandidates,
  legacySafeguardCandidate,
  legacyWelfareCandidates,
  matrixDbForCase,
} from './welfareSafeguardGoldenHarness.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const matrix = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'welfareSafeguardGoldenMatrix.json'), 'utf8'),
);
const golden = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'welfareSafeguardGoldenExpected.json'), 'utf8'),
);

describe('buildIntelligenceContext welfare and safeguard (R-035)', () => {
  test('loads safeguard measurements ASC and vaccination summary for welfare rules', async () => {
    const dog = matrix.cases[0].pet;
    const db = matrixDbForCase(matrix.cases[0]);
    const ctxWeight = await buildIntelligenceContext(db, dog.id, {
      rules: [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD],
      clock: new Date(matrix.cases[0].clock),
      pet: dog,
    });
    expect(ctxWeight.weightSafeguardMeasurements).toHaveLength(4);
    expect(ctxWeight.weightSafeguardMeasurements[0].measurement_source).toBe('guardian');

    const ctxWelfare = await buildIntelligenceContext(db, dog.id, {
      rules: [ELIGIBILITY_RULE.VACCINATION_WELFARE],
      clock: new Date(matrix.cases[0].clock),
      pet: dog,
    });
    expect(ctxWelfare.vaccinationSummary.record_count).toBe(0);
    expect(ctxWelfare.facts.vaccination_records.kind).toBe(PROFILE_FACT_KIND.KNOWN);
  });

  test('fact kinds on pet profile fields', async () => {
    const dog = matrix.cases[0].pet;
    const db = matrixDbForCase({ vaccinationRecordCount: 0, weightMeasurements: [] });
    const ctx = await buildIntelligenceContext(db, dog.id, {
      rules: [ELIGIBILITY_RULE.MICROCHIP_WELFARE],
      clock: new Date('2026-06-01'),
      pet: dog,
    });
    expect(ctx.facts.identification_status.kind).toBe(PROFILE_FACT_KIND.EXPLICITLY_NEGATIVE);
    expect(ctx.facts.neuter_status.kind).toBe(PROFILE_FACT_KIND.UNKNOWN);
  });

  test('a failed vaccination read rejects the welfare context build', async () => {
    const failing = {
      query: async (sql) => {
        if (sql.includes('pet_vaccination_records')) throw new Error('db read failed');
        return { rows: [] };
      },
    };
    const pet = matrix.cases[0].pet;
    await expect(
      buildIntelligenceContext(failing, pet.id, {
        rules: [ELIGIBILITY_RULE.VACCINATION_WELFARE],
        clock: new Date('2026-06-01'),
        pet,
      }),
    ).rejects.toThrow('db read failed');
  });

  test('a failed weight_safeguard read rejects the context build', async () => {
    const failing = {
      query: async (sql) => {
        if (sql.includes('FROM weight_entries')) throw new Error('weight read failed');
        return { rows: [] };
      },
    };
    const pet = matrix.cases[0].pet;
    await expect(
      buildIntelligenceContext(failing, pet.id, {
        rules: [ELIGIBILITY_RULE.WEIGHT_SAFEGUARD],
        clock: new Date('2026-06-01'),
        pet,
      }),
    ).rejects.toThrow('weight read failed');
  });
});

describe('golden comparison vs pre-#3150 direct evaluators', () => {
  test('committed baseline metadata matches capture parent', () => {
    expect(golden.baseline_commit).toBe('2cc2d0f3a187e2a3705ce4f599f08033948c366f');
    expect(golden.cases).toHaveLength(matrix.cases.length);
  });

  for (const entry of matrix.cases) {
    const expected = golden.cases.find((c) => c.id === entry.id);
    test(`matrix case ${entry.id} matches golden safeguard and welfare`, async () => {
      expect(expected).toBeDefined();
      const vaccSummary = { record_count: entry.vaccinationRecordCount ?? 0 };
      const legacySafeguard = legacySafeguardCandidate(entry.pet, entry.weightMeasurements);
      const legacyWelfare = legacyWelfareCandidates(entry.pet, vaccSummary);
      expect(legacySafeguard).toEqual(expected.safeguard);
      expect(legacyWelfare).toEqual(expected.welfare);

      const clock = new Date(entry.clock);
      const db = matrixDbForCase(entry);
      const viaContextSafeguard = await contextSafeguardCandidate(
        db,
        entry.pet,
        entry.weightMeasurements,
        clock,
      );
      const viaContextWelfare = await contextWelfareCandidates(
        db,
        entry.pet,
        entry.vaccinationRecordCount,
        clock,
      );
      expect(viaContextSafeguard).toEqual(expected.safeguard);
      expect(viaContextWelfare).toEqual(expected.welfare);
    });
  }
});

describe('sync-level failed required reads (CIM-43)', () => {
  test('syncPetSafeguardsOnLockedPet rejects before DELETE when weight read fails', async () => {
    const pet = { ...matrix.cases[0].pet };
    const sqlLog = [];
    const db = {
      query: async (sql, params) => {
        sqlLog.push(sql);
        if (sql.includes('FROM weight_entries')) throw new Error('weight sync read failed');
        if (sql.includes('care_safeguards')) return { rows: [] };
        if (sql.includes('care_recommendations')) return { rows: [] };
        if (sql.includes('welfare_suggestions')) return { rows: [] };
        if (sql.includes('notifications')) return { rows: [] };
        return { rows: [], rowCount: 0 };
      },
    };
    await expect(
      syncPetSafeguardsOnLockedPet(db, pet, new Date(matrix.cases[0].clock)),
    ).rejects.toThrow('weight sync read failed');
    expect(sqlLog.some((s) => s.includes('DELETE FROM care_safeguards'))).toBe(false);
    expect(sqlLog.some((s) => s.includes('INSERT INTO care_safeguards'))).toBe(false);
  });

  test('syncPetWelfareSuggestions rejects before welfare writes when vaccination read fails', async () => {
    const pet = { ...matrix.cases[0].pet };
    const sqlLog = [];
    const pool = {
      query: async (sql, params) => {
        sqlLog.push(sql);
        if (sql.includes('pet_vaccination_records')) throw new Error('vaccination sync read failed');
        return { rows: [] };
      },
    };
    await expect(syncPetWelfareSuggestions(pool, pet, new Date('2026-06-01'))).rejects.toThrow(
      'vaccination sync read failed',
    );
    expect(sqlLog.some((s) => s.includes('INSERT INTO welfare_suggestions'))).toBe(false);
    expect(sqlLog.some((s) => s.includes("primary_outcome = 'withdrawn'"))).toBe(false);
  });
});