#!/usr/bin/env node
/**
 * Stateful fake `gh` for the GH-04b merge-coordination tests (production entry points, real git).
 *
 * State lives in the JSON file named by GH_FAKE_STATE; every call is appended to GH_FAKE_LOG.
 * Head revisions of open PRs come from the bare origin repository (state.gitDir), so a real
 * `babysit_sync_base.sh --push` moves the PR head exactly as GitHub would. Responses follow the
 * shapes gh returns: `--json` objects, `--jq` applied through jq, REST arrays and objects.
 *
 * Fault knobs (state.faults):
 *   postLabel: 'error' | 'ignore'        label POST fails, or returns success without applying the label
 *   deleteLabel: 'error'                 label DELETE fails with an HTTP 500
 *   failJsonFields: '<fields>'           `pr view --json <fields>` fails for that exact field list
 *   flipHeadOnJson: { fields, sha }      the head moves to `sha` when that `pr view` field list is read
 *   mergeResponse: '409' | '500'         the merge PUT is refused with that status
 *   mergeLostResponse: true              the merge is recorded, but the response is lost (connection reset)
 *   failMerge: true                      the merge PUT is refused and nothing merges
 *   failLabelRead: true                  reads of an issue's labels fail (HTTP 401)
 * Other knobs: state.threads / state.threadsFromCall / state.threadsToCall (GraphQL review threads),
 *   state.baseTipDate, state.comments, state.prs[n] (number, state, isDraft, baseRefName, headRefName,
 *   labels[], mergeable, statusCheckRollup[]).
 */
'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const args = process.argv.slice(2);
const statePath = process.env.GH_FAKE_STATE;
const logPath = process.env.GH_FAKE_LOG;
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
state.faults = state.faults || {};

function save() {
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
}

function log(line) {
  fs.appendFileSync(logPath, `${line}\n`);
}

function fail(code, message) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function out(value) {
  const jqIndex = args.indexOf('--jq');
  let text;
  if (jqIndex >= 0) {
    const result = spawnSync('jq', ['-r', args[jqIndex + 1]], {
      input: JSON.stringify(value),
      encoding: 'utf8',
    });
    if (result.status !== 0) fail(1, `fake gh: jq failed: ${result.stderr}`);
    text = result.stdout;
  } else {
    text = `${JSON.stringify(value)}\n`;
  }
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
  process.exit(0);
}

function valueAfter(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function fieldPairs() {
  const fields = {};
  for (let i = 0; i < args.length; i += 1) {
    if ((args[i] === '-f' || args[i] === '-F') && args[i + 1] !== undefined) {
      const pair = args[i + 1];
      const eq = pair.indexOf('=');
      if (eq > 0) fields[pair.slice(0, eq)] = pair.slice(eq + 1);
      i += 1;
    }
  }
  return fields;
}

function gitOrigin(gitArgs) {
  const result = spawnSync('git', ['--git-dir', state.gitDir, ...gitArgs], { encoding: 'utf8' });
  if (result.status !== 0) fail(1, `fake gh: git ${gitArgs.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function currentHead(pr) {
  if (state.headOverride) return state.headOverride;
  if (state.gitDir) return gitOrigin(['rev-parse', `refs/heads/${pr.headRefName}`]);
  return pr.headRefOid;
}

function prView(number, jsonFields) {
  const pr = state.prs[String(number)];
  if (!pr) fail(1, `could not find pull request #${number}`);
  if (state.faults.failJsonFields && state.faults.failJsonFields === jsonFields) {
    fail(1, `fake gh: forced failure for pr view --json ${jsonFields}`);
  }
  if (state.faults.flipHeadOnJson && state.faults.flipHeadOnJson.fields === jsonFields) {
    state.headOverride = state.faults.flipHeadOnJson.sha;
    state.faults.flipHeadOnJson = null;
    save();
  }
  return {
    number: pr.number,
    url: `https://github.com/AgathaTrack/AgathaTrack/pull/${pr.number}`,
    state: pr.merged ? 'MERGED' : pr.state,
    isDraft: Boolean(pr.isDraft),
    baseRefName: pr.baseRefName,
    headRefName: pr.headRefName,
    headRefOid: currentHead(pr),
    mergeable: pr.mergeable || 'MERGEABLE',
    labels: pr.labels.map((name) => ({ name })),
    statusCheckRollup: pr.statusCheckRollup || [],
    updatedAt: pr.updatedAt || '2026-12-01T00:00:00Z',
    title: pr.title || `fixture PR #${pr.number}`,
    body: pr.body ?? 'Refs #42',
    comments: (state.comments || []).map((body) => ({ body })),
  };
}

function handlePr() {
  const sub = args[1];
  if (sub === 'view') {
    const fields = valueAfter('--json');
    if (fields === undefined) fail(1, 'fake gh: pr view without --json is not modelled');
    return out(prView(args[2], fields));
  }
  if (sub === 'list') {
    const base = valueAfter('--base');
    const prs = Object.values(state.prs)
      .filter((pr) => pr.state === 'OPEN' && !pr.merged && pr.baseRefName === base)
      .map((pr) => prView(pr.number, 'list'));
    return out(prs);
  }
  if (sub === 'ready') {
    state.prs[args[2]].isDraft = false;
    save();
    return out({});
  }
  if (sub === 'comment') {
    const body = fs.readFileSync(0, 'utf8');
    state.comments = [...(state.comments || []), body];
    save();
    return out({});
  }
  return fail(1, `fake gh: pr ${sub} is not modelled`);
}

function handleGraphql() {
  state.graphqlCalls = (state.graphqlCalls || 0) + 1;
  const from = state.threadsFromCall || 1;
  const to = state.threadsToCall || Number.MAX_SAFE_INTEGER;
  const active = state.threads && state.graphqlCalls >= from && state.graphqlCalls <= to;
  save();
  return out({
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: active ? state.threads : [],
          },
        },
      },
    },
  });
}

function handleApi() {
  const method = (valueAfter('--method') || 'GET').toUpperCase();
  const pathArg = args.find((arg) => arg.startsWith('repos/'));
  if (args.includes('graphql')) return handleGraphql();
  if (!pathArg) return fail(1, 'fake gh: api path not modelled');
  const fields = fieldPairs();

  let match = pathArg.match(/^repos\/[^/]+\/[^/]+\/commits\/[^/]+$/);
  if (match) return out({ commit: { committer: { date: state.baseTipDate || '2020-01-01T00:00:00Z' } } });

  match = pathArg.match(/^repos\/[^/]+\/[^/]+\/compare\/(.+)\.\.\.(.+)$/);
  if (match) {
    const [, base, head] = match;
    if (!state.gitDir) return fail(1, 'fake gh: compare needs gitDir');
    const behind = Number(gitOrigin(['rev-list', '--count', `refs/heads/${head}..refs/heads/${base}`]));
    return out({ status: behind ? 'diverged' : 'ahead', behind_by: behind, ahead_by: 0 });
  }

  match = pathArg.match(/^repos\/[^/]+\/[^/]+\/issues\/(\d+)\/labels(\/merge-lease)?(\?.*)?$/);
  if (match) {
    const number = match[1];
    const pr = state.prs[number];
    if (!pr) return fail(1, `could not find issue #${number}`);
    if (method === 'GET' && state.faults.failLabelRead) return fail(1, 'gh: HTTP 401 Bad credentials (HTTP 401)');
    const isDelete = method === 'DELETE' && match[2];
    if (isDelete) {
      if (state.faults.deleteLabel === 'error') return fail(1, 'gh: HTTP 500 (HTTP 500)');
      if (!pr.labels.includes('merge-lease')) return fail(1, 'gh: Label does not exist (HTTP 404)');
      pr.labels = pr.labels.filter((name) => name !== 'merge-lease');
      save();
      return out([]);
    }
    if (method === 'POST') {
      if (state.faults.postLabel === 'error') return fail(1, 'gh: HTTP 500 (HTTP 500)');
      if (state.faults.postLabel !== 'ignore' && !pr.labels.includes('merge-lease')) {
        pr.labels.push('merge-lease');
        save();
      }
      return out([{ name: 'merge-lease' }]);
    }
    return out(pr.labels.map((name) => ({ name })));
  }

  match = pathArg.match(/^repos\/[^/]+\/[^/]+\/pulls\/(\d+)\/merge$/);
  if (match && method === 'PUT') {
    const pr = state.prs[match[1]];
    if (state.faults.mergeResponse === '409' || fields.sha !== currentHead(pr)) {
      return fail(1, 'gh: Head branch was modified. Review and try the merge again. (HTTP 409)');
    }
    if (state.faults.mergeResponse === '500') return fail(1, 'gh: HTTP 500 (HTTP 500)');
    if (state.faults.failMerge) return fail(1, 'gh: Pull request is not mergeable (HTTP 405)');
    pr.merged = true;
    pr.state = 'CLOSED';
    save();
    if (state.faults.mergeLostResponse) return fail(1, 'gh: connection reset by peer');
    return out({ merged: true, sha: fields.sha });
  }

  match = pathArg.match(/^repos\/[^/]+\/[^/]+\/pulls\/(\d+)$/);
  if (match) {
    const pr = state.prs[match[1]];
    if (!pr) return fail(1, `could not find pull request #${match[1]}`);
    return out({
      number: pr.number,
      merged: Boolean(pr.merged),
      state: pr.merged ? 'closed' : pr.state.toLowerCase(),
      head: { sha: currentHead(pr) },
      requested_reviewers: [],
      created_at: '2020-01-01T00:00:00Z',
    });
  }

  if (/^repos\/[^/]+\/[^/]+\/(pulls\/\d+\/(reviews|comments)|issues\/\d+\/comments)$/.test(pathArg)) {
    return out([]);
  }
  return fail(1, `fake gh: api ${method} ${pathArg} is not modelled`);
}

log(args.join(' '));

const command = args[0];
if (command === '--version') {
  out('gh version 2.89.0 (fake)');
} else if (command === 'repo' && args[1] === 'view') {
  out({ nameWithOwner: 'AgathaTrack/AgathaTrack' });
} else if (command === 'pr') {
  handlePr();
} else if (command === 'api') {
  handleApi();
} else {
  fail(1, `fake gh: ${args.join(' ')} is not modelled`);
}
