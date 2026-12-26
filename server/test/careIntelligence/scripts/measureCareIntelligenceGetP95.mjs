#!/usr/bin/env node
/**
 * Measure p95 latency for the three care-intelligence GET families (500 requests each).
 *
 * Start the API with E2E=1 so createApiLimiter skips throttling (550+ requests/endpoint),
 * or raise API_RATE_LIMIT_MAX for a dedicated benchmark run.
 *
 *   E2E=1 node server/bin/start.js &
 *   node server/test/careIntelligence/scripts/measureCareIntelligenceGetP95.mjs \
 *     --base http://localhost:3000 --token "$TOKEN" --pet-id "$PET_ID"
 */
import { performance } from 'perf_hooks';

const REQUESTS_PER_ENDPOINT = 500;

function parseArgs(argv) {
  const opts = { base: 'http://localhost:3000', token: '', petId: '' };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--base') opts.base = argv[++i];
    else if (argv[i] === '--token') opts.token = argv[++i];
    else if (argv[i] === '--pet-id') opts.petId = argv[++i];
  }
  if (!opts.token || !opts.petId) {
    console.error('Usage: --token <jwt> --pet-id <uuid> [--base http://localhost:3000]');
    process.exit(1);
  }
  return opts;
}

function p95(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.ceil(0.95 * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

const WARMUP_REQUESTS = 50;

async function warmEndpoint(fetchFn) {
  for (let i = 0; i < WARMUP_REQUESTS; i += 1) {
    await fetchFn();
  }
}

async function sampleEndpoint(base, token, petId, path) {
  const url = `${base}/api/pets/${petId}/${path}`;
  await warmEndpoint(async () => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      throw new Error(`${path} warm-up returned ${res.status}`);
    }
    await res.json();
  });
  const durations = [];
  for (let i = 0; i < REQUESTS_PER_ENDPOINT; i += 1) {
    const start = performance.now();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      throw new Error(`${path} returned ${res.status} on iteration ${i}`);
    }
    await res.json();
    durations.push(performance.now() - start);
  }
  const sum = durations.reduce((a, b) => a + b, 0);
  return {
    path,
    count: durations.length,
    mean_ms: Math.round((sum / durations.length) * 100) / 100,
    p95_ms: Math.round(p95(durations) * 100) / 100,
  };
}

async function sampleNotificationsList(base, token) {
  const url = `${base}/api/notifications`;
  await warmEndpoint(async () => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`notifications warm-up returned ${res.status}`);
    await res.json();
  });
  const durations = [];
  for (let i = 0; i < REQUESTS_PER_ENDPOINT; i += 1) {
    const start = performance.now();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      throw new Error(`notifications returned ${res.status} on iteration ${i}`);
    }
    await res.json();
    durations.push(performance.now() - start);
  }
  const sum = durations.reduce((a, b) => a + b, 0);
  return {
    path: 'notifications',
    count: durations.length,
    mean_ms: Math.round((sum / durations.length) * 100) / 100,
    p95_ms: Math.round(p95(durations) * 100) / 100,
  };
}

async function sampleUnreadCount(base, token) {
  const url = `${base}/api/notifications/unread-count`;
  await warmEndpoint(async () => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`unread-count warm-up returned ${res.status}`);
    await res.json();
  });
  const durations = [];
  for (let i = 0; i < REQUESTS_PER_ENDPOINT; i += 1) {
    const start = performance.now();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      throw new Error(`unread-count returned ${res.status} on iteration ${i}`);
    }
    await res.json();
    durations.push(performance.now() - start);
  }
  const sum = durations.reduce((a, b) => a + b, 0);
  return {
    path: 'notifications/unread-count',
    count: durations.length,
    mean_ms: Math.round((sum / durations.length) * 100) / 100,
    p95_ms: Math.round(p95(durations) * 100) / 100,
  };
}

const opts = parseArgs(process.argv);
const petPaths = ['care-recommendations', 'care-safeguards', 'welfare-suggestions'];
const results = [];
for (const path of petPaths) {
  results.push(await sampleEndpoint(opts.base, opts.token, opts.petId, path));
}
results.push(await sampleNotificationsList(opts.base, opts.token));
results.push(await sampleUnreadCount(opts.base, opts.token));
console.log(JSON.stringify({ requests_per_endpoint: REQUESTS_PER_ENDPOINT, results }, null, 2));