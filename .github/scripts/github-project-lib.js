'use strict';

/** Claude Code cloud sessions (`CLAUDE_CODE_REMOTE=true`) get 403 on POST /graphql; Projects v2 has no REST (#3109). */
class GraphqlUnavailableError extends Error {
  constructor(operation) {
    super(`${operation}: GitHub GraphQL is unavailable in a Claude Code session (graphql-unavailable)`);
    Object.assign(this, { name: 'GraphqlUnavailableError', code: 'GRAPHQL_UNAVAILABLE', reason: 'graphql-unavailable', operation });
  }
}
const isClaudeCodeSession = (env = process.env) => env.CLAUDE_CODE_REMOTE === 'true';
const isGraphqlUnavailableError = (error) => error?.code === 'GRAPHQL_UNAVAILABLE';
/** Throws before any fetch in a session; inert in GitHub Actions. An injected graphqlFn is not the endpoint. */
function assertGraphqlAvailable(operation, env = process.env) {
  if (isClaudeCodeSession(env)) throw new GraphqlUnavailableError(operation);
}

async function graphql(token, query, variables = {}) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });

  const payload = await response.json();
  if (!response.ok || payload.errors) {
    throw new Error(
      `GraphQL request failed: ${JSON.stringify(payload.errors || payload, null, 2)}`,
    );
  }
  return payload.data;
}

async function rest(method, path, token, body) {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GitHub REST ${method} ${path} failed (${response.status}): ${text}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

async function fetchIssue(owner, repo, issueNumber, token) {
  assertGraphqlAvailable('fetchIssue');
  const data = await graphql(
    token,
    `query($owner: String!, $repo: String!, $number: Int!) {
      repository(owner: $owner, name: $repo) {
        issue(number: $number) {
          id
          number
          title
          body
          url
          labels(first: 50) { nodes { name } }
          assignees(first: 10) { nodes { login } }
          projectItems(first: 20) {
            nodes {
              id
              project { id }
            }
          }
        }
      }
    }`,
    { owner, repo, number: Number(issueNumber) },
  );

  const issue = data.repository?.issue;
  if (!issue) {
    throw new Error(`Issue #${issueNumber} not found in ${owner}/${repo}`);
  }
  return issue;
}

/** @param {string[]} optionNames */
function suggestStatusOptionNames(statusName, optionNames) {
  const wanted = String(statusName || '').trim().toLowerCase();
  if (!wanted) return [];
  const scored = [];
  for (const name of optionNames) {
    const candidate = String(name).toLowerCase();
    if (candidate === wanted) continue;
    let score = 0;
    if (candidate.includes(wanted) || wanted.includes(candidate)) score += 3;
    for (const word of wanted.split(/\s+/)) {
      if (word.length >= 3 && candidate.includes(word)) score += 1;
    }
    if (score > 0) scored.push({ name, score });
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return scored.slice(0, 3).map((entry) => entry.name);
}

/** @param {string[]} optionNames */
function formatStatusOptionNotFoundError(statusName, statusFieldId, optionNames) {
  const available = optionNames.join(', ') || '(none)';
  const suggestions = suggestStatusOptionNames(statusName, optionNames);
  let message =
    `Status option "${statusName}" not found on project field ${statusFieldId}. ` +
    `Matching is case-insensitive exact. Available (${optionNames.length}): ${available}.`;
  if (suggestions.length > 0) {
    message += ` Closest: ${suggestions.join(', ')}.`;
  }
  message +=
    ' Org `Stage` values are listed in `docs/agent-efficiency/github-issue-workflow.md` (§Stored state). ' +
    'Project **Status** options are configured on the GitHub board; add or rename options there when this fails.';
  return message;
}

async function getStatusOptionId(projectsPat, statusFieldId, statusName) {
  assertGraphqlAvailable('getStatusOptionId');
  const data = await graphql(
    projectsPat,
    `query($fieldId: ID!) {
      node(id: $fieldId) {
        ... on ProjectV2SingleSelectField {
          options { id name }
        }
      }
    }`,
    { fieldId: statusFieldId },
  );

  const options = data.node?.options || [];
  const match = options.find(
    (option) => option.name.toLowerCase() === statusName.toLowerCase(),
  );
  if (!match) {
    throw new Error(formatStatusOptionNotFoundError(statusName, statusFieldId, options.map((option) => option.name)));
  }
  return match.id;
}

function getIssueProjectStatus(item, statusFieldId) {
  for (const fieldValue of item.fieldValues?.nodes || []) {
    if (fieldValue.field?.id === statusFieldId) {
      return fieldValue.name;
    }
  }
  return null;
}

async function ensureProjectItem(issue, projectId, projectsPat) {
  assertGraphqlAvailable('ensureProjectItem');
  const existing = issue.projectItems.nodes.find((item) => item.project.id === projectId);
  if (existing) return existing.id;

  const data = await graphql(
    projectsPat,
    `mutation($projectId: ID!, $contentId: ID!) {
      addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
        item { id }
      }
    }`,
    { projectId, contentId: issue.id },
  );

  return data.addProjectV2ItemById.item.id;
}

async function updateProjectStatus({
  issue,
  projectId,
  statusFieldId,
  statusName,
  projectsPat,
}) {
  assertGraphqlAvailable('updateProjectStatus');
  const itemId = await ensureProjectItem(issue, projectId, projectsPat);
  const optionId = await getStatusOptionId(projectsPat, statusFieldId, statusName);

  await graphql(
    projectsPat,
    `mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
      updateProjectV2ItemFieldValue(
        input: {
          projectId: $projectId
          itemId: $itemId
          fieldId: $fieldId
          value: { singleSelectOptionId: $optionId }
        }
      ) {
        projectV2Item { id }
      }
    }`,
    {
      projectId,
      itemId,
      fieldId: statusFieldId,
      optionId,
    },
  );
}

const PROJECT_ITEMS_PAGE_SIZE = 100;

async function fetchProjectV2Item({ itemId, statusFieldId, projectsPat }) {
  assertGraphqlAvailable('fetchProjectV2Item');
  const data = await graphql(
    projectsPat,
    `query($itemId: ID!) {
      node(id: $itemId) {
        ... on ProjectV2Item {
          id
          fieldValues(first: 20) {
            nodes {
              ... on ProjectV2ItemFieldSingleSelectValue {
                name
                field { ... on ProjectV2SingleSelectField { id name } }
              }
            }
          }
          content {
            ... on Issue {
              id
              number
              title
              body
              url
              state
              labels(first: 30) { nodes { name } }
            }
          }
        }
      }
    }`,
    { itemId },
  );

  const item = data.node;
  if (!item?.content) {
    return null;
  }
  return { projectItemId: item.id, status: getIssueProjectStatus(item, statusFieldId), issue: item.content };
}

const PROJECT_ITEM_FIELD_VALUES_FRAGMENT = `
  fieldValues(first: 30) {
    nodes {
      ... on ProjectV2ItemFieldSingleSelectValue {
        name
        field { ... on ProjectV2SingleSelectField { id name } }
      }
    }
  }
`;

/**
 * Board rows from raw project items. Open issues only unless `includeClosed`: every legacy caller
 * wants open issues; the v2 engine also reads closed ones to reopen an issue closed before Done.
 */
function projectRowsFromItems(items, { statusFieldId, includeClosed = false }) {
  return items
    .map((item) => {
      const issue = item.content;
      if (!issue || (!includeClosed && issue.state !== 'OPEN')) return null;
      return { projectItemId: item.id, status: getIssueProjectStatus(item, statusFieldId), issue };
    })
    .filter(Boolean);
}

function projectRowMatchesRepo(row, owner, repo) {
  const issue = row?.issue;
  if (!issue?.repository) {
    return false;
  }
  return issue.repository.name === repo && issue.repository.owner?.login === owner;
}

/** Optional post-map filter; both `owner` and `repo` must be set. */
function filterRowsByRepository(rows, owner, repo) {
  if (owner == null && repo == null) {
    return rows;
  }
  if (!owner || !repo) {
    throw new Error('listProjectIssues: owner and repo must both be set to filter by repository');
  }
  return rows.filter((row) => projectRowMatchesRepo(row, owner, repo));
}

async function fetchProjectV2ItemNodes({ projectId, projectsPat, graphqlFn = graphql }) {
  if (graphqlFn === graphql) assertGraphqlAvailable('fetchProjectV2ItemNodes');
  const items = [];
  let after = null;
  while (true) {
    const data = await graphqlFn(
      projectsPat,
      `query($projectId: ID!, $after: String) {
        node(id: $projectId) {
          ... on ProjectV2 {
            items(first: ${PROJECT_ITEMS_PAGE_SIZE}, after: $after) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                id
                ${PROJECT_ITEM_FIELD_VALUES_FRAGMENT}
                content {
                  ... on Issue {
                    id
                    number
                    title
                    body
                    url
                    state
                    repository { name owner { login } }
                    labels(first: 30) { nodes { name } }
                  }
                }
              }
            }
          }
        }
      }`,
      { projectId, after },
    );

    const page = data.node?.items;
    const nodes = page?.nodes || [];
    items.push(...nodes);
    if (!page?.pageInfo?.hasNextPage) {
      break;
    }
    after = page.pageInfo.endCursor;
  }
  return items;
}

async function listProjectIssues({
  projectId,
  statusFieldId,
  projectsPat,
  includeClosed = false,
  owner = null,
  repo = null,
  graphqlFn = graphql,
}) {
  if (graphqlFn === graphql) assertGraphqlAvailable('listProjectIssues');
  const items = await fetchProjectV2ItemNodes({ projectId, projectsPat, graphqlFn });
  const rows = projectRowsFromItems(items, { statusFieldId, includeClosed });
  return filterRowsByRepository(rows, owner, repo);
}

async function searchEligibleIssues(owner, repo, token) {
  const q = encodeURIComponent(
    `repo:${owner}/${repo} is:issue is:open label:agent-approved label:human-reviewed -label:busy -label:manual-only -label:blocked`,
  );
  const data = await rest('GET', `/search/issues?q=${q}&per_page=20`, token);
  return data.items || [];
}

async function fetchAllIssueComments(owner, repo, issueNumber, token) {
  const comments = [];
  let page = 1;
  while (true) {
    const batch = await rest(
      'GET',
      `/repos/${owner}/${repo}/issues/${issueNumber}/comments?per_page=100&page=${page}`,
      token,
    );
    if (!batch.length) {
      break;
    }
    comments.push(...batch);
    if (batch.length < 100) {
      break;
    }
    page += 1;
  }
  return comments;
}

async function upsertMarkerComment({
  owner,
  repo,
  issueNumber,
  marker,
  body,
  token,
  match,
}) {
  const comments = await fetchAllIssueComments(owner, repo, issueNumber, token);
  const existing = comments.find(
    (comment) => comment.body?.includes(marker) && (!match || match(comment)),
  );

  if (existing) {
    await rest(
      'PATCH',
      `/repos/${owner}/${repo}/issues/comments/${existing.id}`,
      token,
      { body },
    );
    return existing.id;
  }

  const created = await rest(
    'POST',
    `/repos/${owner}/${repo}/issues/${issueNumber}/comments`,
    token,
    { body },
  );
  return created.id;
}

async function setLabels(owner, repo, issueNumber, add, remove, token) {
  for (const label of remove) {
    await rest(
      'DELETE',
      `/repos/${owner}/${repo}/issues/${issueNumber}/labels/${encodeURIComponent(label)}`,
      token,
    ).catch(() => {});
  }

  if (add.length > 0) {
    await rest('POST', `/repos/${owner}/${repo}/issues/${issueNumber}/labels`, token, {
      labels: add,
    });
  }
}

/**
 * Replace the issue assignee list (empty array clears all assignees).
 */
async function setIssueAssignees(owner, repo, issueNumber, assignees, token) {
  // The assignees sub-resource only supports POST (add) and DELETE (remove);
  // PATCH on the issue replaces the whole list (#2363 review).
  await rest('PATCH', `/repos/${owner}/${repo}/issues/${issueNumber}`, token, {
    assignees: assignees || [],
  });
}

async function assignIssue(owner, repo, issueNumber, assignee, token) {
  await setIssueAssignees(owner, repo, issueNumber, [assignee], token);
}

function parseRepo(repository) {
  const [owner, repo] = repository.split('/');
  if (!owner || !repo) {
    throw new Error(`Invalid GITHUB_REPOSITORY value: ${repository}`);
  }
  return { owner, repo };
}

function hasLabel(issue, labelName) {
  const labels = issue.labels?.nodes || issue.labels || [];
  return labels.some((label) => {
    const name = typeof label === 'string' ? label : label.name;
    return name.toLowerCase() === labelName.toLowerCase();
  });
}

async function reopenIssue(owner, repo, issueNumber, token) {
  await rest('PATCH', `/repos/${owner}/${repo}/issues/${issueNumber}`, token, {
    state: 'open',
  });
}

async function closeIssue(owner, repo, issueNumber, token) {
  await rest('PATCH', `/repos/${owner}/${repo}/issues/${issueNumber}`, token, {
    state: 'closed',
  });
}

async function triggerWorkflowDispatch({
  owner,
  repo,
  workflowFile,
  workflowRef,
  token,
  inputs = {},
}) {
  await rest(
    'POST',
    `/repos/${owner}/${repo}/actions/workflows/${workflowFile}/dispatches`,
    token,
    {
      ref: workflowRef,
      inputs,
    },
  );
}

module.exports = {
  GraphqlUnavailableError, isClaudeCodeSession, isGraphqlUnavailableError, assertGraphqlAvailable,
  graphql,
  rest,
  fetchIssue,
  getStatusOptionId,
  formatStatusOptionNotFoundError,
  suggestStatusOptionNames,
  ensureProjectItem,
  updateProjectStatus,
  fetchProjectV2Item,
  listProjectIssues,
  fetchProjectV2ItemNodes,
  projectRowsFromItems,
  projectRowMatchesRepo,
  filterRowsByRepository,
  PROJECT_ITEMS_PAGE_SIZE,
  searchEligibleIssues,
  fetchAllIssueComments,
  upsertMarkerComment,
  setLabels,
  assignIssue,
  setIssueAssignees,
  reopenIssue,
  closeIssue,
  triggerWorkflowDispatch,
  parseRepo,
  hasLabel,
  getIssueProjectStatus,
};
