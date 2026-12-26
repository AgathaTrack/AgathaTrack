#!/usr/bin/env node
'use strict';

/**
 * Pipeline v2 verdict CLI (#2428, PIPE-V2-D-REV3-010, -011). Reads PIPELINE_AGENT_ID and
 * PIPELINE_RUN_NONCE from the run's environment; the agent never types the nonce.
 *
 *   read                          print `hash=<h>` and the issue body
 *   edit --from <h> --file <p>    replace the body, then post a claim with the run's commit
 *   spec up --hash <h>            post the spec verdict: reveals the nonce (do this last)
 *   review up|down --hash <h>     post the review verdict: reveals the nonce (do this last)
 *   done complete|handoff         post the completion verdict of a delivery, babysit or intent-review run:
 *                                 `complete` = the run finished its stage; `handoff` = it leaves `busy`
 *                                 set for a babysit fallback. Reveals the nonce (do this last).
 *
 * One verdict per run: the nonce is revealed once, and only the first reveal counts. `spec`, `review` and
 * `done` refuse (exit 1, nothing posted) when the run already posted a verdict, or when the issue comments
 * cannot all be read (PIPE-V2-D-REV3-013, #3136). A comment or a reaction is not completion evidence
 * on a shared login (PIPE-V2-D-REV3-011, -004; PIPE-V2-D-DONE-001).
 */

// CLI only — before any GitHub fetch: sandbox egress needs NODE_USE_ENV_PROXY at process start.
if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const fs = require('node:fs');
const { bodySha } = require('./issue_pipeline_v2_hash');
const { rest, parseRepo } = require('../.github/scripts/github-project-lib');
const { commitOf } = require('./issue_pipeline_v2_secrets');
const { buildAttestationMarker } = require('./lib/delivery_dod');
const { loadConfig, agentActsAs } = require('./issue_pipeline_v2_config');
const {
  getVerifiedLaunch,
  resolveDoorbellLifecycles,
  isLaunchConfirmedForCommit,
} = require('./issue_pipeline_v2_doorbell_launch');
const { evaluateDoneHandoffGuard } = require('./lib/pipeline_done_handoff_guard');
const { assertNoPriorVerdict } = require('./lib/pipeline_verdict_once');

const AWAIT_LAUNCH_TIMEOUT_MS = 5 * 60 * 1000;
const AWAIT_LAUNCH_POLL_MS = 5000;
const AWAIT_LAUNCH_MAX_COMMENT_PAGES = 10;
const VERDICT_LOOKUP_MAX_PAGES = 50;

function requireEnv(name, env = process.env) {
  const value = env[name];
  if (!value) throw new Error(`missing ${name}`);
  return value;
}

function buildClaimComment({ agentId, commit, hash }) {
  return [`<!-- v2:claim agent=${agentId} kind=edit hash=${hash} commit=${commit} -->`, `Edited the body to \`${hash}\`.`].join('\n');
}

function buildVerdictComment({ agentId, nonce, kind, hash, value }) {
  return [
    `<!-- v2:verdict agent=${agentId} nonce=${nonce} kind=${kind} hash=${hash} value=${value} -->`,
    `\`${kind}\` \`${value}\` for hash \`${hash}\`.`,
  ].join('\n');
}

/**
 * The completion verdict. It names the run the same way a vote does (`agent=… nonce=…`), so the verify
 * step accepts it on a shared login. It has no `hash=`: it closes the run, it does not vote on a body.
 * The engine's verdict parser reads only `kind=spec|review`, so this line is never counted as a vote.
 */
function buildDoneComment({ agentId, nonce, value, attestation, pr }) {
  // `pr=` is machine-readable (PIPE-V2-D-3106-002); the prose line below is for humans only.
  const prAttr = pr ? ` pr=${pr}` : '';
  return [
    `<!-- v2:verdict agent=${agentId} nonce=${nonce} kind=done value=${value}${prAttr} -->`,
    attestation ? buildAttestationMarker(attestation) : `\`done\` \`${value}\`.`,
    pr ? `Delivery PR #${pr}` : null,
  ].filter(Boolean).join('\n');
}

function issueApi(repo, number) {
  const { owner, repo: name } = parseRepo(repo);
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/issues/${number}`;
  return {
    authenticatedLogin: async (token) => (await rest('GET', '/user', token)).login,
    body: async (token) => (await rest('GET', base, token)).body || '',
    setBody: (token, body) => rest('PATCH', base, token, { body }),
    comment: (token, body) => rest('POST', `${base}/comments`, token, { body }),
    // `strict`: every page must read, and a list cut off at `maxPages` throws instead of returning a prefix.
    listComments: async (token, { maxPages = AWAIT_LAUNCH_MAX_COMMENT_PAGES, strict = false } = {}) => {
      const out = [];
      for (let page = 1; page <= maxPages; page += 1) {
        const batch = await rest('GET', `${base}/comments?per_page=100&page=${page}`, token);
        if (!Array.isArray(batch)) {
          if (strict) throw new Error(`comments page ${page} did not return a list`);
          break;
        }
        out.push(...batch);
        if (batch.length < 100) return out;
      }
      if (strict) {
        // Every page was full: one more page tells "exactly the cap" from "more than the cap".
        const next = await rest('GET', `${base}/comments?per_page=100&page=${maxPages + 1}`, token);
        if (!Array.isArray(next) || next.length > 0) throw new Error(`more than ${maxPages * 100} comments`);
      }
      return out;
    },
  };
}

function isVersionedDoorbellRun(env = process.env) {
  return String(env.PIPELINE_DOORBELL_V2 || '') === '1';
}

async function awaitLaunchConfirmation({ api, token, agentId, stage, commit, engineLogins, sleepMs = AWAIT_LAUNCH_POLL_MS, deadline = Date.now() + AWAIT_LAUNCH_TIMEOUT_MS }) {
  while (Date.now() < deadline) {
    const comments = await api.listComments(token);
    const life = resolveDoorbellLifecycles({ comments, engineLogins }).get(commit);
    if (life?.state === 'failed' || life?.state === 'invalid') {
      throw new Error(`launch not confirmed: ${life.state}`);
    }
    if (isLaunchConfirmedForCommit({ comments, engineLogins, commit, agent: agentId, stage })) {
      return getVerifiedLaunch({ comments, engineLogins, commit });
    }
    await new Promise((resolve) => setTimeout(resolve, sleepMs));
  }
  throw new Error('launch confirmation timeout');
}

async function ensureLaunchConfirmed(api, token, config, env) {
  if (!isVersionedDoorbellRun(env)) return;
  const agentId = requireEnv('PIPELINE_AGENT_ID', env);
  const nonce = requireEnv('PIPELINE_RUN_NONCE', env);
  const stage = env.PIPELINE_STAGE;
  if (!stage) throw new Error('missing PIPELINE_STAGE for versioned doorbell');
  const commit = commitOf(nonce);
  await awaitLaunchConfirmation({
    api,
    token,
    agentId,
    stage,
    commit,
    engineLogins: config.engine.logins,
  });
}

async function assertRunIdentity(api, token, config, agentId) {
  const expected = agentActsAs(config, agentId);
  if (!expected) throw new Error(`unknown pipeline agent: ${agentId}`);
  const login = await api.authenticatedLogin(token);
  if (login?.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(`pipeline agent ${agentId} must use GitHub account ${expected}; token authenticates as ${login || '(unknown)'}`);
  }
}

async function main(args = process.argv.slice(2), env = process.env) {
  const flag = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const [cmd, sub] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  const repo = env.GITHUB_REPOSITORY;
  const number = Number(env.PIPELINE_ISSUE || env.ISSUE_NUMBER);
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!repo || !number || !token) throw new Error('needs GITHUB_REPOSITORY, PIPELINE_ISSUE and a token');
  const api = issueApi(repo, number);

  if (cmd === 'read') {
    const body = await api.body(token);
    process.stdout.write(`hash=${bodySha(body)}\n\n${body}`);
    return;
  }

  if (cmd === 'await-launch') {
    const agentId = requireEnv('PIPELINE_AGENT_ID', env);
    const nonce = requireEnv('PIPELINE_RUN_NONCE', env);
    const stage = requireEnv('PIPELINE_STAGE', env);
    const config = loadConfig();
    await assertRunIdentity(api, token, config, agentId);
    await awaitLaunchConfirmation({
      api,
      token,
      agentId,
      stage,
      commit: commitOf(nonce),
      engineLogins: config.engine.logins,
    });
    return;
  }

  const kinds = { spec: ['up'], review: ['up', 'down'], done: ['complete', 'handoff'] };
  if (cmd !== 'edit' && !kinds[cmd]?.includes(sub)) {
    throw new Error(`unknown command: ${cmd} ${sub || ''}`.trim());
  }
  const agentId = requireEnv('PIPELINE_AGENT_ID', env);
  const nonce = requireEnv('PIPELINE_RUN_NONCE', env);
  const config = loadConfig();
  await assertRunIdentity(api, token, config, agentId);
  await ensureLaunchConfirmed(api, token, config, env);

  if (cmd === 'edit') {
    const from = flag('from');
    const file = flag('file');
    if (!from || !file) throw new Error('edit requires --from <hash> and --file <path>');
    if (bodySha(await api.body(token)) !== from) throw new Error('body changed since you read it; run read again');
    const next = fs.readFileSync(file, 'utf8');
    if (bodySha(next) === from) throw new Error('the file matches the current body; nothing to edit');
    await api.setBody(token, next);
    const hash = bodySha(await api.body(token));
    if (hash !== bodySha(next)) throw new Error('body changed after the write; no claim posted');
    await api.comment(token, buildClaimComment({ agentId, commit: commitOf(nonce), hash }));
    return;
  }

  await assertNoPriorVerdict({
    listComments: () => api.listComments(token, { maxPages: VERDICT_LOOKUP_MAX_PAGES, strict: true }),
    nonce,
  });

  if (cmd === 'done') {
    if (sub === 'handoff') {
      await evaluateDoneHandoffGuard({ repo, issueNumber: number, token, env });
    }
    const file = flag('dod-evidence');
    if (args.includes('--dod-evidence') && (!file || sub !== 'complete')) {
      throw new Error('--dod-evidence requires done complete and a JSON file');
    }
    const attestation = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    const pr = flag('pr');
    if (args.includes('--pr') && (sub !== 'complete' || !/^[1-9]\d*$/.test(pr))) {
      throw new Error('--pr requires done complete and a merged PR number');
    }
    await api.comment(token, buildDoneComment({ agentId, nonce, value: sub, attestation, pr }));
    return;
  }
  const hash = flag('hash');
  if (!hash) throw new Error('--hash is required');
  if (bodySha(await api.body(token)) !== hash) throw new Error('body changed since you read it; run read again');
  await api.comment(token, buildVerdictComment({ agentId, nonce, kind: cmd, hash, value: sub }));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {
  main,
  buildVerdictComment,
  buildClaimComment,
  buildDoneComment,
  awaitLaunchConfirmation,
  isVersionedDoorbellRun,
  evaluateDoneHandoffGuard,
};
