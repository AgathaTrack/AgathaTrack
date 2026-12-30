import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

import { describe, expect, it } from '@jest/globals';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const serverRoot = path.join(repoRoot, 'server');

const SHELL_SCRIPTS = [
  'e2e/scripts/bootstrap-db.sh',
  'scripts/db/bootstrap-legacy-db.sh',
  'scripts/db/uat-reset.sh',
  'scripts/db/uat-refresh-demo.sh',
  'scripts/db/check-bootstrap-paths-equivalence.sh',
  'scripts/db/check-schema-equivalence.sh',
  'scripts/db/regenerate-canonical.sh',
];

const NODE_CLI = [
  ['scripts/migrate.js', 'up'],
  ['scripts/migrate.js', 'status'],
  ['scripts/seed-migration-ledger.js'],
  ['scripts/seed.js'],
  ['db/seeds/truncate-data.js'],
];

function pinnedEnv(extra = {}) {
  return {
    ...process.env,
    APP_ENV: 'ci',
    PGHOST: 'localhost',
    PGPORT: '5432',
    PGUSER: 'user',
    PGPASSWORD: 'password',
    PGDATABASE: 'agatha_conflict_a',
    DATABASE_URL: 'postgresql://user:password@localhost:5432/agatha_conflict_b',
    ...extra,
  };
}

function stubPath(logFile) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conn-guard-stubs-'));
  for (const name of ['psql', 'pg_dump', 'pg_isready']) {
    const stub = path.join(dir, name);
    fs.writeFileSync(
      stub,
      `#!/usr/bin/env bash\necho "stub-${name}" >> "${logFile}"\nexit 9\n`,
      { mode: 0o755 },
    );
  }
  return dir;
}

function runBash(scriptRel, env, logFile) {
  const stubs = stubPath(logFile);
  return spawnSync('bash', [path.join(repoRoot, scriptRel)], {
    cwd: repoRoot,
    env: { ...env, PATH: `${stubs}:${env.PATH || process.env.PATH}` },
    encoding: 'utf8',
  });
}

function runNode(scriptRel, args, env) {
  return spawnSync(process.execPath, [path.join(serverRoot, scriptRel), ...args], {
    cwd: serverRoot,
    env,
    encoding: 'utf8',
  });
}

describe('connection target guards (process)', () => {
  it.each(SHELL_SCRIPTS)('refuses %s before shell tools run', (scriptRel) => {
    const logFile = path.join(os.tmpdir(), `conn-guard-${Date.now()}.log`);
    if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
    const result = runBash(scriptRel, pinnedEnv(), logFile);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/point to different databases/);
    expect(fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '').toBe('');
  });

  it.each(NODE_CLI)('refuses node %s before pool work', (scriptRel, ...args) => {
    const result = runNode(scriptRel, args, pinnedEnv());
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/point to different databases/);
  });

  it('round-trips --shell exports through bash eval for tricky password', () => {
    const password = `p'a $ \`word`;
    const url = `postgresql://user:${encodeURIComponent(password)}@localhost:5432/agatha_eval`;
    const exports = spawnSync(
      process.execPath,
      [path.join(serverRoot, 'scripts/connection-target.js'), 'eval-test', '--shell'],
      {
        cwd: serverRoot,
        env: pinnedEnv({
          PGDATABASE: 'agatha_eval',
          DATABASE_URL: url,
          PGPASSWORD: '',
          PGHOST: '',
          PGPORT: '',
          PGUSER: '',
        }),
        encoding: 'utf8',
      },
    );
    expect(exports.status).toBe(0);
    const evalScript = path.join(os.tmpdir(), `conn-eval-${Date.now()}.sh`);
    fs.writeFileSync(evalScript, `${exports.stdout}\nprintf '%s' "$PGPASSWORD"\n`, { mode: 0o700 });
    const parsed = spawnSync('bash', [evalScript], { encoding: 'utf8' });
    fs.unlinkSync(evalScript);
    expect(parsed.status).toBe(0);
    expect(parsed.stdout).toBe(password);
  });

  it('refuses PGHOSTADDR in --shell mode', () => {
    const env = pinnedEnv({
      PGDATABASE: 'agatha_eval',
      DATABASE_URL: 'postgresql://user:password@localhost:5432/agatha_eval',
      PGHOST: '',
      PGPORT: '',
      PGUSER: '',
      PGPASSWORD: '',
      PGHOSTADDR: '127.0.0.1',
    });
    const result = spawnSync(
      process.execPath,
      [path.join(serverRoot, 'scripts/connection-target.js'), 'shell-addr', '--shell'],
      { cwd: serverRoot, env, encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/PGHOSTADDR/);
  });

  it('refuses PGSERVICE in --shell mode', () => {
    const env = pinnedEnv({
      PGDATABASE: 'agatha_eval',
      DATABASE_URL: 'postgresql://user:password@localhost:5432/agatha_eval',
      PGHOST: '',
      PGPORT: '',
      PGUSER: '',
      PGPASSWORD: '',
      PGSERVICE: 'myservice',
    });
    const result = spawnSync(
      process.execPath,
      [path.join(serverRoot, 'scripts/connection-target.js'), 'shell-svc', '--shell'],
      { cwd: serverRoot, env, encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/PGSERVICE/);
  });

  it('refuses when cwd .env DATABASE_URL conflicts with explicit PG*', () => {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conn-cwd-env-'));
    try {
      const dbB = 'agatha_cwd_env_conflict_b';
      fs.writeFileSync(
        path.join(workDir, '.env'),
        `DATABASE_URL=postgresql://user:password@localhost:5432/${dbB}\n`,
      );
      const env = { ...process.env };
      delete env.DATABASE_URL;
      Object.assign(env, {
        PGHOST: 'localhost',
        PGPORT: '5432',
        PGUSER: 'user',
        PGPASSWORD: 'password',
        PGDATABASE: 'agatha_cwd_env_conflict_a',
      });
      const result = spawnSync(
        process.execPath,
        [path.join(serverRoot, 'scripts/connection-target.js'), 'cwd-env', '--shell'],
        { cwd: workDir, env, encoding: 'utf8' },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/point to different databases/);
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('refuses unsupported DATABASE_URL query parameters for psql export', () => {
    const env = pinnedEnv({
      PGDATABASE: 'agatha_eval',
      DATABASE_URL: 'postgresql://user:password@localhost:5432/agatha_eval?options=-c%20search_path%3Dpublic',
      PGHOST: '',
      PGPORT: '',
      PGUSER: '',
      PGPASSWORD: '',
    });
    const result = spawnSync(
      process.execPath,
      [path.join(serverRoot, 'scripts/connection-target.js'), 'shell-query', '--shell'],
      { cwd: serverRoot, env, encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/query parameter/);
  });
});