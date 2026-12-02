'use strict';

const CURSOR_API_BASE = 'https://api.cursor.com';

/**
 * @param {string} apiKey
 * @returns {Record<string, string>}
 */
function authHeaders(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('cursor_agents_api: API key required');
  }
  return { Authorization: `Bearer ${key}` };
}

/**
 * @param {string} apiKey
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [opts]
 */
async function cursorRequest(apiKey, path, opts = {}) {
  const response = await fetch(`${CURSOR_API_BASE}${path}`, {
    method: opts.method || 'GET',
    headers: {
      ...authHeaders(apiKey),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  return { ok: response.ok, status: response.status, payload, path };
}

/**
 * @param {string} apiKey
 * @param {{ limit?: number, cursor?: string, includeArchived?: boolean }} [opts]
 */
async function listAgents(apiKey, opts = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 100);
  const params = new URLSearchParams({ limit: String(limit) });
  if (opts.cursor) {
    params.set('cursor', opts.cursor);
  }
  if (opts.includeArchived) {
    params.set('includeArchived', 'true');
  }
  return cursorRequest(apiKey, `/v1/agents?${params.toString()}`);
}

/**
 * @param {string} apiKey
 * @param {string} agentId
 */
async function getAgent(apiKey, agentId) {
  return cursorRequest(apiKey, `/v1/agents/${encodeURIComponent(agentId)}`);
}

/**
 * @param {string} apiKey
 * @param {string} agentId
 */
async function archiveAgent(apiKey, agentId) {
  return cursorRequest(apiKey, `/v1/agents/${encodeURIComponent(agentId)}/archive`, {
    method: 'POST',
  });
}

module.exports = {
  CURSOR_API_BASE,
  archiveAgent,
  authHeaders,
  cursorRequest,
  getAgent,
  listAgents,
};