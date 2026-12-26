'use strict';

/**
 * Closed issues the engine may have to reopen (PIPE-V2-D-REOPEN-001): closed as completed while the
 * org `Stage` is still a delivery stage. `Stage` is the lifecycle state. The board `Status` column does
 * not follow it, so an issue is found by either one, then checked on its own fields.
 */

const { rest } = require('../.github/scripts/github-project-lib');
const { canonicalStage } = require('./issue_pipeline_v2_decide');
const { parseIssueFields } = require('./issue_pipeline_v2_fields');

const DELIVERY_STAGES = ['In progress', 'In Main', 'In UAT'];
const DELIVERY_COLUMNS = new Set(DELIVERY_STAGES.map((stage) => stage.toLowerCase()));
const SEARCH_PAGE_SIZE = 100;
const SEARCH_MAX_PAGES = 10; // GitHub search serves at most 1000 results

const columnOf = (row) => String(row.status || '').trim().toLowerCase();

/** The card is on Status Done. */
const onDoneColumn = (row) => columnOf(row) === 'done';

/** Closed as completed, in a delivery stage, and not opted out. */
function closedInDelivery(issue, parsed) {
  const labels = (issue?.labels || []).map((label) => label.name || label);
  return (
    issue?.state === 'closed' &&
    issue.state_reason === 'completed' &&
    DELIVERY_STAGES.includes(canonicalStage(parsed.stage)) &&
    !labels.includes('manual-only')
  );
}

/**
 * Numbers of closed issues whose `Stage` is a delivery stage. The comma list is the only OR form the
 * field qualifier takes, and without `advanced_search` the qualifier silently matches nothing.
 */
async function searchClosedInDelivery({ owner, repo, token, restFn }) {
  const stages = DELIVERY_STAGES.map((stage) => `"${stage}"`).join(',');
  const query = `repo:${owner}/${repo} is:issue is:closed reason:completed field.stage:${stages}`;
  const numbers = [];
  for (let page = 1; page <= SEARCH_MAX_PAGES; page += 1) {
    const payload = await restFn(
      'GET',
      `/search/issues?q=${encodeURIComponent(query)}&advanced_search=true&sort=updated&order=desc&per_page=${SEARCH_PAGE_SIZE}&page=${page}`,
      token,
    );
    if (!Array.isArray(payload?.items)) throw new Error('no item list in the response');
    numbers.push(...payload.items.map((item) => item.number));
    if (payload.incomplete_results) return { numbers, partial: 'GitHub returned incomplete results' };
    if (payload.items.length < SEARCH_PAGE_SIZE) return { numbers, partial: null };
  }
  return { numbers, partial: `more than ${SEARCH_MAX_PAGES * SEARCH_PAGE_SIZE - 1} matches` };
}

/**
 * Tick entries for closed board items that can need reopening. A failed or partial search is reported as
 * a read failure; whatever it found, and the `Status` columns, still apply for that tick.
 */
async function loadClosedEntries({ rows, owner, repo, token, fields, getIssue, readFailures, restFn = rest }) {
  // A card on Done was finished by a person or a release job, whatever its Stage says.
  const closed = rows.filter((row) => row.issue?.state === 'CLOSED' && !onDoneColumn(row));
  const itemIds = new Map(closed.map((row) => [row.issue.number, row.projectItemId]));
  const numbers = new Set(closed.filter((row) => DELIVERY_COLUMNS.has(columnOf(row))).map((row) => row.issue.number));
  if (closed.length > numbers.size) {
    try {
      const search = await searchClosedInDelivery({ owner, repo, token, restFn });
      if (search.partial) readFailures.push({ issue: null, message: `closed-issue Stage search: ${search.partial}` });
      const found = new Set(search.numbers);
      for (const { issue } of closed) if (found.has(issue.number)) numbers.add(issue.number);
    } catch (error) {
      readFailures.push({ issue: null, message: `closed-issue Stage search: ${error?.message ?? String(error)}` });
    }
  }
  const entries = [];
  for (const number of numbers) {
    try {
      const issue = await getIssue(number);
      if (!issue) continue;
      const parsed = parseIssueFields(issue, fields);
      if (!closedInDelivery(issue, parsed)) continue;
      const labels = (issue.labels || []).map((label) => label.name || label);
      entries.push({ number, issue, parsed, stage: parsed.stage, labels, closed: true, projectItemId: itemIds.get(number) });
    } catch (error) {
      readFailures.push({ issue: number, message: error?.message ?? String(error) });
    }
  }
  return entries;
}

module.exports = { closedInDelivery, loadClosedEntries, onDoneColumn };
