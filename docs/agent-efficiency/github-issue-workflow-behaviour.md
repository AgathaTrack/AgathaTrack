---
title: GitHub issue workflow — behaviour
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-26
tags: [documentation, github-issues, automation, pipeline-v2]
---
# Issue pipeline — behaviour

Stages, ownership, transitions, delivery contract, and acceptance gates for **pipeline v2**. Entry point: [github-issue-workflow.md](./github-issue-workflow.md). Wire format: [github-issue-workflow-wire.md](./github-issue-workflow-wire.md). Operations: [github-issue-workflow-operations.md](./github-issue-workflow-operations.md).

### Stored state

| Item | Kind | Values |
|------|------|--------|
| `Stage` | org issue field, **pipeline state** (not mirrored to/from Pawpet **Status**) | Backlog · To do · In analysis · Ready · In progress · In Main · In UAT · Done (case-insensitive; empty reads as Backlog) |
| Pawpet **Status** | project single-select, **board column** | Same column names as `Stage` on the engineering board; updated by humans and release automation; engine and agents use org `Stage` instead when reading lifecycle state |
| `Blocked` | org issue field | empty, or `question` · `no-convergence` · `launch-failed` · `decision` · `stalled` · `paused` · `sensitive` |
| `Attempts` | number | engine retry counter (reassignments, failed launches); reset on every `Stage` change |
| `busy` | label | an agent is actively working (delivery or a doorbell stage task) |
| `manual-only` | label | hand-driven: the engine never touches the issue (it takes no WIP slot) |
| GitHub **assignee** | issue field | **current holder** for display: the pool `actsAs` of the doorbell or delivery run in flight, the repo owner on `paused` / `sensitive` holds (`limits.ownerAssignee`, default `KanopeeKa`), or unassigned when nobody holds the issue. Derived each tick from facts (`expectedHolder`, PIPE-V2-D-2696-002): an in-flight run, a doorbell awaiting its verdict, a pending AAT, or the owner hold. Engine decisions use launch markers (`assignedTo`, `v2:launch`, `busy`), not assignees |
| body | issue body | the spec, then the agreed Delivery plan and Definition of Done |

Assignees are derived, not stored: after every apply the engine works out the holder from the facts (`expectedHolder`) and sets the pool login to match, so a finished run, a released hold or a new action cannot leave a stale assignee (PIPE-V2-D-2696-002, #2727). Most `set-stage` transitions clear pool assignees before the stage write; **`ready.launched` (Ready → In progress after delivery launch) does not**, so the delivery pool `actsAs` stays visible while `busy` is still set (#2764). Humans are never removed. `issue_pipeline_v2_reconcile_assignees.js` applies the same predicate to delivery and AAT rows; it skips doorbell stages, which the tick covers.

### Who writes what

| Writer | `Stage` | `Blocked` | `Attempts` | `busy` | body | new issues |
|--------|---------|-----------|------------|--------|------|------------|
| Engine | yes | yes | yes | no | no | no |
| Agents (lane: spec, review, intent) | no | yes, when giving up or escalating | no | yes | yes | follow-up issues only, without `Stage` |
| **Analyse orchestrator** (`/analyse-issue`) | no (wakes the engine, which does intake) | no | no | no | no | no |
| Humans | yes | yes | no | yes | yes | yes |

This is a rule, not a permission: agent tokens can write org issue fields. **Bootstrap:** until the engine runs in `on`
mode an agent may move `Stage` for a transition it has satisfied, citing the table row and the evidence in a comment.
From `on`, only the engine writes `Stage`: To do → In analysis → Ready, delivery and release, and the Backlog → To do analyse intake under `mission=analyse` (PIPE-V2-D-ANALYSE-003, revised 2026-11-26). A human hold in `Blocked` means a human is needed; the engine clears only its own engine holds (`stalled`, `launch-failed`) when their cause is gone (§Transitions, Holds).

**Merge, UAT and prod handlers (#2394 AAT).** While the engine is not `on` for an issue, the legacy handlers write `Stage` under the same table conditions: `In Main` only when the Definition of Done is ticked, no linked PR is still open, and a linked PR merged into `main` (`mayEnterInMain`); `In UAT` only when the issue's Stage is already `In Main` (an empty Stage keeps the legacy behaviour); `Done` with the prod close. A merge that does not complete the table leaves the issue `In progress`, so a two-PR issue reaches In Main after its last merge.

The issue-fields `PATCH` replaces an issue's whole value set, so every engine write sends the values the issue already holds
(`buildIssueFieldPatch` / `withCurrentValues`); a write of `Attempts` alone would remove `Stage` and `Blocked`. Agents patching fields by hand do the same.
Before a live field write, `applyAction` and migration re-read the issue so values changed during doorbell or launch are not overwritten by the tick-start snapshot.

**One writer per issue.** While `ISSUE_PIPELINE_V2=on`, the legacy
merge, UAT and prod handlers skip the issues the engine owns. Left running they would
move `Status` after the *first* merged PR, remove `busy` and reopen.
`on` without a valid engine identity ends the tick red, because the legacy writers have already stepped aside.

When `ISSUE_PIPELINE_V2_LABEL` is set (typically `go`), that label **permits agent launches** (doorbells, delivery/babysit launches, analyse pickups). `finish-work --pr` adds it to a light-plan at close-out (R-013). Issues without `go` still receive engine **finishing** writes when a title-linked merge and completion checks pass (GITHUB-ISSUE-WORKFLOW-D-010). PRs into `main` with `Refs #n` must put `(#n)` in the PR title or `Delivery: partial` in the body (R-008).

### Transitions

Every transition is a field write. Today a tick takes one action per issue; that is how the runner works now, not a
rule (PIPE-V2-D-TICK-001). The planned tick changes are in
[changes/pipeline-v2-holds-and-ticks.md](./changes/pipeline-v2-holds-and-ticks.md).

| Stage | Condition | Result |
|-------|-----------|--------|
| To do | spec requested from the next tier-a agent in the round robin (`cursor-a`, `claude-a`; tier b waits for the challenge tier); the agent drafts the sections and the Definition of Ready passes (a signed `spec up` verdict on the body; reactions are not votes) | → In analysis |
| To do | no spec result after every eligible agent had a run that started and gave no spec result (30 min each when the run started) | stays, `Blocked=stalled` |
| To do | repeated spec doorbell launch failures after backoff is exhausted | stays, `Blocked=launch-failed` (PIPE-V2-D-REV6-003) |
| In analysis | one verified green on the current body hash from a pool identity, from a run other than the one that wrote the hash (PIPE-V2-D-REV3-003, live with REV3-012). Reviewers use **Blocking** / **Nits** comment buckets; **`review up` when Blocking is empty** even if Nits remain (PIPE-V2-D-REV5-001) | → Ready |
| In analysis | `review down` without a body edit on the current hash | the next review round starts on the same hash (PIPE-V2-D-REV6-001) |
| In analysis | seven review rounds (R2 to R4, then C1 to C4) without convergence | stays, `Blocked=no-convergence` |
| In analysis | two started runs in one round without a usable verdict | stays, `Blocked=stalled` |
| In analysis | repeated doorbell launch failures in one round after backoff is exhausted | stays, `Blocked=launch-failed` (PIPE-V2-D-REV6-002) |
| Ready | a WIP slot is free (WIP is a slot count, not the Stage column: each issue counts once, as an In progress issue the engine launched, or as a Ready issue with a delivery launch in flight (confirmed engine `v2:launch` / `v2:launch-pending` handoff with `busy`, or started inside the ack window); hand-driven and `manual-only` work takes no slot, and an unreadable issue holds one): the engine starts a run for the agreed method | → In progress once a **confirmed** engine delivery launch has handed off with `busy` (not orchestrator `busy`, spec doorbell `busy`, or `busy` alone) |
| Ready | `busy` without a confirmed engine delivery launch record (for example a fresh `v2:ship` supervisor lease, or analyse-only completion with human `busy`) | stays (`ready.busy-without-confirmed-launch`); the engine does not relaunch over `busy` |
| Ready | `Method: execute-plan` on the delivery plan | stays, `Blocked=decision` (`ready.method-owner-only`); engine posts the owner-only message (PIPE-V2-D-CLOSE-005 phase 1). Owner runs `/execute-plan` on a control issue or removes the method until phase 2 |
| Ready | `analyse-only` without `ship-issue` | stays (`mission.analyse.complete`); general pipeline does not launch delivery (PIPE-V2-D-ANALYSE-004) |
| Ready | `analyse-only` and `ship-issue` (owner end-to-end orchestrator) | WIP rules apply; engine may `ready.launch` despite `analyse-only` (PIPE-V2-D-SHIP-006, D2) |
| Ready | WIP at the limit | stays (Ready is the queue) |
| Ready | a `risky scope detected` launch failure (the v2 launch no longer produces it, PIPE-V2-D-REV4-004) | stays, `Blocked=sensitive` on the next tick until the owner clears it; no launch backoff |
| Ready | start failed after 3 retries on the backoff, or a run without `busy` after the acknowledge window counts as a failed start | stays, `Blocked=launch-failed` |
| Backlog or unset | an open issue with the `light-plan` label and `Method: light-plan`, no `analyse-only`, and either `busy` plus a `v2:hand-start` record from an engine, agent or owner login (`start-work --method light-plan`), or, when `Stage` is unset, a linked release PR merged from `cursor/*-integration-*` into `main` | → In progress (`backlog.light-plan-hand-started`, `backlog.light-plan-release-merged`). Nothing is launched. `busy` alone never moves an issue ([GITHUB-ISSUE-WORKFLOW-R-011](../domains/cross-domain/features/github-issue-workflow.md#requirements)) |
| Backlog to In progress | `delivery-recorded` label and a `v2:delivered` record from an engine, agent or owner login (set by `finish-work --pr`) | → In Main (`delivered.recorded`); the label is removed. An umbrella waits for its sub-issues |
| In progress | Authorized delivery has complete verified DoD, or hand-driven delivery has DoD ticked and busy released. No linked PR is open and at least one linked PR merged into main | → In Main. Intent review is requested unless `aat.enabled` is on, both acceptance fields exist, and the issue is not a follow-up |
| In progress | the newest actionable acceptance verdict for the latest merge into `main` is `fail` with `reason=scope` or `reason=implementation` (`aat.enabled`, both fields, not a follow-up) | stays. `scope` and `implementation` each relaunch delivery once for that merge (PIPE-AAT-D-021); the blocking fix lands as one PR that `Refs` the parent. Neither sets `Blocked` while a linked PR is open or a relaunched run is busy; a relaunch that goes quiet for `stalledInactivityHours` sets `Blocked=stalled`. A newer merge into `main` ends the hold |
| In progress | umbrella (an issue with GitHub sub-issues, PIPE-UMB-D-001): a sub-issue is not In Main, In UAT or Done (one closed as not planned is ignored) | stays, `progress.umbrella-waiting`, and the blockers are logged. Checked before the In Main move |
| In progress | `busy` released less than `limits.busyReleaseGraceMin` ago (default 30 min) and `progress.finished` is not met | stays (`progress.busy-grace`): no resume and no hold |
| In progress | PR merged into main on an issue with an engine delivery run, no linked PR open | A verified worker exit starts close-out immediately, including when busy is still present. Without a verified exit the engine waits for the configured close-out quiet window, or the inactivity window while busy. A `busy` left by a run whose first verified exit was `done handoff` is stale (no linked PR is open and no newer worker is pending), so it waits only the close-out quiet window (PIPE-V2-D-HANDOFF-002). Accepted evidence updates the issue body. The engine retries inconclusive-only verification up to three attempts. **Any** unresolved row marked `missing` launches one repair worker for that merge (even when other rows are `inconclusive`), with at most two repair workers per review cycle; repair workers implement missing rows and add tests or measurements for inconclusive rows. A `decision` row or empty checklist still holds for a human. A new merge reopens verification. Exhausted repair or verification budgets write Blocked and name the unresolved rows. Complete evidence records delivery, releases busy and advances to In Main for AAT. |
| [REDACTED] | engine-launched (`delivery.engineLaunched`), and two or more **open** linked PRs authored by a pipeline login share the same `base` (for example two into `main`) | `Blocked=question`, row `progress.duplicate-delivery`. The engine posts a `v2:duplicate-delivery` comment listing the PR numbers and base. Checked before resume and working rows (PIPE-V2-D-CLOSE-003, one driver per issue). Different bases (a light-plan phase into integration plus a release into `main`) do not trigger it. **Umbrella parents:** this row does not fire when every PR in the group also `Refs` a **different** sub-issue (child-slice rollup); it still fires for two direct parent deliveries or two PRs for the same child. While child-slice PRs are open and `busy` is clear, the parent waits (`progress.umbrella-child-delivery`), not `progress.resume` |
| In progress | `busy`, in-flight delivery launch (`launch-acked` or `launch`), and `launch.runnerState` is `failed`, or `finished` without a verified `done` verdict since that launch | `progress.run-failed`: records `v2:launch-run-ended`, clears `busy`, resumes on the launch backoff (same counters as `progress.resume`). Does not wait for `stalledInactivityHours` |
| In progress | `busy` gone early or 24 h without activity | one resume (relaunch), then `Blocked=stalled`; issues the engine did not launch are never resumed. A resume that fails to start does not use the one resume: it is retried on the launch backoff, then `Blocked=launch-failed`. Not taken while a scope or implementation acceptance fail still holds. Engine `stalled` holds list which finish rows failed and which linked PRs were considered |
| Delivery stage | verified `done handoff`, no open linked PR, no open babysit PR (linked or unlinked), no delivery run inside `ackWindowMin`, and quiet ≥ `limits.handoffResumeMin` (default 30 min) since `lastDoneHandoffAt` | `progress.resume` even when `busy` is still set and activity is fresh (PIPE-V2-D-HANDOFF-001); does not wait for `stalledInactivityHours`. Once an authorized PR has merged into `main`, the close-out row above decides first (PIPE-V2-D-HANDOFF-002). The one-resume-then-`Blocked: stalled` rule is unchanged |
| In progress | `Method: PR`, `busy`, a ready open linked PR into `main` authored by a pipeline login and labeled `auto-babysit+`, no delivery run in flight, idle ≥ `babysitFallbackHours` (default 4 h) | babysit launch (`purpose=babysit`, row `progress.babysit-fallback`) |
| In progress | `Method: PR`, `busy`, no open linked PR, at least one **unlinked** ready PR into `main` labeled `auto-babysit+` and mentioned on the issue (comment or timeline PR link without `Refs #n` on the PR), no delivery run in flight, idle ≥ `babysitFallbackHours` | babysit launch (`purpose=babysit`, row `progress.babysit-unlinked`) — spin-offs per policy row 14b. The run's task names the unlinked PR(s) as its babysit target (a linked open PR wins) |
| In progress | `Method: PR`, `busy`, a ready open linked PR into `main` authored by a pipeline login and labeled `auto-babysit+`, no delivery run in flight, not idle, and review debt on that PR for ≥ `babysitFallbackHours` (default 4 h): an unresolved review thread (any reviewer), or a Copilot review still requested and not given up on by the review-request runner (age from the thread's first comment or the `review_requested` event) | babysit launch (`purpose=babysit`, row `progress.babysit-review-debt`). Driver routing rows 10–11 ([`autonomous-pr-policy.md`](./autonomous-pr-policy.md) §Driver routing) |
| In progress | a **fresh** `v2:ship` lease marker (§Ship lease) on the issue | stays (`progress.working`); `progress.babysit-fallback` and `progress.babysit-review-debt` do not fire |
| In Main | `aat.enabled` is off, or an acceptance field is missing, or the issue is a follow-up: an agent that did not author the PRs reviews what shipped against the issue's intent (does not gate) | stays |
| In Main | umbrella: a sub-issue is not In Main, In UAT or Done | stays, `main.umbrella-waiting`. Checked before intent review, acceptance and the UAT check, so none of them runs for it |
| In Main | that same flag-off path, and the newest successful `deploy-uat.yml` run's commit contains the latest merge into `main` | → In UAT |
| In Main | `aat.enabled` is on, both fields exist, and the issue is not a follow-up | acceptance must pass for the latest merge into `main` (`aatSatisfied`) and that merge must be in the newest successful UAT deploy. No intent-review doorbell |
| In UAT | the newest successful `deploy-prod.yml` run's commit contains it | → Done, issue closed (`busy` removed). **PIPE-AAT-D-016:** the engine does not add `in-prod`; Done plus close is the signal for v2-tracked issues. Legacy handlers may still close non-v2 issues without the label |
| none | a follow-up (see below) of depth 1 or 2 | → To do; deeper → Backlog |
| In progress / In Main / In UAT | the issue was closed (as completed) before Done, for example by a merge | reopened once (`v2:reopened` comment); a second close, a `not_planned` close and a `manual-only` issue are left alone. The issue is found by its `Stage`, whatever its board `Status`, except that a card on **Done** is left alone (PIPE-V2-D-REOPEN-001). To finish an issue by hand, set `Stage` to Done **before** closing it |
| any | an AGENTS.md escalation item is hit | stays, `Blocked=decision` |
| any | `Blocked` is an engine hold (`stalled`, `launch-failed`) and the stage rule, re-run on full facts, no longer ends in an engine hold (a newer merge, a late vote, a merged PR, an agent back at work) | the engine clears `Blocked` (`v2:release by=engine`); the stage rule acts on the next tick |
| any | a human clears an engine hold | a retry: the engine records `v2:release by=human`, and the stage's earlier attempts stop counting |
| any | a human changes `Stage` or clears `Blocked` | as set |

**Holds (PIPE-V2-D-HOLD-001 to 005).** `Blocked` carries two kinds of value:

- **Human holds** (`question`, `decision`, `no-convergence`, `sensitive`, `paused`): a human must act. The engine
  re-evaluates nothing. Its only action is waking the stage agent once per new human comment (a user with write access
  who is not a listed agent). `paused` and `sensitive` are owner holds: a comment wakes nobody until the owner clears
  them. To hold an issue by hand, use `paused`.
- **Engine holds** (`stalled`, `launch-failed`): the engine ran out of retries. Each tick it reads the issue in full,
  re-runs the stage rule as if unblocked, and clears the flag itself when the rule no longer ends in an engine hold. While
  the rule still ends in one, a human comment wakes the stage agent as for a human hold. Setting one posts
  `<!-- v2:hold reason=… row=… -->`. When the rule is only waiting on launch backoff, re-evaluation clears `Blocked` even
  though the issue does not launch until the backoff elapses (the field is not a wait indicator).
- **A human clear of an engine hold is a retry.** The next tick posts `<!-- v2:release by=human -->`; an engine release
  posts `by=engine`. Attempt markers older than the newest release stop counting: `v2:spec-request` in To do,
  `v2:resume` and `v2:aat-relaunch` in In progress, `v2:aat-launch` in In Main. In analysis, a release newer than the
  last review request drops that round's earlier silent attempts, so the round gets one more attempt. Ready restarts its
  count because a release writes `Attempts=0`. A release also restarts the `stalledInactivityHours` quiet clock for the
  acceptance holds, so a retry is not stalled again at once. A hold set before this change has no `v2:hold` marker, so clearing it is
  not seen as a retry; the engine still releases it when the cause changes.
- **Infrastructure faults do not use a budget.** An acceptance launch, a scope relaunch or a resume that fails to start
  is retried on `limits.launchBackoffMin` (5, 30, 120 min), then becomes `Blocked=launch-failed`. Only a run that
  started and produced nothing usable counts toward `aat.maxInconclusive` or the one resume. A doorbell that fails to
  ring before a run starts uses no attempt in **To do** or **In analysis** (PIPE-V2-D-REV6-002, REV6-003).
- **No launchable agent is a board-level error.** Ready, In progress resume, acceptance and scope relaunch report
  `no launchable agent (<row>) for issues #…` once per run and end the run red; nothing is written on the issues.

### Event wakes (PIPE-V2-D-WAKE-001)

A merged same-repo PR wakes the board when the **Agent PR merge handler** (`issue-agent-pr-merge.yml`, relay-dispatched on `main`) finishes and explicitly dispatches the pipeline on `main` with the bot token; fork-head merges do not run the handler and rely on the sweeper. The pipeline may also wake from a trusted handler `workflow_run` when that chain fires. The gate reconciles handler `workflow_run` events on `success`, `failure` and `timed_out` (name, path, `workflow_dispatch`, `main`, this repository). It does not wake on `cancelled`, `skipped` or an unknown conclusion; the scheduled sweeper (:11 and :41) recovers missed reconciliation. A handler failure stays visible in Actions; reconciliation never treats the handler result as evidence of delivery. Full wake sources, verification run ids, and policy: [github-issue-workflow-operations.md](./github-issue-workflow-operations.md).

### Delivery contract

A delivery agent, whatever the method, must:

1. set `busy` when it starts (the engine sets it at launch; the agent keeps it while it works);
2. reference the issue as `Refs #n` in **every** PR it opens, never `Closes` / `Fixes` / `Resolves` (those auto-close the
   issue on merge; an issue must stay open through UAT and prod), including the release PR of a light-plan;
3. Keep the delivery checklist limited to mergeable work and automated verification. The engine excludes rows marked `dod:post-merge` or `soak-dod:defer`. Put owner approvals before Ready.
4. Keep `busy` while the linked PR has an active driver. After squash merge, record `node scripts/pipeline_verdict.js done complete --pr <merged PR>`. Add `--dod-evidence <file>` when the run can attest each delivery row at that merge. The engine ticks the checklist, records delivery and clears `busy`. Pre-UAT runs asynchronously.
5. The evidence JSON contains `merge` and an ordered `rows` array. Use each exact row's text without its checkbox or prior engine evidence. Each row has `status` and `evidence`. A `met` row also needs a reference of kind `file` (path on that merge), `pr` (linked merged PR number), or `ci` (successful Actions run ID on the merge or its PR head). Use `missing` for implementation gaps, `inconclusive` when evidence cannot be established, and `decision` for a human decision. Submit the evidence with the final verdict. The engine uses the existing launch and verdict receipts for processing, and the issue body for verified evidence.

**In-session babysit vs engine resume (`Method: PR`).** The delivery run is the primary babysit driver from PR open
through squash merge and the completion verdict: read babysit-plus from disk, watch the linked PR until checks and reviews are
terminal, and run `babysit_pr_reviews.js wait` / `gate` per that skill. **Wait mechanics by runner:** Cursor uses
`cursor-subscriptions` (PR CI/review); Claude Code uses background watch, PR-activity subscription, or `ScheduleWakeup`
(≥1200 s when idle) per `.claude/skills/delivery-issue/SKILL.md` — not `cursor-subscriptions`. Ending the session
immediately after opening the PR while it stays open is a contract violation (R3). **`done handoff` without a PR:** a
`Method: PR` or resume delivery run that pushed commits must open its `Refs` PR (after `check_duplicate_open_pr.js
--role delivery-worker`) before `node scripts/pipeline_verdict.js done handoff`. The verdict CLI refuses handoff when the
run branch is ahead of `main` and no open linked PR uses that head; no-commit runs and doorbell/closeout stages are exempt.
**One verdict per run.** `done handoff` ends the run: after it the run does no more merges, babysitting or verdicts. If the
merge may still land in-session, the run waits and records only `done complete --pr <n>`. The verdict CLI refuses a
second `spec`, `review` or `done` verdict from the same run, and refuses when it cannot read the issue comments
(PIPE-V2-D-REV3-013).

| Situation | Who drives | Markers |
|-----------|------------|---------|
| Delivery run still active | Same run (`purpose=delivery`) | Issue `busy`; agent comments/commits on PR; `v2:launch` run live |
| Timeout handoff | Engine after idle | `auto-babysit+` on the handed-off PR and next babysit step on the issue; `busy` stays; **`Blocked` unset** |
| Fallback babysit | Engine `progress.babysit-fallback` | Open linked PR labeled `auto-babysit+`, `busy`, no live delivery `v2:launch`, idle ≥ `babysitFallbackHours` (default 4 h), no fresh `v2:ship` lease → `purpose=babysit` launch |
| Unlinked spin-off babysit | Engine `progress.babysit-unlinked` | Open pipeline PR labeled `auto-babysit+` and mentioned on the issue without `Refs #n` on the PR, no open **linked** PR, same idle gate → `purpose=babysit` launch |
| Review-debt babysit | Engine `progress.babysit-review-debt` | Open linked PR labeled `auto-babysit+`, `busy`, no live delivery `v2:launch`, review debt ≥ `babysitFallbackHours`, no fresh `v2:ship` lease → `purpose=babysit` launch |
| Event babysit | `pull-request-relay.yml` → `auto-babysit.yml` (`workflow_dispatch` on `main`) | Ready R1-scope pipeline PR into `main` labeled `auto-babysit+` with exactly one `Refs #n` and `AUTO_BABYSIT_LIVE=on`, with no existing owner (see below) → `pipeline-claude-run` `purpose=babysit` plus engine `v2:launch-pending` / `v2:launch` on the issue; otherwise an Actions outcome with the reason. `universal_babysit.sh --dry-run` runs only on an explicit `diagnostic_dry_run` request |
| Execute-plan driver (PR) | `pull-request-relay.yml` → `dispatch-execute-plan-driver.js` → `execute-plan-driver.yml` (`workflow_dispatch` on `main`) | GH-02: relay dispatches only when `planIdFromRefs(head, base)` matches; kill switch `off` and UI-disabled workflow skip without 422. Same-repo `if` unchanged; non-plan PRs do not create driver workflow runs ([#2823](https://github.com/AgathaTrack/AgathaTrack/issues/2823)) |
| `/ship-issue` park | Orchestrator (owner-invoked) | Hidden `<!-- v2:ship lease=… at=… next=… -->` on one comment, refreshed while the coordinator owns a wait; fresh lease suppresses idle watchdog and babysit fallback |
| Human resume | Owner or engine | `continue delivery #n` or babysit launch with same `METHOD_PROMPTS.PR` text |

A PR is linked to an issue when its **body or title** says `Refs|Closes|Fixes|Resolves #n`, after discovery from (a) the issue timeline (`cross-referenced`), (b) `#n` or `…/pull/n` mentions in issue comments, (c) `<!-- v2:delivered pr=n -->` markers (verified against the PR body/title), and (d) when no merged-into-`main` link exists yet and the stage is the delivery stage or In Main or In UAT — at most one GitHub search per issue per tick (`repo:… is:pr is:merged "#n"`). A comment mention alone never links a PR that does not itself link the issue. Only merges into `main` count; phase PRs merged into an integration branch are open or closed work, not delivery.

**Resolving linked numbers (GH-03c).** The merge handler, the UAT notify and the prod close resolve each `Refs`/`Fixes`/`Closes`/`Resolves #n` to a typed kind before any lifecycle write (`resolveReference`, `.github/scripts/issue-agent-handlers-shared.js`; same-repository numbers only, unchanged parse rules). Only a resolved **issue** is processed. A number that is a **pull request** or does not exist (a 404 while the repository is readable) is skipped and logged as `linked_reference` with `reference_is_pull_request` or `reference_not_found`; the PR is never modified and no issue moves because of it. An authentication, permission, rate-limit, network or malformed-response failure fails the run before any issue write; a 404 is never read as "missing" unless the repository itself is readable. The UAT queue entry is attributed `issue-<n>` from resolved issues only; with none it is `pr-<n>`. A PR-only or no-reference merge still enqueues UAT and still reaches the UAT coordination note. Pipeline reconciliation is unaffected: the merged-PR wake is the completion of the Agent PR merge handler (PIPE-V2-D-WAKE-001), not this handler's per-reference outcome.

**Light-plan programmes** (body `Method: light-plan`, skill: `.cursor/skills/light-plan/SKILL.md`): the delivery agent ends
at squash merge of the release PR (`/babysit-plus`, policy row 6) and records the completion verdict for an engine-owned issue. A standalone programme uses the legacy `finish-work` path. Pre-UAT is async in Actions. It does **not** close
the issue or run **`/AgentAcceptance`** (the acceptance skill forbids the session that shipped the release). While the engine
**owns** the issue (`v2Owns` in `pipeline-v2-owner.js`: `ISSUE_PIPELINE_V2=on` and no soak scope label, or the issue carries
`ISSUE_PIPELINE_V2_LABEL` when set), the delivery agent does **not** write **`Stage`**; **bootstrap** (engine off, dry-run, or
unscoped soak without the label) follows the §Who writes what bootstrap row instead. With ownership on, the engine advances
**`Stage`**: **In progress → In Main** when `progress.finished` facts hold; the issue stays **In Main** through the
**agent acceptance gate** (`launch-aat` → `aatSatisfied` when enabled); **In Main → In UAT** only after gate satisfaction **and**
`uatContainsLatestMerge` — not on merge alone. Legacy merge/UAT handlers still set **`Stage`** when the engine does not own the
issue (`ownedByV2Engine` in `issue-agent-handlers.js`).

### Ship lease (`/ship-issue`)

Grammar and helpers: `scripts/issue_pipeline_v2_ship_lease.js`. The orchestrator edits one issue comment in place:

`<!-- v2:ship lease=<session-id> at=<ISO-8601> next=<short-token> -->`

**Fresh** means `now − at` is strictly less than two heartbeats: 60 minutes each while `Stage` is before **In Main** (default), 6 hours each from **In Main** onward (D4 monitor cadence). When the watchdog has no `Stage` (for example on org fields that are not loaded) and the issue still carries the **`ship-issue`** label, treat the lease as on the **6 h** monitor heartbeat. A fresh lease counts as live work in `issue_busy_watchdog.js` and sets `shipLeaseFresh` on engine facts so `progress.babysit-fallback` and `progress.babysit-review-debt` do not fire. A **stale** lease (or no marker) does not block those rows. A second orchestrator that wakes and sees a fresh lease held by another id should exit without driving the issue.

**Retirement (#2905).** An exiting orchestrator edits **its own** lease comment in place to `next=released`, keeping `lease` and `at` and appending the handoff note (`releaseShipLeaseBody`; releasing twice is a no-op; a comment holding another lease is refused). The released marker stays in newest-lease selection so an older marker cannot resurface; `isFreshShipLease` is false for a selected released marker in every stage, so a lease never suppresses `progress.babysit-fallback` if the engine sends the issue back to delivery. A newer lease from another session still wins. Queued wakes carry the original lease id and run `shipLeaseWakeGuard` before any `start-work`, `busy` change, refresh or re-arm (including after a rewind to In progress): a released, superseded, unknown or missing lease id exits. `start-work --lease-id <released id>` is refused (`ship-lease-released`; `--force --reason` overrides). A new owner invocation uses a fresh lease id. Optional lease attributes `cursor_agent=<id>` (the real provider agent id) and `runner=claude` let the manual archive check attribute ownership; an untyped fresh lease is *unresolved* for archival.

**Provider agent id (#2905).** Successful Cursor launches record the provider agent id as optional `cursor_agent=<id>` on `v2:launch` (including doorbell, babysit, close-out), `v2:resume` and `v2:aat-launch` records. The `v2:aat-relaunch` marker is written before the handoff and its original comment is edited afterwards to add `run=`, optional `commit=<sha256(nonce)>`, `cursor_agent=`, and a companion `v2:launch purpose=delivery` line (PIPE-V2-D-CLOSE-013), so attempts are counted and close-out verification can bind like `v2:resume`. A successful relaunch with `run=` also counts as a delivery launch for close-out authority; pending markers without `run=` and `failed=1` markers do not. `run=` and `agent=` keep their meaning; old records still parse. The engine pool id, run id and lease id are not the Cursor agent id.

**Agent pipeline field reads (bot token).** Cloud agent sessions on the default `GH_TOKEN` (`pawpet-bot`) do not call `GET /orgs/{org}/issue-fields` (404 without Projects scopes). `loadIssueWorkflowFacts` (`scripts/lib/github_issue_workflow_issue_facts.js`) and `parseIssueFieldsByName` (`scripts/issue_pipeline_v2_fields.js`) read `Stage`, `Blocked`, `Attempts`, and optional acceptance fields from each issue REST payload's `issue_field_values`, matched by `issue_field_name`. That path backs `issue_pipeline_v2_ship_status.js`, workflow close-out, and the delivery guard (`scripts/pipeline_delivery_guard.js`). Engine writes in GitHub Actions still load org field definitions with `loadOrgFields` and **`GH_PROJECTS_PAT`**. <!-- pragma: allowlist secret -->

**Delivery handoff.** `issue_pipeline_v2_ship_status.js` uses those name-based reads plus repo mode, scope, and engine-authored launch evidence. For an open, unheld live-v2 ship issue in **In progress** with a confirmed PR or light-plan delivery worker, the coordinator retires its own lease with the engine run ID and cancels its own watches. GitHub events and scheduled reconciliation provide the engine's next signal. <!-- pragma: allowlist secret -->

### Launch and intent review

- **Launch:** the engine starts a Cursor run through `launch-cursor-agent.js` for agents whose runner is in `launchRunners`,
  with the method's skill procedure appended to the prompt. It records `v2:launch-pending` before the handoff, then `v2:launch`
  when the handoff succeeds.

**Versioned doorbell lifecycle (`v=2`, Refs #2997).** Spec, adversarial-review and intent-review doorbells use a two-phase record in `scripts/issue_pipeline_v2_doorbell_launch.js`: engine `v2:launch-pending v=2 … commit=sha256(nonce)` before provider handoff, then `v2:launch v=2 …` only after model verification succeeds (`startedAt` = pending `created_at`, `confirmedAt` = confirmation `created_at`). Terminal `v2:launch-failed` / `v2:launch-deferred` close the attempt. Verdicts may arrive after `startedAt` but only count once the pair is confirmed; edit claims require `confirmedAt`. Unverified agent body edits attribute by brand, never as human. Agents run `node scripts/pipeline_verdict.js await-launch` before writes (`PIPELINE_DOORBELL_V2=1`); the engine enforces convergence. Delivery, babysit and closeout keep unversioned pending/launch markers unchanged.
  (run id) after it, or `v2:launch-failed`; `v2:launch-acked` follows the agent's busy report. `Attempts` holds the failed-run
  count. A pending record with no `busy` label is one failed start (the handoff never happened). An issue that is already
  `busy` is never launched again. Ready → In progress (`ready.launched`) requires a confirmed engine delivery handoff (`confirmedDeliveryLaunch` in launch facts): `busy` alone does not promote (#3096 P3).
- **Babysit resume (`purpose=babysit`).** When an open pipeline delivery PR stalls with `busy` still set, the engine may launch
  a babysit run (`pipeline-claude-run.yml` with `stage=babysit`). Launch records use `purpose=babysit` (not a board `Stage`).
  The prompt is the same babysit-plus driver text as `METHOD_PROMPTS.PR` in `issue_pipeline_v2_launch.js`, plus a `Babysit target: open PR #n` line
  (`pipeline_claude_prepare.js` lists the issue's open `main` PRs for `stage=babysit` with the strict, fail-closed lookup; an unverifiable list fails the prepare step so the run is retried rather than started unscoped), so an issue-level state such as a failed acceptance
  cannot turn the run into a new delivery that ignores the triggering PR (found on #3046 / #3032). Event-driven babysit
  on PR open/sync: `pull-request-relay.yml` relays to trusted `workflow_dispatch` on `main` (same pattern as `pr-review-request.yml`).
  Live babysit when repo variable `AUTO_BABYSIT_LIVE` is `on` and the PR is in R1 scope with one `Refs #n` (including issue `prAuthors`);
  records launch markers on the linked issue. Before launching it refuses when an owner already holds the PR (GH-04a): the linked
  issue is `busy`, the PR is an execute-plan programme PR (`tick` owns it), a fresh `v2:ship` lease exists, or a run marker from a
  trusted author was updated within the last hour. It re-reads the PR head just before launch and does nothing if the head moved.
  It never runs the universal babysit loop on its own: no checkout, rebase or push. Otherwise it posts one "not launched" note per
  PR revision and reason. Engine `progress.babysit-*` rows remain the unattended fallback when in-session babysit stops.
- **Intent review:** `v2:intent-review agent=<login> merge=<sha>` asks an agent that did not author the linked PRs to review
  the merged change against the issue's original intent (skill: `.cursor/skills/intent-review-agent`). Each finding becomes a
  new issue attached as a GitHub sub-issue of #n and starting `<!-- v2:follow-up of=#n -->`, without `Stage`. The engine counts the chain depth from the parents'
  bodies and puts depth 1–2 in To do, deeper in Backlog. A review counts for one merge; a later merge needs its own.
  When `aat.enabled` is on and both `Acceptance` and `Acceptance fail reason` exist, a non-follow-up does not get this
  doorbell: that check is part of agent acceptance. Follow-ups still get it. If either field is missing, the tick logs
  `acceptance.field-missing` once and keeps this doorbell. In `.github/pipeline-agents.json`, `aat.enabled` is true (Refs #2448). The flag stays true if a field later disappears; the acceptance gate is active only while both org fields are present.

### Blocked reasons

| Reason | Kind | Stage | Cleared by |
|--------|------|-------|-----------|
| `question` | human | To do | human reply (the agent re-checks and clears) |
| `no-convergence` | human | In analysis | owner decision (comment or body edit) |
| `decision` | human | any | owner answer |
| `launch-failed` | engine | Ready, In progress (resume), In Main (acceptance launch, scope relaunch), To do (spec doorbell), In analysis (review doorbell) | the engine, when the stage rule no longer ends in a hold; or a human clear, which is a retry |
| `stalled` | engine | To do, In analysis, In progress, In Main | the engine, when the stage rule no longer ends in a hold; or a human clear, which is a retry |
| `paused` | human (owner) | any | the owner sets and clears it |
| `sensitive` | human (owner) | Ready (legacy risky preflight) | owner clears `Blocked`, fixes the body or adds `owner-approved-delivery` and retries; or runs delivery manually |

### Labels (v2)

| Label | Meaning |
|-------|---------|
| `busy` | a delivery agent is working on the issue; do not start a second run |
| `ship-issue` / `delivery-issue` | owner-invoked orchestrator labels; the engine removes both on the **Done** transition (idempotent, 404-safe, same as `busy`) per **PIPE-V2-D-DELIVER-002** and ship-issue skill |
| `ship-issue` (engine) | on **depth-1** intent follow-ups entering **To do** (`followup.todo`), the engine may add `ship-issue` when the parent already had it (PIPE-V2-D-SHIP-002 exception); delivery agents do not set that label on follow-ups |
| `queued` | the engine could not start the assigned runner (Claude WIP cap); retry on the next tick; spec/review agents clear it via `clear-queued` at session start (keeps `busy`); `finish-work` clears both when ending work |
| `delivery-recorded` | `finish-work` recorded merged delivery before In Main; the engine moves Stage and removes it |
| `manual-only` | hand-driven; the engine and autonomous implementation never touch it |
| `needs-owner` | only on execute-plan control issues, where the runtime reads it; not an issue-pipeline state |
| `bug` / `feature` / `task` | issue form type; the Definition of Ready is checked per form |

**Label CLI (REST only, label-only; no issue body is sent):**

| Command | Effect |
|---------|--------|
| `node scripts/github_issue_workflow.js add-label --issue <n> --label <name> [--label <name> ...]` | adds each label |
| `node scripts/github_issue_workflow.js remove-label --issue <n> --label <name> [--label <name> ...]` | removes each label |
| `node scripts/github_issue_workflow.js clear-queued --issue <n>` | removes `queued` only |
| `node scripts/github_issue_workflow.js release-work --issue <n> [--reason "<text>"]` | **session release** only: clears `busy`/`queued` and unassigns the caller. Never posts `v2:delivered`, never closes the issue. Allowed when Stage is To do / In analysis / In Main / In UAT, or In progress / Ready with an engine/human delivery hold (`Blocked` set). Refused during ordinary In progress delivery — use validated `finish-work` instead. |
| `node scripts/github_issue_workflow.js finish-work --issue <n> --pr <merged PR> [--force --reason "<text>"] [--dry-run]` | **validated delivery**: checks DoD (`dodComplete` / shared `delivery_dod.js`), no open linked PR, PR merged into `main`, claim; posts `v2:delivered` then clears `busy`. Accepted at **every Stage**; before In Main it adds `delivery-recorded` and the engine moves the issue to In Main ([GITHUB-ISSUE-WORKFLOW-R-010](../domains/cross-domain/features/github-issue-workflow.md#requirements)). For a light-plan it also adds the launch label (`go`) after the record, so acceptance can start (R-013). **Refuses (`stale-checkout`)** when `main` has pipeline script commits this checkout lacks: run it from `origin/main` (R-012). Bare `finish-work` on To do / In analysis is refused — pass `--pr`, or use `release-work`. **`--force --reason`** overrides only a foreign claim holder (stale ship lease or launch), never DoD or PR checks; it posts the `start-work:force` reason only after every check passes and never on `--dry-run` (the plan shows it as `wouldPostForceComment`). |
| `node scripts/github_issue_workflow.js finish-work --issue <n> --no-work --reason superseded\|duplicate\|already-shipped --by "<ref>" --body "…"` | **validated no-work** closure: closes `not_planned`; terminal for `/ship-issue` / `/delivery-issue`. |
| `node scripts/github_issue_workflow.js start-work --issue <n> [--method light-plan] [--lease-id <id>] [--force --reason "<text>"]` | claim before work: sets `busy`, self-assigns, posts start comment. `--method light-plan` puts the `v2:hand-start` record in that comment (hand-started light-plans only, R-011). **Refuses (exit 2, no writes)** when another session holds a fresh `v2:ship` lease (`lease=` not the caller's `--lease-id`) or a foreign live `v2:launch` (younger than method-aware `stalledInactivityHours` and not reported done). The caller's own engine run is never foreign: doorbell launch matched by `commit=sha256(PIPELINE_RUN_NONCE)`, or the latest delivery/babysit/closeout launch whose `agent=` is `PIPELINE_AGENT_ID` when the record has no `commit=`. Stale launches and `busy` after a done/handoff verdict are not holders. **`--force --reason`** posts the reason, then proceeds (recovery after a crashed agent). Ship legs pass the orchestrator lease as `--lease-id`. |
| `node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base <branch> --title "<text>" [--integration-branch <branch>] [--force --reason]` | before opening a delivery or spin-off PR: runs **`pipeline_delivery_guard.js` implement** first (Stage + actor; exit 2/4/5), then **blocks (exit 2)** when another open PR into the **same base** shares the **task id** (issue number in the head branch or a leading `#n` in the title), closes the issue with `Closes`/`Fixes`/`Resolves #n`, or has normalized-title Jaccard ≥ 0.6; **fails closed (exit 2)** when the open-PR list cannot be read or reaches the 1000-entry limit; **warns (exit 0)** on `Refs` overlap alone on the same base, or on task id / `Refs` overlap across **different** bases (light-plan phase into integration plus release into `main` is allowed). Exempts PRs whose head is `--integration-branch`. |
| `node scripts/pipeline_delivery_guard.js --operation <analyse\|request-delivery\|implement\|maintain-pr\|merge\|closeout\|handoff> --issue <n> --role <role> [--pr <n>] [--wait-launch] [--json]` | cooperative Stage/actor gate for v2-owned issues (PIPE-V2-D-DELIVER-008). Exit **0** allowed, **2** refused, **4** park (unreadable state), **5** launch-pending (workers may pass `--wait-launch`). Repo-read `ISSUE_PIPELINE_V2` mode and `ISSUE_PIPELINE_V2_LABEL` scope are authoritative: local env cannot downgrade live `on` to `off`/`dry-run`, upgrade mode, or diverge scope; a failed repo read is **unknown** (`config-unreadable`), not legacy fallback. `closeout` needs no approval, has no Stage or pipeline-mode gate, and is not refused by an engine hold (GITHUB-ISSUE-WORKFLOW-D-014, D-015). For `merge`, the owner can approve one PR by commenting exactly `Approve merge of #<pr>` on it (new comment, unedited; GITHUB-ISSUE-WORKFLOW-D-012; not needed under `/babysit-plus` or `/babysit-uat`, which skip this guard, D-013); holds, a set Stage and pending launches still apply. Pending `v2:launch-pending purpose=delivery` never authorises mutations; engine delivery workers wait bounded then proceed or exit. `--force` does not override the Stage gate on mutations. |

Pipeline agent skills and remedial scripts (including `scripts/e2e_debug_status.mjs` claim/release) use these instead of `gh issue edit --add-label` / `--remove-label`, which can rewrite the issue body.

**Claim order.** `delivery-issue`, `light-plan`, `ship-issue`, and babysit-plus issue claims call `start-work` first. **`/delivery-issue` §Intake** then runs `ensure_pipeline_v2_scope.js` when `ISSUE_PIPELINE_V2_LABEL` is configured (PIPE-V2-D-DELIVER-007). Delivery and light-plan call `check_duplicate_open_pr.js` immediately before opening a PR (pass `--force --reason` only when intentionally overriding).

**Retired labels (may still appear on old issues):** **`in-prod`** — PIPE-AAT-D-016: not added on the v2 Done path. **`AAT-progress` / `AAT-passed` / `AAT-failed`** — PIPE-AAT-D-015: not written by the pipeline CLI. Acceptance state is the org **`Acceptance`** field; the verdict record is the `<!-- v2:aat … -->` marker on the agent comment ([github-labels.md](./github-labels.md) §Agent acceptance).

### Umbrella issues (PIPE-UMB-D-001)

An **umbrella** is an issue that has GitHub sub-issues. Its own delivery is still tracked by its own PRs, but its **Stage** follows its sub-issues:

- It moves **In progress → In Main** and **In Main → In UAT** only when **every** sub-issue is at **In Main**, **In UAT** or **Done**. A sub-issue closed as *not planned* is not a blocker. A sub-issue with an empty Stage counts as Backlog and blocks.
- A `Refs #n` link from a pull request does **not** move an umbrella on its own. The link still counts for the umbrella's own merges and open PRs, but the Stage move is decided by the rollup. The Refs-versus-Closes split for Done (#2363 §5.1) is unchanged.
- The rollup never moves an umbrella backwards. If a sub-issue regresses after the umbrella is In Main, the umbrella stays where it is and the engine logs the blockers.
- A sub-issue list or stage that cannot be read **fails closed**: nothing moves, and the error is logged.
- The **engine** (`ISSUE_PIPELINE_V2=on`) re-evaluates the umbrella on every tick, so it moves as soon as the last sub-issue reaches In Main. The **legacy handlers** only block: they check the same rule at merge and UAT, but nothing re-runs them when a sub-issue later moves, so the umbrella then needs the engine or a manual move.
- Implementation: `scripts/issue_pipeline_v2_umbrella.js` (rule and readers), `decideInProgress` and `decideInMain` in `scripts/issue_pipeline_v2_decide.js`, and `umbrellaClear` in `.github/scripts/issue-agent-handlers.js`. Tests: `scripts/issue_pipeline_v2_umbrella.test.js` and the umbrella case in `.github/scripts/issue-agent-handlers.test.js`.

### Agent acceptance (`/AgentAcceptance`)

Holistic acceptance on a **parent** issue. With `aat.enabled` false it stays human- or agent-invoked and does not gate In UAT. With `aat.enabled` true (the repo config since #2448 P4) and both org fields present, it is the engine's blocking gate from **In Main** to **In UAT** for issues that are not follow-ups: `aatSatisfied` for `delivery.lastMergeSha` and `uatContainsLatestMerge` are both required. Follow-ups keep intent review. The production-deploy guard stays on #2424.

1. **Eligibility:** Parent issues only — not bodies with `<!-- v2:follow-up of=#n -->`. **Auto-skip (PIPE-AAT-D-017, PIPE-AAT-D-018):** when `aat.autoSkip.enabled` is true and every changed path across **all merged PRs linked to the issue** matches `aat.autoSkip.globs` with no sensitive paths, the engine skips the blocking acceptance launch for that merge and uses the non-gating intent-review doorbell instead (amends PIPE-AAT-D-005 for that case).
2. **Verdict CLI:** `aat-pass`, `aat-fail`, and `aat-inconclusive` post the verdict comment and append the `v2:aat` marker (REST via `github_issue_workflow.js`, not `gh issue edit`); they do not add or remove labels. The engine reads the marker and writes org `Acceptance` / `Acceptance fail reason` when the verdict counts; legacy `AAT-*` labels are not used. **Token:** `GH_TOKEN` or `PAWPET_CLAUDE_TOKEN` in agent sessions. Agents never write `Stage`, `Acceptance`, or `Acceptance fail reason` by hand.
3. **Verdict record:** last line of the verdict comment, `<!-- v2:aat verdict=pass|fail|inconclusive merge=<sha> -->`. A fail includes `reason=scope|implementation|quality`. Pass and inconclusive omit `reason`. `inconclusive` is a verdict, not a reason. A fail without a known reason is ignored. Only a listed agent's comment newer than the engine's latest `v2:aat-launch` for that merge counts.
4. **INCONCLUSIVE and timeout** share `aat.maxInconclusive` per merge, then `Blocked=stalled` while the issue stays In Main. A launch still inside `aat.timeoutMin` is not relaunched. A timeout is not a fail. A launch that failed to start (`v2:aat-launch … failed=1`) is not an attempt: it is retried on the launch backoff, then `Blocked=launch-failed`. A newer merge releases either hold (§Holds). Verdicts are compared to the latest launch that started.
5. **Fail paths (PIPE-AAT-D-021):** `scope`, `implementation` and `quality` are all blocking, and each relaunches delivery once for the merge under test. `scope` and `implementation` return to In progress; `quality` stays In Main. The blocking fix lands as one PR that `Refs` the parent and is babysat to merge; that merge is a newer linked merge into `main`, so acceptance runs again. No issue is filed for a blocking fix, and no follow-up issue holds the parent. Non-blocking items never hold: a nit is a PR that names the parent in prose only, and larger evolution is an ordinary issue. <!-- pragma: allowlist secret -->
6. **Waiver:** a human `Manual` or `Skipped` is bound with `v2:aat-waive` for one merge. `Manual` is cleared when the latest merge changes. `Skipped` stays, and the new merge gets its own waive. A bound waiver is not overwritten by a pass or a newer fail.
7. **Checks:** Original intent (summary, acceptance criteria, Definition of Done) and behaviour on `main` at the merge SHA. `scope` means a stated criterion or planned phase has no merged implementation. `implementation` means the work was attempted and the behaviour on `main` is wrong. `quality` means the behaviour matches and one small fix remains; it still blocks In UAT and is remediated as in item 5. A pass means nothing blocking has to merge before In UAT; non-blocking nits and evolution are routed by Phase 7 and never gate.

Skill: [`.cursor/skills/agent-acceptance/SKILL.md`](../../.cursor/skills/agent-acceptance/SKILL.md).

### Production-deploy acceptance guard ([#2424](https://github.com/AgathaTrack/AgathaTrack/issues/2424))

After UAT is green and before `deploy-prod` runs, **`scripts/ci/aat-prod-gate.js`** blocks promotion when an engine-owned merge in the promoted SHA still lacks a satisfying acceptance verdict. The rules are shared with the In Main gate (#2448) via `scripts/issue_pipeline_v2_acceptance.js` (`aatGateOn`, `deriveAatState`, `aatSatisfied`, `newestActionable`), so the engine and the prod workflow cannot disagree.

| Control | Where | Meaning |
|---------|-------|---------|
| `AAT_GATE` | repo variable | unset / `off` (default): no API calls, step passes. `dry-run`: job summary lists would-block merges, never fails deploy. `on`: fails `resolve-trigger` when any gated merge is unsatisfied. Unknown values run as `dry-run`. |
| `aat.enabled` | `.github/pipeline-agents.json` | When `false`, the guard makes no API calls. When `true` (repo config since #2448 P4) but either org field `Acceptance` / `Acceptance fail reason` is missing, it may call **`loadOrgFields` only** (field definitions), then returns without reading issues or blocking. Full reads and blocking need both fields present and `AAT_GATE` `dry-run` or `on` (with token). |
| `AAT_GATE_READ_TOKEN` | repo secret | Read-only token for issue and org Projects field reads. **Required** in `dry-run` and `on`. There is no fallback to workflow `GITHUB_TOKEN` (it cannot read the board fields). `ENGINE_PAT` is never passed to `deploy-prod.yml`. |
| `aat_override_reason` | `deploy-prod` `workflow_dispatch` input | When set by a login in repo variable **`AAT_OVERRIDE_ACTORS`**, an `on` gate passes and the reason is recorded in the job summary. Automatic UAT dispatch never sets it. |

**Gated set:** parent issues in `In Main` or `In UAT` whose latest merge is an ancestor of the promoted SHA; `In progress` issues whose newest actionable verdict for that merge is a `scope` or `implementation` fail; follow-ups and `manual-only` issues are exempt. Honour `ISSUE_PIPELINE_V2_LABEL` while it is set.

**Enablement (owner):** add `AAT_GATE_READ_TOKEN`, set `AAT_GATE=dry-run`, soak one promotion, then `AAT_GATE=on` when ready. Full promotion flow: [promotion-contract.md](../pipelines/promotion-contract.md) (§Prod deploy behaviour).
