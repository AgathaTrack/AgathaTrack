#!/usr/bin/env node
/**
 * Check, or export for shell scripts, the effective database target.
 *
 *   node scripts/connection-target.js <operation>           check only
 *   node scripts/connection-target.js <operation> --shell   print export lines
 *
 * --shell output contains the password: capture it, never log it.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { ConnectionTargetError, resolveConnectionTarget } from '../lib/db/connectionTarget.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// quiet: dotenv logs to stdout by default, which would corrupt --shell output.
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });
dotenv.config({ quiet: true });

const LIBPQ_SSL_MODES = new Set([
  'disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full',
]);

function quote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function shellExports(target) {
  // psql honours these but the Node driver does not, so they could split the target.
  for (const name of ['PGHOSTADDR', 'PGSERVICE']) {
    if (process.env[name]) {
      throw new ConnectionTargetError(`${name} is not supported by this script; unset it`);
    }
  }
  const values = {
    PGHOST: target.host,
    PGPORT: target.port,
    PGUSER: target.user,
    PGPASSWORD: target.password,
    PGDATABASE: target.database,
    // Always exported, even when empty: dotenv does not override a variable that
    // is already set, so child Node scripts cannot pick up another URL.
    DATABASE_URL: process.env.DATABASE_URL || '',
  };
  if (target.source === 'url') {
    const params = new URL(process.env.DATABASE_URL).searchParams;
    for (const key of params.keys()) {
      if (key !== 'sslmode' && key !== 'host') {
        throw new ConnectionTargetError(
          'DATABASE_URL has a query parameter this script cannot pass to psql; only sslmode and host are supported'
        );
      }
    }
    const sslmode = params.get('sslmode');
    if (sslmode) {
      if (!LIBPQ_SSL_MODES.has(sslmode)) {
        throw new ConnectionTargetError('DATABASE_URL has an sslmode that psql does not support');
      }
      values.PGSSLMODE = sslmode;
    }
  }
  return Object.entries(values).map(([k, v]) => `export ${k}=${quote(v)}`).join('\n');
}

const [operation = 'database operation', mode] = process.argv.slice(2);
try {
  const target = resolveConnectionTarget(operation);
  console.log(mode === '--shell' ? shellExports(target) : `connection-target: OK (${operation})`);
} catch (err) {
  console.error(
    err instanceof ConnectionTargetError ? err.message : 'connection-target: unexpected failure'
  );
  process.exit(1);
}