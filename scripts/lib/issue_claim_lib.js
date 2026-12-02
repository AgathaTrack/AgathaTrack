'use strict';

/**
 * Claim check for `start-work` (#2907 A). A claim is held when the issue carries `busy` and the caller is
 * neither an assignee nor the agent the engine launched for that busy run. Pure: callers pass in the issue
 * labels, assignees, comments and config; this module decides and does no I/O.
 */

/** Latest `v2:launch` / `v2:resume` agent on the issue, from engine comments only when `engineLogins` is given. */
function latestLaunchAgent(comments, engineLogins) {
  const engine = Array.isArray(engineLogins) && engineLogins.length > 0 ? new Set(engineLogins) : null;
  let agent = null;
  for (const comment of comments || []) {
    if (engine && !engine.has(comment?.user?.login)) continue;
    const re = /<!--\s*v2:(?:launch|resume)(?=\s)([^>]*)-->/g;
    let match;
    while ((match = re.exec(comment?.body || '')) !== null) {
      const who = /agent=([\w.-]+)/.exec(match[1]);
      if (who) agent = who[1];
    }
  }
  return agent;
}

/** Every agent id that acts as this login (`login`, `id` or `actsAs` in the pipeline config). */
function callerAgentIds(config, login) {
  if (!login) return [];
  return (config?.agents || [])
    .filter((agent) => [agent.login, agent.id, agent.actsAs].includes(login))
    .map((agent) => agent.id)
    .filter(Boolean);
}

/**
 * @returns {{held: boolean, reason: string, holder: string|null, assignees: string[]}}
 *   reason: `free` (no busy label), `caller-assigned`, `caller-launched` (the engine launched this caller
 *   for the busy run), or `held` (another run or agent holds the issue).
 */
function evaluateClaim({ labels = [], assignees = [], comments = [], callerLogin, callerIds = [], engineLogins = [] }) {
  const logins = [...(assignees || [])];
  if (!(labels || []).includes('busy')) {
    return { held: false, reason: 'free', holder: null, assignees: logins };
  }
  const mine = new Set([callerLogin, ...callerIds].filter(Boolean));
  if (logins.some((login) => mine.has(login))) {
    return { held: false, reason: 'caller-assigned', holder: null, assignees: logins };
  }
  const holder = latestLaunchAgent(comments, engineLogins);
  if (holder && mine.has(holder)) {
    return { held: false, reason: 'caller-launched', holder, assignees: logins };
  }
  return { held: true, reason: 'held', holder, assignees: logins };
}

function describeHold(issueNumber, claim) {
  const who = claim.holder ? `agent ${claim.holder}` : 'another run';
  const assigned = claim.assignees.length ? ` (assignees: ${claim.assignees.join(', ')})` : '';
  return (
    `start-work refused: #${issueNumber} is busy and held by ${who}${assigned}. ` +
    'Nothing was written. If you are taking over, rerun with --force --reason "<why>"; the reason is posted on the issue.'
  );
}

module.exports = { evaluateClaim, callerAgentIds, latestLaunchAgent, describeHold };
