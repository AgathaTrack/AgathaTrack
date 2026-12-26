import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(__dirname, '../../../db/migrations/109_intelligence_evaluations.sql');
const downPath = path.resolve(__dirname, '../../../db/migrations/109_intelligence_evaluations_down.sql');

describe('109_intelligence_evaluations migration', () => {
  const sql = fs.readFileSync(migrationPath, 'utf8');
  const downSql = fs.readFileSync(downPath, 'utf8');

  it('creates intelligence_evaluations with family check and pet cascade', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS intelligence_evaluations/);
    expect(sql).toMatch(/PRIMARY KEY \(pet_id, rule_family\)/);
    expect(sql).toMatch(/REFERENCES pets\(id\) ON DELETE CASCADE/);
    expect(sql).toMatch(/rule_family IN \('rhythm', 'safeguard', 'welfare', 's1', 's2'\)/);
  });

  it('down migration drops the metadata table only', () => {
    expect(downSql).toMatch(/DROP TABLE IF EXISTS intelligence_evaluations/);
  });
});