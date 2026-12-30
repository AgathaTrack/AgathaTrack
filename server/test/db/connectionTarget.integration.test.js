import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const DB_A = 'agatha_conn_target_a_ci';
const DB_B = 'agatha_conn_target_b_ci';

function pgEnv(database, extra = {}) {
  const PGUSER = process.env.PGUSER || 'user';
  const PGPASSWORD = process.env.PGPASSWORD || 'password';
  const PGHOST = process.env.PGHOST || 'localhost';
  const PGPORT = process.env.PGPORT || '5432';
  const DATABASE_URL = `postgresql://${encodeURIComponent(PGUSER)}:${encodeURIComponent(PGPASSWORD)}`
    + `@${PGHOST}:${PGPORT}/${database}`;
  return {
    ...process.env,
    APP_ENV: 'ci',
    PGUSER,
    PGPASSWORD,
    PGHOST,
    PGPORT,
    PGDATABASE: database,
    DATABASE_URL,
    ...extra,
  };
}

function run(command, args, env) {
  return spawnSync(command, args, { cwd: repoRoot, env, encoding: 'utf8' });
}

function postgresAvailable() {
  const probe = spawnSync('psql', ['-d', 'postgres', '-tAc', 'SELECT 1'], {
    env: pgEnv('postgres'),
    encoding: 'utf8',
  });
  return probe.status === 0 && probe.stdout.trim() === '1';
}

function dropDatabase(name) {
  run('dropdb', ['--if-exists', name], pgEnv('postgres'));
}

function createDatabase(name) {
  return run('createdb', [name], pgEnv('postgres'));
}

function freshDatabase(name) {
  dropDatabase(name);
  return createDatabase(name);
}

function publicTableCount(database) {
  const result = run(
    'psql',
    ['-d', database, '-tAc', "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'"],
    pgEnv('postgres'),
  );
  return result.status === 0 ? Number(result.stdout.trim()) : NaN;
}

function migrationLedgerCount(database) {
  const result = run(
    'psql',
    ['-d', database, '-tAc', 'SELECT count(*) FROM _migrations'],
    pgEnv(database),
  );
  if (result.status !== 0) return null;
  return Number(result.stdout.trim());
}

function createMarker(database, tableName) {
  run(
    'psql',
    ['-d', database, '-v', 'ON_ERROR_STOP=1', '-c', `CREATE TABLE ${tableName} (id int)`],
    pgEnv(database),
  );
}

function hasMigrationsTable(database) {
  const result = run(
    'psql',
    ['-d', database, '-tAc', "SELECT to_regclass('public._migrations') IS NOT NULL"],
    pgEnv(database),
  );
  return result.stdout.trim() === 't';
}

const pgAvailable = postgresAvailable();
const shouldRun = pgAvailable || process.env.CI;

describe('connection target integration (PostgreSQL)', () => {
  jest.setTimeout(600000);

  beforeAll(() => {
    if (!shouldRun) return;
    freshDatabase(DB_A);
    freshDatabase(DB_B);
  });

  afterAll(() => {
    if (!shouldRun) return;
    dropDatabase(DB_A);
    dropDatabase(DB_B);
  });

  it('bootstrap-db refuses conflict when both databases are empty', () => {
    if (!shouldRun) {
      if (!pgAvailable && process.env.CI) {
        throw new Error('PostgreSQL required in CI for connection target integration tests');
      }
      return;
    }
    expect(freshDatabase(DB_A).status).toBe(0);
    expect(freshDatabase(DB_B).status).toBe(0);

    const env = pgEnv(DB_A, {
      DATABASE_URL: pgEnv(DB_B).DATABASE_URL,
    });
    const result = run('bash', [`${repoRoot}/e2e/scripts/bootstrap-db.sh`], env);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/point to different databases/);
    expect(publicTableCount(DB_A)).toBe(0);
    expect(publicTableCount(DB_B)).toBe(0);
  });

  it('bootstrap-db refuses conflict without mutating stale ledger on B', () => {
    if (!shouldRun) return;
    expect(freshDatabase(DB_A).status).toBe(0);
    expect(freshDatabase(DB_B).status).toBe(0);

    expect(run('bash', [`${repoRoot}/e2e/scripts/bootstrap-db.sh`], pgEnv(DB_B)).status).toBe(0);
    run(
      'psql',
      ['-d', DB_B, '-c', "DELETE FROM _migrations WHERE name >= '100'"],
      pgEnv(DB_B),
    );
    const before = migrationLedgerCount(DB_B);

    const env = pgEnv(DB_A, { DATABASE_URL: pgEnv(DB_B).DATABASE_URL });
    const result = run('bash', [`${repoRoot}/e2e/scripts/bootstrap-db.sh`], env);
    expect(result.status).not.toBe(0);
    expect(publicTableCount(DB_A)).toBe(0);
    expect(migrationLedgerCount(DB_B)).toBe(before);
  });

  it('uat-reset refuses conflict before dropping databases', () => {
    if (!shouldRun) return;
    expect(freshDatabase(DB_A).status).toBe(0);
    expect(freshDatabase(DB_B).status).toBe(0);
    createMarker(DB_A, 'marker_a');
    createMarker(DB_B, 'marker_b');

    const env = pgEnv(DB_A, { DATABASE_URL: pgEnv(DB_B).DATABASE_URL });
    const result = run('bash', [`${repoRoot}/scripts/db/uat-reset.sh`], env);
    expect(result.status).not.toBe(0);
    expect(publicTableCount(DB_A)).toBeGreaterThan(0);
    expect(publicTableCount(DB_B)).toBeGreaterThan(0);
  });

  it('migrate.js status refuses conflict without creating _migrations', () => {
    if (!shouldRun) return;
    expect(freshDatabase(DB_A).status).toBe(0);
    expect(freshDatabase(DB_B).status).toBe(0);

    const env = pgEnv(DB_A, { DATABASE_URL: pgEnv(DB_B).DATABASE_URL });
    const result = spawnSync('node', ['scripts/migrate.js', 'status'], {
      cwd: path.join(repoRoot, 'server'),
      env,
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/point to different databases/);
    expect(hasMigrationsTable(DB_A)).toBe(false);
    expect(hasMigrationsTable(DB_B)).toBe(false);
  });

  it('bootstraps via PG-only, URL-only, and matching settings', () => {
    if (!shouldRun) return;

    const cases = [
      { label: 'pg-only', env: (db) => {
        const env = pgEnv(db);
        delete env.DATABASE_URL;
        return env;
      } },
      { label: 'url-only', env: (db) => {
        const url = pgEnv(db).DATABASE_URL;
        const env = { ...process.env, APP_ENV: 'ci', DATABASE_URL: url };
        for (const key of ['PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE']) {
          delete env[key];
        }
        return env;
      } },
      { label: 'matching', env: (db) => pgEnv(db) },
    ];

    for (const { label, env: buildEnv } of cases) {
      const db = `${DB_A}_${label.replace(/\W/g, '_')}`;
      dropDatabase(db);
      expect(createDatabase(db).status).toBe(0);
      const env = buildEnv(db);
      const first = run('bash', [`${repoRoot}/e2e/scripts/bootstrap-db.sh`], env);
      expect(first.status).toBe(0);
      expect(publicTableCount(db)).toBeGreaterThan(0);
      const second = run('bash', [`${repoRoot}/e2e/scripts/bootstrap-db.sh`], env);
      expect(second.status).toBe(0);
      dropDatabase(db);
    }
  });
});