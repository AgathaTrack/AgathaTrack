/**
 * Resolves the one database that write tooling will use, and refuses when the
 * PG* variables and DATABASE_URL explicitly disagree (D-DB-2, #3323).
 * Never put a value from DATABASE_URL or PGPASSWORD in an error message.
 */
import pg from 'pg';

const DEFAULTS = {
  host: 'localhost',
  port: 5432,
  user: 'user',
  password: 'password',
  database: 'agatha_db',
};

const TARGET_FIELDS = [
  ['host', 'PGHOST'],
  ['port', 'PGPORT'],
  ['user', 'PGUSER'],
  ['database', 'PGDATABASE'],
];

export class ConnectionTargetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConnectionTargetError';
  }
}

function parsePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConnectionTargetError('PGPORT is not a valid port number');
  }
  return port;
}

function targetFromUrl(connectionString) {
  if (!/^postgres(ql)?:\/\//i.test(connectionString)) {
    throw new ConnectionTargetError('DATABASE_URL must start with postgres:// or postgresql://');
  }
  let client;
  try {
    // Constructing a Client does not connect. It applies the driver's own rules,
    // including inheriting PG* values for parts the URL leaves out.
    client = new pg.Client({ connectionString });
  } catch {
    // The driver's error can contain the URL, so do not chain or print it.
    throw new ConnectionTargetError('DATABASE_URL could not be parsed');
  }
  const { host, port, user, database, password } = client;
  if (!host || !port || !user || !database) {
    throw new ConnectionTargetError(
      'DATABASE_URL must identify a host, port, user and database'
    );
  }
  return { host, port, user, database, password: password ?? '' };
}

function sameValue(field, a, b) {
  if (field === 'port') return Number(a) === Number(b);
  if (field === 'host') return String(a).toLowerCase() === String(b).toLowerCase();
  return String(a) === String(b);
}

/**
 * Reads process.env. Call it after dotenv has loaded and before opening a pool.
 * @param {string} operation name shown in the error
 */
export function resolveConnectionTarget(operation) {
  const env = process.env;
  if (env.PGPORT) parsePort(env.PGPORT);

  if (!env.DATABASE_URL) {
    return {
      source: 'pg',
      host: env.PGHOST || DEFAULTS.host,
      port: parsePort(env.PGPORT || DEFAULTS.port),
      user: env.PGUSER || DEFAULTS.user,
      password: env.PGPASSWORD || DEFAULTS.password,
      database: env.PGDATABASE || DEFAULTS.database,
    };
  }

  const target = targetFromUrl(env.DATABASE_URL);
  const conflicts = TARGET_FIELDS.filter(
    ([field, name]) => env[name] && !sameValue(field, env[name], target[field])
  ).map(([, name]) => name);

  if (conflicts.length > 0) {
    throw new ConnectionTargetError(
      `Refusing ${operation}: ${conflicts.join(', ')} and DATABASE_URL point to different ` +
        'databases. Nothing was written. Check the shell environment and server/.env, then ' +
        'make them match or unset one of them.'
    );
  }
  if (env.PGPASSWORD && target.password && env.PGPASSWORD !== target.password) {
    console.error(
      `WARNING ${operation}: PGPASSWORD differs from the DATABASE_URL password; using DATABASE_URL.`
    );
  }
  return { source: 'url', ...target };
}