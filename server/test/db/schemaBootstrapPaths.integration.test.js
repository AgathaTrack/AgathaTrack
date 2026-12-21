import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

import { describe, expect, it } from '@jest/globals';

// #3129: the committed canonical.sql must match a database built by the legacy path (v3 baseline +
// migrate.js up), which is what local pre-push and PR startup smoke check with RESET_DB=false.
// A RESET_DB=true run seeds from canonical.sql itself, so it cannot see canonical drift on its own.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function pgEnv(database, extra = {}) {
  const PGUSER = process.env.PGUSER || 'user';
  const PGPASSWORD = process.env.PGPASSWORD || 'password';
  const PGHOST = process.env.PGHOST || 'localhost';
  const PGPORT = process.env.PGPORT || '5432';
  // migrate.js prefers DATABASE_URL (inherited or from server/.env; dotenv never overrides a set
  // variable), so pin it to the disposable database too, or migrations could hit the app database.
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

// Fixed names: no command is built from environment values (CodeQL js/shell-command-constructed-from-input).
const LEGACY_DB = 'agatha_schema_legacy_equiv_ci';
const PATHS_DB = 'agatha_schema_paths_equiv_ci';

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: repoRoot, env, encoding: 'utf8' });
  if (result.status !== 0) {
    // eslint-disable-next-line no-console
    console.error(result.stdout);
    // eslint-disable-next-line no-console
    console.error(result.stderr);
  }
  return result;
}

/** Drops and recreates `database` as an empty database (argument arrays, no shell). */
function freshDatabase(database) {
  const env = pgEnv('postgres');
  const dropped = run('dropdb', ['--if-exists', database], env);
  return dropped.status === 0 ? run('createdb', [database], env) : dropped;
}

/**
 * True when the PostgreSQL server answers. Probes the `postgres` maintenance database, not the app's
 * PGDATABASE: these tests build their own databases, so an empty or unmigrated app database must not skip them.
 */
function postgresAvailable() {
  const probe = spawnSync('psql', ['-d', 'postgres', '-tAc', 'SELECT 1'], { env: pgEnv('postgres'), encoding: 'utf8' });
  return probe.status === 0 && probe.stdout.trim() === '1';
}

describe('PostgreSQL bootstrap paths (legacy migrations vs canonical.sql)', () => {
  jest.setTimeout(600000);

  it('a legacy-bootstrapped database matches canonical with RESET_DB=false (pre-push path)', async () => {
    if (!postgresAvailable()) {
      // Local mock CI — suite skipped when Postgres is absent.
      return;
    }
    const database = LEGACY_DB;
    expect(freshDatabase(database).status).toBe(0);
    expect(run('bash', [`${repoRoot}/scripts/db/bootstrap-legacy-db.sh`], pgEnv(database)).status).toBe(0);

    const result = run(
      'bash',
      [`${repoRoot}/scripts/db/check-schema-equivalence.sh`],
      pgEnv(database, { RESET_DB: 'false' }),
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('schema-equivalence OK');
  });

  it('legacy and canonical bootstrap paths build the same schema', async () => {
    if (!postgresAvailable()) {
      return;
    }
    const database = PATHS_DB;
    expect(freshDatabase(database).status).toBe(0);

    const result = run(
      'bash',
      [`${repoRoot}/scripts/db/check-bootstrap-paths-equivalence.sh`],
      pgEnv(database, { RESET_DB: 'true' }),
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('bootstrap-paths-equivalence OK');
  });
});
