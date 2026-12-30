#!/usr/bin/env node
'use strict';

/**
 * Pipeline v2 runner (#2385, run A). Reads the Pawpet board, builds facts per issue, calls
 * `decide()` and logs the action. Writes happen only in `on` mode with a token that is the configured engine identity.
 */

const { fetchProjectV2Item, listProjectIssues, rest, parseRepo } = require('../.github/scripts/github-project-lib');
const { resolvePipelineMode } = require('./issue_pipeline_v2_mode');
const { bodySha } = require('./issue_pipeline_v2_hash');
const { randomNonceHex } = require('./issue_pipeline_v2_secrets');
const {
  agentLogins,
  applyOwnerAssigneeOverride,
  applyWipOverride,
  loadConfig,
  startableIds,
} = require('./issue_pipeline_v2_config');
const { validatePipelineDispatch, resolveRunMode } = require('./issue_pipeline_v2_dispatch');
const { decide, canonicalStage, PIPELINE_AUTHORS } = require('./issue_pipeline_v2_decide');
const { launchAllowedByGoLabel, buildTickScopeEnv, prepareTickAction } = require('./lib/pipeline_v2_scope');
const { loadOrgFields, parseIssueFields } = require('./issue_pipeline_v2_fields');
const {
  deliveryMethod,
  deliveryMethodProgrammeMismatch,
  deriveLaunchFacts,
  launchIssue,
  doorbellRingFailed,
} = require('./issue_pipeline_v2_launch');
const {
  deployContains,
  deriveDeliveryFacts,
  deriveResumedExitSilent,
  latestDeploySha,
  listLinkedPrs,
  loadMergedPrChangedPaths,
  normalizeListLinkedPrsResult,
  reopenedByEngine,
} = require('./issue_pipeline_v2_release');
const { listUnlinkedOpenPipelinePrs } = require('./lib/pipeline_unlinked_open_prs');
const { followUpDepth, parseFollowUp } = require('./issue_pipeline_v2_intent');
const { umbrellaRollup, makeStageReader } = require('./issue_pipeline_v2_umbrella');
const { deriveAatState } = require('./issue_pipeline_v2_acceptance');
const { applyAction, buildWrites } = require('./issue_pipeline_v2_apply');
const { checkEngineIdentity, writesAllowed } = require('./issue_pipeline_v2_identity');
const {
  deriveSpecFacts,
  latestHumanComment,
  wokenCommentIds,
  listIssueComments,
} = require('./issue_pipeline_v2_comments');
const { deriveReviewFacts } = require('./issue_pipeline_v2_review');
const { readReviewDebtSince } = require('./issue_pipeline_v2_review_debt');
const { fetchBodyEdits, fetchCommentEditor, fetchIssueBlockedBy, logGraphqlSkip } = require('./issue_pipeline_v2_graphql');
const { memoComments, countEngineWip, lastAssignedAgent } = require('./issue_pipeline_v2_tick_facts');
const { maybeEnrichInProgressLaunch } = require('./lib/pipeline_launch_runner_status');
const { noopBlockedBy } = require('./issue_pipeline_v2_test_fixtures');
const { planRounds } = require('./issue_pipeline_v2_round_plan');
const { deriveHoldFacts, sinceRelease, isEngineHold } = require('./issue_pipeline_v2_holds');
const { BEFORE_MAIN_STAGES } = require('./issue_pipeline_v2_decide');
const { DELIVERY_RECORDED_LABEL, newestTrustedDeliveredPr } = require('./lib/github_issue_workflow_delivery_recorded');
const { isLightPlanIssue, lightPlanStart, unrecordedReleasePr } = require('./lib/pipeline_light_plan_start');
const { loadClosedEntries } = require('./issue_pipeline_v2_closed_entries');
const RELEASE_STAGES = new Set(['In progress', 'In Main', 'In UAT']);

function mode() {
  return resolvePipelineMode(process.env.ISSUE_PIPELINE_V2);
}

/** Facts available from the issue itself; later phases add comments, reactions and PRs. */
function buildBaseFacts({ issue, parsed, onBoard, wip, now, runMode, mission }) {
  const facts = {
    mode: runMode,
    now,
    onBoard,
    labels: (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name)),
    stage: parsed.stage,
    blocked: parsed.blocked,
    bodyHash: bodySha(issue.body),
    wip,
    mission: mission || 'board',
    assignees: (issue.assignees || []).map((a) => a.login),
  };
  if (parsed.acceptance !== undefined) facts.acceptance = parsed.acceptance;
  if (parsed.acceptanceFailReason !== undefined) facts.acceptanceFailReason = parsed.acceptanceFailReason;
  return facts;
}

/** Last editors of edited engine-authored comments (GraphQL), keyed by comment node id. */
async function resolveEditors({ comments, config, token, io }) {
  const editors = {};
  for (const comment of comments) {
    const edited = comment.updated_at && comment.updated_at !== comment.created_at;
    const byEngine = config.engine.logins.includes(comment.user?.login);
    if (edited && byEngine && /<!--\s*v2:(spec|review)-request/.test(comment.body || '')) {
      editors[comment.node_id] = await (io.fetchCommentEditor || fetchCommentEditor)({
        nodeId: comment.node_id,
        token,
      });
    }
  }
  return editors;
}

/**
 * Facts for In progress, In Main and In UAT: linked PRs, checklist, markers, and (only when the
 * stage needs it) what UAT or production has deployed. Deploy lookups are memoised per tick.
 */
async function buildReleaseFacts({ owner, repo, entry, canonical, comments, config, token, io, now = Date.now(), runMode }) {
  const linked = await (io.listLinkedPrs || listLinkedPrs)({
    owner,
    repo,
    issueNumber: entry.number,
    token,
    comments,
    stage: canonical,
    searchMemo: io.searchMemo,
  });
  const { prs, busyReleasedAt } = normalizeListLinkedPrsResult(linked);
  const labels = (entry.issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
  const openPipelinePrs = prs.filter((pr) => pr.state === 'open' && PIPELINE_AUTHORS.has(pr.author));
  const babysitOpenPrs = openPipelinePrs.filter((pr) => pr.autoBabysit);
  const deliveryBundle = deriveDeliveryFacts({ issue: entry.issue, prs, comments, engineLogins: config.engine.logins, config });
  let facts = {
    body: entry.issue.body,
    deliveryMethod: deliveryMethod(entry.issue.body),
    linkedPrs: prs,
    ...deliveryBundle,
    delivery: {
      ...deliveryBundle.delivery,
      unrecordedReleasePr: unrecordedReleasePr({ prs, comments, config }),
      busyReleasedAt,
      resumedExitSilent: deriveResumedExitSilent(comments, config.engine.logins),
    },
    deliveryLaunchAgentId: require('./issue_pipeline_v2_launch').newestDeliveryLaunchAgentId({
      comments,
      engineLogins: config.engine.logins,
    }),
    launch: deriveLaunchFacts({
      comments,
      engineLogins: config.engine.logins,
      labels,
      attempts: entry.parsed.attempts,
    }),
    babysitOpenPrs: babysitOpenPrs.length,
    shipLeaseFresh: false,
    unlinkedBabysitOpenPrs: 0,
  };
  facts = await maybeEnrichInProgressLaunch(facts, {
    runMode,
    canonical,
    owner,
    repo,
    token,
    config,
    comments,
    engineLogins: config.engine.logins,
    io,
  });
  const { isFreshShipLease } = require('./issue_pipeline_v2_ship_lease');
  facts.shipLeaseFresh = isFreshShipLease({ comments, now, stage: canonical, labels });
  if (canonical === 'In progress' && facts.delivery?.busy
    && !facts.delivery.openLinkedPrs && !facts.launch.runId) {
    const unlinked = await (io.listUnlinkedOpenPipelinePrs || listUnlinkedOpenPipelinePrs)({
      owner,
      repo,
      issueNumber: entry.number,
      token,
      comments,
      autoBabysitOnly: true,
    });
    facts.unlinkedBabysitOpenPrs = unlinked.length;
  }
  // #2672: review debt is read only where `progress.babysit-review-debt` can fire.
  if (canonical === 'In progress' && facts.delivery?.busy && babysitOpenPrs.length > 0 && !facts.launch.runId && !facts.shipLeaseFresh) {
    facts.reviewDebtSince = await (io.reviewDebtSince || readReviewDebtSince)({
      owner,
      repo,
      prNumbers: babysitOpenPrs.map((pr) => pr.number),
      token,
    });
  }
  if (canonical === 'In progress' || canonical === 'In Main') {
    // PIPE-UMB-D-001: an umbrella moves only when every sub-issue is at In Main, In UAT or Done.
    facts.umbrella = await (io.umbrellaRollup || umbrellaRollup)({
      owner,
      repo,
      issueNumber: entry.number,
      token,
      readStage: makeStageReader({ owner, repo, token, fields: io.fields || null }),
    });
    if (facts.umbrella?.children?.length && openPipelinePrs.length) {
      const { firstRefsChild } = require('./lib/list_linked_prs');
      const childNumbers = facts.umbrella.children.map((child) => child.number);
      const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
      const restFn = io.restFn || rest;
      for (const pr of prs) {
        pr.refsChild = null;
      }
      await Promise.all(
        openPipelinePrs.map(async (pr) => {
          try {
            const pull = await restFn('GET', `${base}/pulls/${pr.number}`, token);
            pr.refsChild = firstRefsChild(pull?.body, childNumbers);
          } catch {
            pr.refsChild = null;
          }
        }),
      );
    }
  }
  const environment = { 'In Main': 'UAT', 'In UAT': 'PROD' }[canonical];
  if (environment) {
    const deploySha = await (io.deploySha || ((env) => deploys.get(env, () => latestDeploySha({ owner, repo, environment: env, token }))))(environment);
    const contains = await (io.deployContains || deployContains)({
      owner,
      repo,
      mergeSha: facts.delivery.lastMergeSha,
      deploySha,
      token,
    });
    facts[environment === 'UAT' ? 'uatContainsLatestMerge' : 'prodContainsLatestMerge'] = contains;
  }
  facts.aat = deriveAatState({
    comments,
    engineLogins: config.engine?.logins,
    agentLogins: agentLogins(config),
  });
  if (
    canonical === 'In Main' &&
    config.aat?.autoSkip?.enabled &&
    facts.delivery?.mergedPrNumbers?.length
  ) {
    Object.assign(
      facts.delivery,
      await loadMergedPrChangedPaths({
        owner,
        repo,
        prNumbers: facts.delivery.mergedPrNumbers,
        token,
        restFn: io.restFn || rest,
        listPullFiles: io.listPullFiles,
      }),
    );
  }
  if (canonical === 'In progress') facts.closeout = await require('./issue_pipeline_v2_closeout').loadCloseout({ facts, entry, owner, repo, token, comments, config, now, io });
  return facts;
}

/** One lookup per environment per tick. */
const deploys = {
  cache: new Map(),
  reset() {
    this.cache.clear();
  },
  get(key, load) {
    if (!this.cache.has(key)) {
      this.cache.set(key, load());
    }
    return this.cache.get(key);
  },
};

/**
 * Facts that need comments, reactions or edit history. Only read for the stages that use them,
 * so a board of mostly Backlog and Done issues costs no extra calls.
 */
async function buildCommentFacts({ owner, repo, entry, config, token, io, runMode, now = Date.now(), roundRobinAfter, roundRobinOrder }) {
  if (entry.labels.includes('manual-only') || entry.closed) {
    return {}; // decide() ignores it (or reads only the issue itself), so spend no calls on it
  }
  const canonical = canonicalStage(entry.parsed.stage);
  const blocked = Boolean(entry.parsed.blocked);
  // Past In Main the label is leftover: the stage keeps its normal facts and the apply step removes it.
  const recorded = entry.labels.includes(DELIVERY_RECORDED_LABEL) && BEFORE_MAIN_STAGES.has(canonical);
  const backlogLightPlan = canonical === 'Backlog' && isLightPlanIssue(entry);
  if (!(canonical === 'To do' || canonical === 'In analysis' || canonical === 'Ready' || RELEASE_STAGES.has(canonical) || blocked || recorded || backlogLightPlan)) {
    return {};
  }
  const allComments = await (io.listIssueComments || listIssueComments)({
    owner,
    repo,
    issueNumber: entry.number,
    token,
  });
  const holds = deriveHoldFacts(allComments, config.engine.logins);
  const holdFacts = { holds };
  if (blocked) {
    const human = latestHumanComment(allComments, config);
    holdFacts.humanCommentSinceBlock = Boolean(human);
    holdFacts.humanCommentId = human ? human.id : null;
    // Pickup window for a blocked wake: when the engine first saw this qualifying human comment (no timeline fetch).
    holdFacts.humanCommentAt = human ? Date.parse(human.created_at) : null;
    holdFacts.wokenFor = wokenCommentIds(allComments, config.engine.logins);
    // Owner holds decide nothing: spend no more calls. Every other hold gets full stage facts, so an
    // engine hold can be re-evaluated and a wake can ring the current holder.
    const value = String(entry.parsed.blocked).trim().toLowerCase();
    if (value === 'paused' || value === 'sensitive') return holdFacts;
  }
  if (recorded && (!blocked || isEngineHold(entry.parsed.blocked))) {
    const pr = newestTrustedDeliveredPr(allComments, config);
    if (pr) {
      const umbrella = await (io.umbrellaRollup || umbrellaRollup)({
        owner,
        repo,
        issueNumber: entry.number,
        token,
        readStage: makeStageReader({ owner, repo, token, fields: io.fields || null }),
      });
      return { ...holdFacts, deliveryRecorded: { pr }, umbrella };
    }
  }
  // A label with no trusted record adds no facts to a stage that otherwise reads none.
  if (canonical === 'Backlog' && !blocked) {
    const loadPrs = async () => normalizeListLinkedPrsResult(await (io.listLinkedPrs || listLinkedPrs)({
      owner, repo, issueNumber: entry.number, token, comments: allComments, stage: canonical, issue: entry.issue,
    })).prs;
    return { ...holdFacts, lightPlanStart: await lightPlanStart({ entry, comments: allComments, config, loadPrs }) };
  }
  // A release (`v2:release`) restarts the stage's attempt count: older attempt markers are dropped.
  const comments = sinceRelease(allComments, canonical, holds.releasedAt, config.engine.logins);
  return { ...(await buildStageFacts({ owner, repo, entry, canonical, comments, config, token, io, runMode, now, roundRobinAfter, roundRobinOrder, releasedAt: holds.releasedAt })), ...holdFacts };
}

/** Facts for the stage rule, from the comments already read (see `buildCommentFacts`). */
async function buildStageFacts({ owner, repo, entry, canonical, comments, config, token, io, runMode, now, roundRobinAfter, roundRobinOrder, releasedAt }) {
  const facts = {};
  if (!(canonical === 'To do' || canonical === 'In analysis' || canonical === 'Ready' || RELEASE_STAGES.has(canonical))) {
    return facts;
  }
  if (RELEASE_STAGES.has(canonical)) {
    return buildReleaseFacts({ owner, repo, entry, canonical, comments, config, token, io, now, runMode });
  }
  if (canonical === 'Ready') {
    return {
      deliveryMethod: deliveryMethod(entry.issue.body),
      deliveryProgrammeMismatch: deliveryMethodProgrammeMismatch(entry.issue.body),
      launch: deriveLaunchFacts({
        comments,
        engineLogins: config.engine.logins,
        labels: entry.labels,
        attempts: entry.parsed.attempts,
      }),
    };
  }
  const editors = await resolveEditors({ comments, config, token, io });
  const engineLogins = config.engine.logins;
  const bodyHash = bodySha(entry.issue.body);
  const verdictCtx = {
    issueNumber: entry.number,
    bodyHash,
    limits: config.limits,
    now,
  };
  if (canonical === 'To do') {
    // Reactions are never votes (PIPE-V2-D-REV4-001): the spec pass is read from signed verdicts only.
    facts.spec = deriveSpecFacts({ comments, reactions: [], config, engineLogins, editors, ...verdictCtx });
    if (facts.spec.assignedTo && runMode === 'on') {
      facts.spec.ringFailed = await doorbellRingFailed({
        comments,
        engineLogins,
        config,
        agentId: facts.spec.assignedTo,
        stage: 'To do',
        sinceMs: facts.spec.requestedAt,
        owner,
        repo,
        token,
        io,
      });
    }
    return facts;
  }

  // Reactions are not read: votes are signed verdicts only (PIPE-V2-D-REV4-001).
  const reactionsByComment = {};
  const history = await (io.fetchBodyEdits || fetchBodyEdits)({
    owner,
    repo,
    issueNumber: entry.number,
    token: io.graphqlToken || token,
  });
  const derived = deriveReviewFacts({
    comments,
    reactionsByComment,
    edits: history.edits,
    bodyAuthor: history.author,
    config,
    engineLogins,
    editors,
    ...verdictCtx,
  });
  const merged = { ...facts, ...derived };
  // The round model's input (PIPE-V2-D-REV3-007). A failure here is not caught: the issue errors on this
  // tick, rather than the engine deciding on a guess.
  merged.roundPlan = planRounds({
    comments, config, engineLogins, editors, edits: history.edits, bodyAuthor: history.author, bodyHash,
    issueNumber: entry.number,
    limits: config.limits,
    now,
    roundRobinAfter,
    roundRobinOrder,
    releasedAt,
  });
  merged.rounds = merged.roundPlan.derived;
  if (merged.review?.assignedTo && runMode === 'on') {
    merged.review.ringFailed = await doorbellRingFailed({
      comments,
      engineLogins,
      config,
      agentId: merged.review.assignedTo,
      stage: 'In analysis',
      sinceMs: merged.review.requestedAt,
      owner,
      repo,
      token,
      io,
    });
  }
  return merged;
}

async function tick({ owner, repo, token, projectsPat, projectId, statusFieldId, only, mission = 'board', io = {} }) {
  const runMode = mode();
  if (runMode === 'off') {
    return { mode: runMode, skipped: true, reason: 'ISSUE_PIPELINE_V2 off', actions: [], errors: [], summary: { decisions: 0, confirmedEffects: 0, deferrals: 0 } };
  }
  const summary = { decisions: 0, confirmedEffects: 0, deferrals: 0 };
  const readFailures = [];
  deploys.reset();
  // WIP_LIMIT=off (repo variable) lifts the Ready queue cap for this run; see applyWipOverride.
  const config = applyOwnerAssigneeOverride(
    applyWipOverride(io.config || loadConfig(), process.env.WIP_LIMIT),
    process.env.AGENT_ASSIGNEE,
  );
  const list = io.listProjectIssues || listProjectIssues;
  const getIssue =
    io.getIssue ||
    ((number) => rest('GET', `/repos/${owner}/${repo}/issues/${number}`, projectsPat));
  const identity = runMode === 'on'
    ? await (io.checkEngineIdentity || checkEngineIdentity)({ token: projectsPat, config })
    : { ok: false, reason: 'not-in-on-mode' };
  const live = writesAllowed(runMode, identity);
  const fields = io.fields || (await loadOrgFields({ org: owner, token: projectsPat }));
  const aatFieldsPresent = Boolean(fields.acceptance && fields.acceptanceFailReason);
  if (config.aat?.enabled && !aatFieldsPresent) {
    console.log(JSON.stringify({ event: 'acceptance.field-missing' }));
  }

  let rows;
  try {
    rows = await list({ projectId, statusFieldId, projectsPat, includeClosed: true, owner, repo });
  } catch (error) {
    // A Claude Code session cannot list the Projects v2 board: a logged skip, not a failed tick (#3109).
    if (logGraphqlSkip(error, null, readFailures)) return { mode: runMode, skipped: true, reason: error.reason, actions: [], errors: [], summary, readFailures, boardReadPartial: true };
    return {
      mode: runMode,
      boardListFailed: true,
      actions: [],
      errors: [{ issue: null, message: error?.message ?? String(error) }],
      summary,
      readFailures,
    };
  }
  const numbers = rows
    .map((row) => row.issue)
    .filter((issue) => issue && issue.state === 'OPEN')
    .map((issue) => issue.number);

  const entries = [];
  for (const number of numbers) {
    try {
      const issue = await getIssue(number);
      const parsed = parseIssueFields(issue, fields);
      entries.push({
        number,
        issue,
        parsed,
        stage: parsed.stage,
        labels: (issue.labels || []).map((label) => label.name || label),
      });
    } catch (error) {
      readFailures.push({ issue: number, message: error?.message ?? String(error) });
    }
  }
  // Closed before Done (a merge auto-closed it, or a person did): these can need reopening.
  entries.push(...(await loadClosedEntries({ rows, owner, repo, token: projectsPat, fields, getIssue, readFailures, restFn: io.restFn })));
  // One comment read per issue per tick, shared by the board pass below and the per-issue facts.
  const listComments = memoComments(io.listIssueComments || listIssueComments);
  // The org fields are already loaded for this tick; the umbrella stage reads reuse them.
  const searchMemo = io.searchMemo || new Map();
  const tickIo = { ...io, listIssueComments: listComments, fields, searchMemo };
  const commentsOf = (entry) => listComments({ owner, repo, issueNumber: entry.number, token: projectsPat });
  // WIP: In progress issues the engine started, plus Ready issues with a delivery launch in flight,
  // each issue once. Hand-driven work takes no pipeline slot; an unreadable issue holds one.
  let wip = await countEngineWip({
    entries,
    commentsOf,
    engineLogins: config.engine.logins,
    now: Date.now(),
    ackWindowMs: config.limits.ackWindowMin * 60 * 1000,
  });
  // One ring for the board. Null means nothing has been assigned yet, so the next pick is the
  // first startable agent. Each in-scope assignment this tick advances the ring.
  let roundRobinAfter = await lastAssignedAgent({ entries, commentsOf, config });
  const roundRobinOrder = startableIds(config);
  const { scopeEnv } = buildTickScopeEnv(io);
  const now = Date.now();
  const actions = [];
  const errors = [];
  const boardErrors = new Map();
  if (runMode === 'on' && !identity.ok) {
    // `on` with no valid engine identity writes nothing, while the legacy handlers already step
    // aside for engine-owned issues: say so loudly instead of stalling quietly.
    console.error(JSON.stringify({ event: 'pipeline_v2_error', message: `engine identity: ${identity.reason}` }));
    errors.push({ issue: null, message: `engine identity: ${identity.reason}` });
  }
  for (const entry of entries) {
    if (only && entry.number !== only) {
      continue;
    }
    const issueLabels = entry.labels || [];
    let dryRun = false;
    let writesLive = false;
    try {
      const facts = {
        ...buildBaseFacts({
          issue: entry.issue,
          parsed: entry.parsed,
          onBoard: true,
          wip,
          now,
          runMode,
          mission,
        }),
        roundRobinAfter,
        roundRobinOrder,
        aatFieldsPresent,
        isFollowUp: Boolean(parseFollowUp(entry.issue.body)),
        ...(await buildCommentFacts({ owner, repo, entry, config, token: projectsPat, io: tickIo, runMode, now, roundRobinAfter, roundRobinOrder })),
      };
      const loadBlockedBy =
        io.fetchIssueBlockedBy || (projectsPat === 'p' ? noopBlockedBy : fetchIssueBlockedBy);
      const blockedBy = await loadBlockedBy({
        owner,
        repo,
        issueNumber: entry.number,
        token: projectsPat,
      });
      if (blockedBy.error) {
        facts.blockedByReadError = blockedBy.error;
      } else {
        facts.blockedByOpen = blockedBy.open;
      }
      if (entry.closed) {
        const comments = await commentsOf(entry);
        facts.closed = true;
        facts.closeReason = entry.issue.state_reason;
        facts.reopenedBefore = reopenedByEngine(comments, config.engine.logins);
      }
      if (!String(entry.parsed.stage || '').trim() && parseFollowUp(entry.issue.body)) {
        facts.followUp = { depth: await followUpDepth({ body: entry.issue.body, getIssue }), parent: parseFollowUp(entry.issue.body) };
      }
      const action = decide(facts, config);
      ({ dryRun, writesLive } = prepareTickAction({ action, labels: issueLabels, env: scopeEnv, live }));
      summary.decisions += 1;
      if (action.row === 'blocked-by' || action.row === 'blocked-by.read-failed') {
        console.log(
          JSON.stringify({
            event: 'pipeline_v2_skip',
            issue: entry.number,
            row: action.row,
            blockers: action.blockers || [],
            readError: facts.blockedByReadError || null,
          }),
        );
      }
      if (launchAllowedByGoLabel({ labels: issueLabels, env: scopeEnv }) && action.agent) {
        roundRobinAfter = action.agent;
      }
      actions.push({ issue: entry.number, stage: entry.parsed.stage || 'Backlog', action });
      const decisionKey = action.row || action.type;
      if (facts.roundPlan) {
        console.log(
          JSON.stringify({
            event: 'pipeline_v2_round_plan',
            mode: runMode,
            issue: entry.number,
            plan: facts.roundPlan,
            decision: decisionKey,
          }),
        );
      }
      if (action.boardError) {
        // No agent can take this work: one board-level error per row, never a flag on each issue.
        const known = boardErrors.get(action.reason) || [];
        boardErrors.set(action.reason, [...known, entry.number]);
      }
      console.log(
        JSON.stringify({
          event: 'pipeline_v2_action',
          mode: runMode,
          writes: writesLive,
          issue: entry.number,
          action: action.closeout ? { ...action, closeout: { pr: action.closeout.pr, mergeSha: action.closeout.mergeSha } } : action,
        }),
      );
      const result = await (io.applyAction || applyAction)({
        action,
        ctx: {
          owner,
          repo,
          issueNumber: entry.number,
          token: projectsPat,
          config,
          fields,
          parsed: entry.parsed,
          assignees: (entry.issue.assignees || []).map((a) => a.login),
          facts,
          dryRun,
          restFn: io.restFn,
          readCard: () => (io.fetchProjectV2Item || fetchProjectV2Item)({ itemId: entry.projectItemId, statusFieldId, projectsPat }),
          launchFn:
            io.launchFn ||
            (({ agent, method, stage, purpose = 'delivery', nonce, mergeSha, mergedPrNumbers, scopeRelaunchSha, relaunchReason, issueBody }) => {
              // Every launch gets a nonce: the Claude runner refuses to dispatch without one (AAT launches had none).
              const launchNonce = nonce || randomNonceHex();
              return launchIssue({
                agent,
                method,
                stage,
                purpose,
                nonce: launchNonce,
                config,
                mergeSha,
                mergedPrNumbers,
                scopeRelaunchSha,
                relaunchReason,
                owner,
                repo,
                issue: require('./issue_pipeline_v2_closeout').closeoutLaunchIssue(entry.issue, relaunchReason, issueBody),
                token: projectsPat,
                apiKey: process.env.CURSOR_API_KEY || process.env.cursor_api_key,
                deps: {
                  ...(io.launchDeps || {}),
                  dispatchToken: projectsPat,
                  restFn: io.restFn,
                },
              }).then((launched) => ({ ...launched, nonce: launchNonce }));
            }),
        },
      });
      actions[actions.length - 1].applied = result.applied;
      if (result.applied.length > 0) {
        const event = writesLive ? 'pipeline_v2_applied' : 'pipeline_v2_planned';
        console.log(JSON.stringify({ event, issue: entry.number, [event === 'pipeline_v2_applied' ? 'applied' : 'planned']: result.applied }));
        if (writesLive) {
          summary.confirmedEffects += result.applied.length;
        }
        if (result.applied.some((line) => line.startsWith('runner-queued:'))) {
          summary.deferrals += 1;
        }
      }
      if (
        launchAllowedByGoLabel({ labels: issueLabels, env: scopeEnv }) &&
        result.applied.some((entry) => entry.startsWith('launch:'))
      ) {
        wip += 1;
      }
    } catch (error) {
      if (logGraphqlSkip(error, entry.number, readFailures)) continue;
      if (Array.isArray(error?.applied) && error.applied.length > 0) {
        const event = writesLive ? 'pipeline_v2_applied' : 'pipeline_v2_planned';
        console.log(JSON.stringify({
          event,
          issue: entry.number,
          partial: true,
          [event === 'pipeline_v2_applied' ? 'applied' : 'planned']: error.applied,
        }));
      }
      console.error(JSON.stringify({ event: 'pipeline_v2_error', issue: entry.number, message: error?.message ?? String(error) }));
      errors.push({ issue: entry.number, message: error?.message ?? String(error) });
    }
  }
  for (const [row, issues] of boardErrors) {
    const message = `no launchable agent (${row}) for issues ${issues.map((n) => `#${n}`).join(', ')}`;
    console.error(JSON.stringify({ event: 'pipeline_v2_error', message }));
    errors.push({ issue: null, message });
  }
  return {
    mode: runMode,
    issueCount: entries.length,
    wip,
    actions,
    errors,
    summary,
    readFailures,
    boardReadPartial: readFailures.length > 0,
  };
}

async function main() {
  const startedAt = Date.now();
  const runId = randomNonceHex();
  // #2553 P4: validate the issue filter and resolve the mode before any board read or write.
  const dispatch = validatePipelineDispatch({
    issueNumberRaw: process.env.ISSUE_NUMBER,
    missionRaw: process.env.PIPELINE_V2_MISSION,
  });
  if (!dispatch.ok) {
    console.error(JSON.stringify({ event: 'pipeline_v2_error', message: dispatch.reason }));
    console.log(
      JSON.stringify({
        event: 'pipeline_v2_tick_summary',
        runId,
        mode: null,
        target: dispatch.only ?? 'board',
        mission: dispatch.mission ?? 'board',
        boardReadComplete: false,
        decisions: 0,
        confirmedEffects: 0,
        deferrals: 0,
        errors: 1,
        durationMs: Date.now() - startedAt,
      }),
    );
    process.exitCode = 1;
    return;
  }
  const run = resolveRunMode({
    eventName: process.env.GITHUB_EVENT_NAME,
    liveRequested: process.env.ISSUE_PIPELINE_V2_LIVE === 'true',
    repoMode: process.env.ISSUE_PIPELINE_V2,
  });
  process.env.ISSUE_PIPELINE_V2 = run.mode;
  console.log(
    JSON.stringify({
      event: 'pipeline_v2_run',
      runId,
      mode: run.mode,
      source: run.source,
      target: dispatch.only ?? 'board',
      mission: dispatch.mission,
      writes: run.mode === 'on',
    }),
  );
  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY || '');
  const projectsPat = process.env.GH_PROJECTS_PAT;
  const projectId = process.env.GH_PROJECT_ID;
  const statusFieldId = process.env.GH_STATUS_FIELD_ID;
  if (mode() !== 'off' && (!projectsPat || !projectId || !statusFieldId)) {
    throw new Error('GH_PROJECTS_PAT, GH_PROJECT_ID and GH_STATUS_FIELD_ID are required');
  }
  const only = dispatch.only;
  const result = await tick({
    owner,
    repo,
    token: process.env.GITHUB_TOKEN,
    projectsPat,
    projectId,
    statusFieldId,
    only,
    mission: dispatch.mission,
  });
  console.log(JSON.stringify({ event: 'pipeline_v2_tick', ...result, actions: result.actions?.length }));
  const boardReadComplete = !result.boardListFailed && !result.boardReadPartial;
  console.log(
    JSON.stringify({
      event: 'pipeline_v2_tick_summary',
      runId,
      mode: run.mode,
      target: dispatch.only ?? 'board',
      mission: dispatch.mission,
      boardReadComplete,
      readFailures: result.readFailures || [],
      decisions: result.summary?.decisions ?? 0,
      confirmedEffects: result.summary?.confirmedEffects ?? 0,
      deferrals: result.summary?.deferrals ?? 0,
      errors: result.errors?.length ?? 0,
      durationMs: Date.now() - startedAt,
    }),
  );
  if (result.errors?.length > 0 || result.boardListFailed) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
module.exports = { tick, buildBaseFacts, buildCommentFacts, buildReleaseFacts, buildWrites };
