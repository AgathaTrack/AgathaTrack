import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export function intelligenceEvaluationsMigrationSql() {
  return fs.readFileSync(
    path.join(repoRoot, 'db/migrations/109_intelligence_evaluations.sql'),
    'utf8',
  );
}

export function intelligenceEvaluationsDownSql() {
  return fs.readFileSync(
    path.join(repoRoot, 'db/migrations/109_intelligence_evaluations_down.sql'),
    'utf8',
  );
}

export async function applyIntelligenceEvaluationsMigration(db) {
  await db.query(intelligenceEvaluationsMigrationSql());
}

export async function applyIntelligenceEvaluationsDown(db) {
  await db.query(intelligenceEvaluationsDownSql());
}