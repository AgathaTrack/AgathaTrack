/**
 * One-shot golden capture for 01B AAT remediation.
 * Run from repo root: node server/test/careIntelligence/scripts/captureWelfareSafeguardGolden.mjs
 * Baseline: pre-01B-welfare wiring at merge parent 2cc2d0f3 (main before #3150).
 */
import { readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

import { evaluateWeightSafeguard } from '../../../routes/careIntelligence/weightSafeguardEvaluator.js';
import { weightContextFromPetRow } from '../../../lib/careIntelligence/provenance.js';
import { evaluateMicrochipWelfare } from '../../../routes/careIntelligence/welfare/microchipWelfareEvaluator.js';
import { evaluateNeuterWelfare } from '../../../routes/careIntelligence/welfare/neuterWelfareEvaluator.js';
import { evaluateVaccinationWelfare } from '../../../routes/careIntelligence/welfare/vaccinationWelfareEvaluator.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const matrixPath = join(__dirname, '..', 'fixtures', 'welfareSafeguardGoldenMatrix.json');

const matrix = JSON.parse(readFileSync(matrixPath, 'utf8'));

function legacySafeguard(pet, measurements) {
  return evaluateWeightSafeguard({
    pet,
    measurements: measurements.map((row) => ({
      weight: Number(row.weight),
      unit: row.unit || 'kg',
      date: row.date,
      measurement_source: row.measurement_source,
    })),
    weightContext: weightContextFromPetRow(pet),
  });
}

function legacyWelfare(pet, vaccinationSummary) {
  return {
    microchip: evaluateMicrochipWelfare(pet),
    neuter: evaluateNeuterWelfare(pet),
    vaccination: evaluateVaccinationWelfare(pet, { vaccinationSummary }),
  };
}

function stableCandidate(candidate) {
  if (!candidate) return null;
  const copy = { ...candidate };
  delete copy.evidence;
  if (candidate.evidence) {
    copy.evidence = {
      measurement_count: candidate.evidence.measurement_count ?? null,
      direction: candidate.evidence.direction ?? null,
      classification: candidate.evidence.classification ?? null,
      delta_pct: candidate.evidence.delta_pct ?? null,
    };
  }
  return copy;
}

const golden = {
  baseline_commit: '2cc2d0f3a187e2a3705ce4f599f08033948c366f',
  captured_at: new Date().toISOString(),
  cases: matrix.cases.map((entry) => {
    const vaccSummary = entry.vaccinationSummary ?? { record_count: entry.vaccinationRecordCount ?? 0 };
    return {
      id: entry.id,
      safeguard: stableCandidate(legacySafeguard(entry.pet, entry.weightMeasurements || [])),
      welfare: Object.fromEntries(
        Object.entries(legacyWelfare(entry.pet, vaccSummary)).map(([k, v]) => [k, stableCandidate(v)]),
      ),
    };
  }),
};

const outPath = join(__dirname, '..', 'fixtures', 'welfareSafeguardGoldenExpected.json');
writeFileSync(outPath, `${JSON.stringify(golden, null, 2)}\n`);
console.log(`Wrote ${outPath} (${golden.cases.length} cases)`);