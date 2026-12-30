import pg from 'pg';

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { createAppPool } from '../../../lib/db/createPool.js';
import {
  ConnectionTargetError,
  resolveConnectionTarget,
} from '../../../lib/db/connectionTarget.js';

const TARGET_KEYS = ['PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'DATABASE_URL'];
const SAVED = {};

function snapshotEnv() {
  for (const key of TARGET_KEYS) {
    SAVED[key] = process.env[key];
  }
}

function restoreEnv() {
  for (const key of TARGET_KEYS) {
    if (SAVED[key] === undefined) delete process.env[key];
    else process.env[key] = SAVED[key];
  }
}

function setTargets(values) {
  for (const key of TARGET_KEYS) {
    if (values[key] === '') delete process.env[key];
    else if (values[key] !== undefined) process.env[key] = values[key];
    else delete process.env[key];
  }
}

function baseUrl(overrides = {}) {
  const host = overrides.host ?? 'localhost';
  const port = overrides.port ?? '5432';
  const user = overrides.user ?? 'user';
  const password = overrides.password ?? 'password';
  const database = overrides.database ?? 'agatha_db';
  let url = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}`;
  if (overrides.omitPort) url += `/${database}`;
  else url += `:${port}/${database}`;
  return url;
}

describe('resolveConnectionTarget (unit)', () => {
  beforeEach(() => {
    snapshotEnv();
    setTargets({
      PGHOST: '',
      PGPORT: '',
      PGUSER: '',
      PGPASSWORD: '',
      PGDATABASE: '',
      DATABASE_URL: '',
    });
    jest.restoreAllMocks();
  });

  afterEach(() => {
    restoreEnv();
  });

  it('resolves PG-only target from explicit PG* variables', () => {
    setTargets({
      PGHOST: 'db.example',
      PGPORT: '5433',
      PGUSER: 'app',
      PGPASSWORD: 'secret',
      PGDATABASE: 'mydb',
    });
    const target = resolveConnectionTarget('test-op');
    expect(target.source).toBe('pg');
    expect(target).toMatchObject({
      host: 'db.example',
      port: 5433,
      user: 'app',
      password: 'secret',
      database: 'mydb',
    });
  });

  it('resolves URL-only target from DATABASE_URL', () => {
    const url = baseUrl({ host: 'urlhost', port: '5444', user: 'urluser', database: 'urldb' });
    setTargets({ DATABASE_URL: url });
    const target = resolveConnectionTarget('test-op');
    expect(target.source).toBe('url');
    expect(target).toMatchObject({
      host: 'urlhost',
      port: 5444,
      user: 'urluser',
      database: 'urldb',
    });
  });

  it('accepts matching PG* and DATABASE_URL', () => {
    const url = baseUrl();
    setTargets({
      PGHOST: 'localhost',
      PGPORT: '5432',
      PGUSER: 'user',
      PGDATABASE: 'agatha_db',
      DATABASE_URL: url,
    });
    expect(() => resolveConnectionTarget('test-op')).not.toThrow();
    expect(resolveConnectionTarget('test-op').source).toBe('url');
  });

  it('uses dev defaults when nothing is set and matches createAppPool options', async () => {
    const target = resolveConnectionTarget('test-op');
    const pool = createAppPool();
    try {
      expect(target.source).toBe('pg');
      expect(target.host).toBe(pool.options.host);
      expect(target.port).toBe(pool.options.port);
      expect(target.user).toBe(pool.options.user);
      expect(target.database).toBe(pool.options.database);
    } finally {
      await pool.end();
    }
  });

  it.each([
    ['PGHOST', 'other-host'],
    ['PGPORT', '5999'],
    ['PGUSER', 'other-user'],
    ['PGDATABASE', 'other_db'],
  ])('throws and names %s when it conflicts alone', (varName, badValue) => {
    const url = baseUrl();
    const values = {
      PGHOST: 'localhost',
      PGPORT: '5432',
      PGUSER: 'user',
      PGDATABASE: 'agatha_db',
      DATABASE_URL: url,
    };
    values[varName] = badValue;
    setTargets(values);
    try {
      resolveConnectionTarget('conflict-op');
      throw new Error('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ConnectionTargetError);
      expect(err.message).toContain(varName);
      expect(err.message).toContain('point to different databases');
    }
  });

  it('lists every conflicting variable in one error', () => {
    const url = baseUrl();
    setTargets({
      PGHOST: 'a',
      PGPORT: '1111',
      PGUSER: 'u2',
      PGDATABASE: 'db2',
      DATABASE_URL: url,
    });
    try {
      resolveConnectionTarget('multi');
      throw new Error('expected throw');
    } catch (err) {
      expect(err.message).toMatch(/PGHOST/);
      expect(err.message).toMatch(/PGPORT/);
      expect(err.message).toMatch(/PGUSER/);
      expect(err.message).toMatch(/PGDATABASE/);
    }
  });

  it('treats host case differences as matching', () => {
    const url = baseUrl({ host: 'LocalHost' });
    setTargets({ PGHOST: 'localhost', DATABASE_URL: url });
    expect(() => resolveConnectionTarget('case')).not.toThrow();
  });

  it('treats localhost and 127.0.0.1 as different hosts', () => {
    const url = baseUrl({ host: '127.0.0.1' });
    setTargets({ PGHOST: 'localhost', DATABASE_URL: url });
    expect(() => resolveConnectionTarget('alias')).toThrow(ConnectionTargetError);
  });

  it('matches percent-encoded database name in URL to PGDATABASE', () => {
    const url = baseUrl({ database: 'my%2Fdb' });
    const decoded = new pg.Client({ connectionString: url }).database;
    setTargets({
      PGHOST: 'localhost',
      PGPORT: '5432',
      PGUSER: 'user',
      PGDATABASE: decoded,
      DATABASE_URL: url,
    });
    expect(() => resolveConnectionTarget('encoded')).not.toThrow();
  });

  it('warns on password-only difference without throwing', () => {
    const url = baseUrl({ password: 'from-url' });
    setTargets({
      PGHOST: 'localhost',
      PGPORT: '5432',
      PGUSER: 'user',
      PGDATABASE: 'agatha_db',
      PGPASSWORD: 'from-pg',
      DATABASE_URL: url,
    });
    const warn = jest.spyOn(console, 'error').mockImplementation(() => {});
    resolveConnectionTarget('pwd-warn');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('PGPASSWORD differs from the DATABASE_URL password')
    );
  });

  it('throws on invalid PGPORT', () => {
    setTargets({ PGPORT: 'nope' });
    expect(() => resolveConnectionTarget('bad-port')).toThrow(ConnectionTargetError);
  });

  it('throws on non-Postgres DATABASE_URL scheme', () => {
    setTargets({ DATABASE_URL: 'mysql://localhost/db' });
    expect(() => resolveConnectionTarget('bad-scheme')).toThrow(/postgres/);
  });

  it('throws on unparseable DATABASE_URL without leaking the value', () => {
    setTargets({ DATABASE_URL: 'postgresql://user@' });
    try {
      resolveConnectionTarget('bad-url');
    } catch (err) {
      expect(err).toBeInstanceOf(ConnectionTargetError);
      expect(err.message).toBe('DATABASE_URL could not be parsed');
      expect(err.message).not.toContain('postgresql://');
    }
  });

  it('never prints secrets in errors or warnings', () => {
    const sentinel = 'SECRET_SENTINEL';
    const url = `postgresql://user:${sentinel}@localhost:5432/agatha_db`;
    setTargets({
      PGHOST: 'wrong',
      PGPASSWORD: sentinel,
      DATABASE_URL: url,
    });
    const warn = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      resolveConnectionTarget('leak-check');
    } catch (err) {
      expect(err.message).not.toContain(sentinel);
      expect(err.message).not.toContain('postgresql://user');
    }
    const warnText = warn.mock.calls.flat().join(' ');
    expect(warnText).not.toContain(sentinel);
    expect(warnText).not.toContain('postgresql://user');
  });

  it('conflicts when explicit PGPORT disagrees with port in DATABASE_URL', () => {
    const url = baseUrl({ port: '5432' });
    setTargets({
      PGHOST: 'localhost',
      PGUSER: 'user',
      PGDATABASE: 'agatha_db',
      PGPORT: '6000',
      DATABASE_URL: url,
    });
    expect(() => resolveConnectionTarget('explicit-port')).toThrow(ConnectionTargetError);
    setTargets({
      PGHOST: 'localhost',
      PGUSER: 'user',
      PGDATABASE: 'agatha_db',
      PGPORT: '5432',
      DATABASE_URL: url,
    });
    expect(() => resolveConnectionTarget('explicit-port-ok')).not.toThrow();
  });
});