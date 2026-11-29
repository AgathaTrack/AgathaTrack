---
title: Launch the To do column as one batch to Done — spec and delivery proposal
owner: Agent efficiency
audience: agent
status: proposed
status_since: 2026-11-29
last_updated: 2026-11-29
folds_into: docs/domains/cross-domain/features/github-issue-workflow.md
tags: [agent, pipeline, skill, ship-issue, analyse-issue, delivery-issue, batch]
---

# Launch the To do column as one batch to Done — spec and delivery proposal

> **Proposal, not accepted.** Nothing here changes behaviour yet. The decisions in §4.7 are open. When accepted, they
> become `PIPE-V2-D-BATCH-*` rows in `github-issue-workflow-wire.md` (`Planned`), and this doc is folded into the
> operations doc and deleted.
>
> **Revision 2 (2026-11-29).** The owner asked for the batch to take issues from To do all the way to Done, not only
> through analysis, with the overflow above the WIP limit queued. This revision replaces the analysis-only scope and
> the per-wave owner approval from revision 1.

## 1. Outcome

One owner command takes every eligible **To do** issue through analysis, delivery, AAT, UAT and **Done**. Work above
the WIP limit waits in a queue, and the queue drains as slots free. The owner approves the plan once. Escalation items
are approved by name, and nothing is launched outside the approved plan.

## 2. What is true today (checked 2026-11-29)

| # | Fact | Evidence |
|---|------|----------|
| F1 | 12 open issues are in **To do**. Eleven are slices S4–S14 of umbrella #2717 (pipeline close-out audit). #2742 is S1–S3 | Org field `Stage` = To do; #2717 body |
| F2 | #2742 (S1–S3) was already delivered in #2726. It needs a DoD tick and `finish-work`, not analysis | #2742 body: "Delivered in #2726" |
| F3 | A wake dispatches **one** issue. `mission=analyse` requires `issue_number` | `scripts/issue_pipeline_wake.js` (`resolveDispatchTarget`); PIPE-V2-D-ANALYSE-002 |
| F4 | Ready delivery is capped at **8** by default (`limits.wip`). The repo variable `WIP_LIMIT=off` lifts that cap for a run, so the cap is a default, not a hard bound. Claude runner jobs are capped at **5** (`limits.runnerWip.claude`) | `.github/pipeline-agents.json`; `github-issue-workflow-operations.md` (switches table, `WIP_LIMIT`); `applyWipOverride` in `scripts/issue_pipeline_v2_config.js` |
| F5 | A Ready issue above the cap gets `ready.queued` and waits. The count is engine-started In progress plus Ready issues holding a launch reservation. In Main, In UAT and Done do not count | `scripts/issue_pipeline_v2_decide.js` (`ready.queued`, `facts.wip >= limits.wip`); `scripts/issue_pipeline_v2_tick_facts.js` (`countEngineWip`) |
| F6 | Queued issues have **no ranking**. The tick works through the board in read order. Queue ranking is out of scope for pipeline v2 (#2426) | No sort in `scripts/issue_pipeline_v2.js`; `pipeline-v2-concurrency-queue.md` |
| F7 | All dispatches share one `concurrency` group. Pending runs can be displaced. The fix is an open owner decision (PIPE-V2-CQ-R-001, D-QUEUE-001) | `pipeline-v2-concurrency-queue.md` |
| F8 | Ready auto-launches delivery unless the issue carries `analyse-only`. `analyse-only` plus `ship-issue` still launches (PIPE-V2-D-SHIP-006) | `analyse-issue` SKILL §Ready boundary; PIPE-V2-D-ANALYSE-004, PIPE-V2-D-SHIP-006 |
| F9 | An issue with an open **blocked by** link gets no stage writes (`blocked-by` row). The check uses the blocker's open state | `scripts/issue_pipeline_v2_decide.js` (`blocked-by`, `blockedByOpen`) |
| F10 | Risky-scope delivery sets `Blocked=sensitive` unless the owner-only label `owner-approved-delivery` is present | `scripts/issue_pipeline_v2_decide.js` (`ready.risky-scope`); `docs/agent-efficiency/github-labels.md` |
| F11 | Seven owner decisions (D1–D7) are still open on #2717. Four slices are sensitive: S3 (`deploy-prod.yml`), S8 R7 (who may auto-approve an execute-plan), S9/S10 (workflow edits), S11 (CI gate) | #2717 §Additional Context, §Security or Sensitive Area |
| F12 | Most slices touch the same engine files (`scripts/issue_pipeline_v2_*.js`, `.github/pipeline-agents.json`). Their `agent-paths` globs overlap | #2717 `agent-paths` block |
| F13 | Delivery of a `Method: PR` issue is driven in-session by the babysit driver. If the run cannot finish, the engine resumes it after `babysitFallbackHours` (4 h) | `.cursor/skills/delivery-issue/SKILL.md` §Timeout handoff; `limits.babysitFallbackHours` |

**Reading.** The engine already does the hard part: it queues over-cap Ready issues, honours dependencies, and holds
risky scope. What is missing for a single batch is (a) a driver that feeds it the whole set, (b) an order for the
queue (F6), (c) automatic serialisation of overlapping members (F12), and (d) a way to keep a member out of delivery
until its decisions are recorded.

## 3. Options considered

| Option | Shape | Verdict |
|--------|-------|---------|
| A. Fan-out | N parallel `/ship-issue <n>` sessions | **Reject.** N parked sessions and timers. Wakes race under one concurrency group (F7). Delivery collides on shared files (F12). No single place to see or stop the batch |
| B. Engine batch | One workflow dispatch with an issue list, or a batch mission in the engine | **Defer.** Changes PIPE-V2-D-ANALYSE-002 and the workflow inputs (CI-adjacent, sensitive). Should follow the queue decision (D-QUEUE-001) |
| **C. Batch router with engine queue (recommended)** | One owner-invoked session writes the batch plan, labels members, drives analysis wakes with a cap, then hands delivery to the engine's own WIP queue. It parks once and monitors until every member is Done or held | **Recommend.** Keeps the single-issue engine contract. Each member goes through the same rows and holds. Needs the two small engine changes in §4.6 |

## 4. Recommended spec (Option C)

### 4.1 Invocation

| Command | Effect |
|---------|--------|
| `/ship-issue --todo` | Plan for the **org To do column** only (`Stage` = To do, open). Backlog is never included by `--todo` |
| `/ship-issue <n> <n> …` | Plan for the named issues only. Named issues may be in To do or Backlog and must pass §4.2 |
| `/ship-issue --todo-status` | Read-only table: every member, its stage, holds, queue position and what it waits for |
| `/ship-issue --todo --stop` | Adds a batch `paused` hold to the lease. No member gets new wakes. In-flight runs finish their current action |

Every write is preceded by a **plan**: members, skipped members with reasons, dependency links to add, overlap
serialisation, and escalation members with their approval state. The owner approves the plan once by re-running with
`--live`, the same default as `issue_pipeline_wake.js`.

### 4.2 Eligibility

A To do member joins the batch when all of these hold:

- `Stage` is **To do** (or **Backlog** when named explicitly), and the issue is open
- no `Blocked` value is set and the issue is not `manual-only`
- it is not a **close-out** case. The close-out test is: the issue body has a line `Delivered in #<pr>` and that PR is
  merged into `main`. Such an issue goes to the close-out list (DoD tick and `finish-work`), not to analysis. The
  #2742 case is the fixture for this rule. `issue_pipeline_batch.test.js` must cover it
  (proposal; the exact test is part of PR 3)

Eligibility is **not** blocked by open owner decisions. Analysis is what surfaces them. Delivery is held by §4.4, not
by §4.2.

### 4.3 Analysis

- **Label pass first.** Before any wake, add `ship-issue` to every member and `analyse-only` to every member that has
  an open decision in its body (§4.4). This closes F8 for the whole set before any tick can reach Ready.
- **Paced wakes.** Dispatch `issue_pipeline_wake.js --issue <n> --mission analyse --live` one at a time, and wait for
  that run's `tick` to start before the next (F7 workaround). Those waits are pacing, not a single serial queue.
  Once started, runs proceed in parallel, and **K** bounds how many members are in analysis at the same time. Default
  **K = 3**, which leaves headroom under the Claude runner cap (F4) for review legs.
- **Analysis is done when** the member reaches Ready (the engine logs `mission.analyse.complete`) or holds.

### 4.4 Delivery and the queue

Once a member is Ready and carries no `analyse-only`, the **engine** launches it. The batch does not launch delivery
itself. It controls only *which* members are allowed to reach Ready.

- **Decisions gate.** A member whose body lists an unanswered owner decision keeps `analyse-only`. The batch removes it
  on a later run, once every blocking decision is recorded on the issue. The member waits at Ready-or-earlier and is
  shown as `waiting decision`.
- **Escalations gate.** A member on the §Security or Sensitive Area list (F11) gets `owner-approved-delivery` only when
  the owner names it in the approved plan. The batch never adds that label on its own (F10).
- **Overlap serialisation.** For every pair of members whose `agent-paths` globs overlap (F12), the batch adds a
  **blocked by** link from the later member to the earlier one, in batch order. The engine then holds the later one
  (F9). Members with no overlap run in parallel.
- **Declared dependencies.** Dependencies written in the issue bodies (for example S5 before S4) become **blocked by**
  links in the same way.
- **Queue order.** The engine's queue has no ranking today (F6). The batch writes a sequence marker on each member,
  `<!-- v2:batch seq=<n> -->`, and the engine orders its `ready.queued` candidates by `seq` (§4.6, change E1). Members
  without a marker keep today's behaviour.
- **WIP limit.** The batch never sets `WIP_LIMIT=off` and never edits `limits.wip`. Under the default configuration,
  delivery is capped at 8 by the engine (F4, F5). A repo owner can still lift that cap with `WIP_LIMIT=off`, outside
  this batch. The batch's `plan` mode reports the effective cap so the owner sees it before approving.

### 4.5 Park, monitor and finish

- **One lease.** A single `v2:batch` comment on a control issue lists every member with its stage, holds, queue
  position and next action. It is refreshed on every batch tick.
- **One timer.** The orchestrator re-enters the batch every 30–60 minutes while any member is active, and every
  6 hours once all active members are In Main or later (the existing ship-issue heartbeat, PIPE-V2-D-SHIP-004).
- **Holds stop only the member.** A human hold (`question`, `decision`, `sensitive`, `paused`) takes that member out of
  the active set. An engine hold (`stalled`, `launch-failed`, `no-convergence`) is reported on the lease and is never
  cleared by the batch. The rest of the batch continues.
- **Delivery monitoring.** Each member is driven by its engine-launched run and the babysit fallback resume (F13). The
  batch does not babysit PRs itself. Merge scope follows PIPE-V2-D-SHIP-003, which covers only PRs the run opened.
- **Done.** A member is finished when it reaches **Done**. The batch then removes `ship-issue` from it and posts a
  final summary. The batch is finished when every member is Done or held.

### 4.6 Changes needed (when accepted)

| ID | Where | Change | Sensitive? |
|----|-------|--------|-----------|
| E1 | `scripts/issue_pipeline_v2_decide.js`, `scripts/issue_pipeline_v2.js` | Order `ready.queued` candidates by `v2:batch seq`. Members without a marker keep board order | Engine behaviour: decision row needed |
| E2 | `scripts/issue_pipeline_v2_decide.js` (`blocked-by`) | Optional: treat a blocker as satisfied once it reaches **In Main**, not only when closed. Merged code is already on `main`, so a later member rebases onto it. Without E2, a dependency waits until the blocker issue closes at Done | Engine behaviour: decision row needed (B5) |
| B-1 | `scripts/issue_pipeline_batch.js` (new) | `plan` (read-only: members, skips, links, serialisation) and `apply --live` (label pass, `seq` markers, `blocked by` links, paced analysis wakes, lease). Eligibility and overlap logic live here, not in prose | No |
| B-2 | `scripts/issue_pipeline_batch.test.js` (new) | Fixture tests for each skip reason, the cap K, overlap links, the label-before-wake order, escalation never added automatically | No |
| S-1 | `.cursor/skills/ship-issue/SKILL.md` | Add the `--todo` forms, the batch lease, and per-member holds | No |
| S-2 | `.cursor/skills/analyse-issue/SKILL.md`, `.cursor/skills/delivery-issue/SKILL.md` | Point the batch at the existing single-issue legs. Leg behaviour unchanged | No |
| C-1 | `scripts/check_ship_issue_skill.js` | Invariants: labels before wakes, `--live` required for writes, escalation never added by the batch | No |
| CL | `.claude/skills/*` | Pointers only, as today (CLAUDE.md §Claude Code mechanics) | No |

### 4.7 Decisions needed from the owner

| ID | Question | Recommendation |
|----|----------|----------------|
| B1 | Option C (batch router with engine queue) over fan-out (A) and engine batch (B)? | Yes, C |
| B2 | The owner approves the batch plan **once**, instead of per wave? | Yes. The plan lists members, dependency links, serialisation and escalation approvals. The engine then runs it |
| B3 | Queue order: batch sequence (E1), or keep board order? | Batch sequence. Board order is arbitrary (F6) |
| B4 | Overlapping members serialised automatically by `blocked by` links? | Yes |
| B5 | Dependency satisfied at **In Main** (E2), or only when the blocker closes at Done? | In Main. Done waits on AAT and UAT and would slow every chain. Merged code is on `main` |
| B6 | Analysis cap K | 3 |
| B7 | Land the queue fix (PIPE-V2-CQ-R-001, D-QUEUE-001) before a batch larger than 3? | Yes. A burst of wakes is the risk the queue fix addresses (F7) |
| B8 | Where does the batch live: a new control issue, or a child of #2697 (`/ship-issue`)? | Child of #2697. It is the same router |

### 4.8 Applied to the current column (for the owner; not executed)

| Member | Slice | Order and links the batch would propose |
|--------|-------|-----------------------------------------|
| #2742 | S1–S3 (delivered in #2726) | **Close-out only**: tick DoD, `finish-work`. No delivery, not in the batch queue |
| #2741 | S5 (DoR lint, `dod:post-merge` marker) | Batch position 1. Needs D7 recorded |
| #2743 | S14 R1 (behaviour-doc drift) | Batch position 2. Docs only |
| #2744 | S4 (close-out rule) | `blocked by` #2741 (S5 before S4). Needs D1 recorded. Also overlaps #2745 on `issue_pipeline_v2_decide.js`, so it is serialised with it |
| #2745 | S6 (one driver per issue) | Needs D6 recorded. Serialised after #2744 by overlap |
| #2746 | S7 (AAT `quality` owner) | Needs D3 recorded. Overlaps #2744 on the acceptance module, so serialised after it |
| #2747 | S8 phase 1 (execute-plan owner-only) | Needs D2 recorded. Overlaps #2748 on `.github/pipeline-agents.json`, so serialised with it |
| #2748 | S9 (runners vs methods) | Needs D4 recorded. Overlaps #2747 |
| #2749 | S10 (one task builder) | `blocked by` #2744 (S4 R5 uses the resume note). R2 edits workflow inputs: named approval |
| #2750 | S11 (pipeline tests in CI) | **CI gate change**: needs D5 recorded and `owner-approved-delivery` named by the owner |
| #2751 | S12 (lifecycle tests) | `blocked by` the rows it tests (#2744, #2741, #2745, #2746, #2747) |
| #2752 | S13 (duplication and hygiene) | Last. `blocked by` #2751 |

The links are a proposal. The planner computes the real overlaps from `agent-paths` when `--todo` runs. The overlap
check must catch the #2744 / #2745 pair on `scripts/issue_pipeline_v2_decide.js`, and the #2747 / #2748 pair on
`.github/pipeline-agents.json`, or it is not fit for purpose. Members whose
decisions are open stay at `analyse-only` (§4.4) and show `waiting decision`.

## 5. Delivery suggestion

Atomic PRs, one outcome each (`docs/agent-efficiency/atomic-pr-policy.md`):

| PR | Outcome | Depends on |
|----|---------|------------|
| 0 (this PR) | Proposal doc only. No behaviour change | — |
| 1 | Engine: queue order by `v2:batch seq` (E1), with decision row and tests | B3, B7 |
| 2 | Engine: dependency satisfied at In Main (E2), if accepted, with decision row and tests | B5 |
| 3 | `scripts/issue_pipeline_batch.js` `plan` mode (read-only) with tests. `PIPE-V2-D-BATCH-*` rows as `Planned` | B1, B2, B8 |
| 4 | `apply --live`: label pass, `seq` markers, `blocked by` links, paced analysis wakes, lease, stop switch. Skill mirrors and check-script invariants | PRs 1 and 3; B6 |
| 5 | Fold this doc into the operations doc; delete it | PRs 1–4 merged |

**Live check before the full column.** Run `--todo` on a three-issue set first (for example #2741, #2743 and #2752).
Confirm that labels land before wakes, that no tick is displaced, that queue order follows `seq`, that an overlapping
pair is serialised, and that a member reaches Done without any owner act beyond the plan. Then run the full column.

**Sequencing against #2717.** Do not approve the full column until #2742 is closed out and S4 and S6 are on `main`.
Until then the batch would run into the stalled and duplicate-delivery failures that #2717 documents (#2418, #2419,
#1541), and would multiply them.

## 6. Risks

| Risk | Mitigation |
|------|-----------|
| Twelve deliveries running through AAT and prod in one go | WIP limit 8 (F4). Overlap serialisation (§4.4). The stop switch (§4.1) pauses new wakes |
| A dispatch is displaced by the shared concurrency group (F7) | Paced analysis wakes. Queue fix (B7) before any batch over 3 |
| An escalation item runs without approval | `owner-approved-delivery` only when named in the approved plan. A script test asserts the batch never adds it (C-1) |
| A member with an open decision reaches Ready and launches | `analyse-only` stays on until the decision is recorded (§4.4) |
| Queue order looks arbitrary | `seq` ordering (E1). Without E1 the queue follows board order (F6), and §4.8 says so |
| Cost: twelve full chains of spec, review, delivery, AAT | Plan approval once; WIP limit; K = 3 for analysis; the stop switch |
| The batch and the engine disagree about a member's state | The batch reads the engine's stage and holds each tick and writes no `Stage` (existing engine-only rule) |

## 7. How the facts were checked

```bash
node scripts/issue_pipeline_wake.js --help                                   # F3: one issue per dispatch
grep -n "wip\|runnerWip" .github/pipeline-agents.json                        # F4
grep -n "ready.queued" scripts/issue_pipeline_v2_decide.js                   # F5
grep -n "blocked-by\|blockedByOpen" scripts/issue_pipeline_v2_decide.js      # F9
grep -n "owner-approved-delivery" scripts/issue_pipeline_v2_decide.js        # F10
grep -n "sort(" scripts/issue_pipeline_v2.js                                 # F6: no ranking
```

F1, F2 and F11 were read from the live board and the #2717 and #2742 bodies on 2026-11-29.
