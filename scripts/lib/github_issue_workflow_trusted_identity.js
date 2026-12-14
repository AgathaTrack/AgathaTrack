'use strict';

const { resolveAgent } = require('../issue_pipeline_v2_config');

/** Pipeline engine logins plus every agent `actsAs` login (lowercase). */
function pipelineTrustedLogins(config) {
  const out = new Set();
  for (const login of config?.engine?.logins || []) {
    if (login) {
      out.add(String(login).toLowerCase());
    }
  }
  for (const agent of config?.agents || []) {
    const actsAs = agent?.actsAs || agent?.login;
    if (actsAs) {
      out.add(String(actsAs).toLowerCase());
    }
    if (agent?.login) {
      out.add(String(agent.login).toLowerCase());
    }
  }
  return out;
}

function isPipelineTrustedLogin(login, config) {
  if (!login) {
    return false;
  }
  return pipelineTrustedLogins(config).has(String(login).toLowerCase());
}

/** True when `login` is the `actsAs` user for a configured pipeline agent id. */
function actsAsForAgentId(config, agentId) {
  const agent = resolveAgent(config, agentId);
  return agent?.actsAs || agent?.login || null;
}

module.exports = {
  pipelineTrustedLogins,
  isPipelineTrustedLogin,
  actsAsForAgentId,
};