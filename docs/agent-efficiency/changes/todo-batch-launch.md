---
title: Launch the To do column as one batch — spec and delivery proposal
owner: Agent efficiency
audience: agent
status: proposed
status_since: 2026-11-29
last_updated: 2026-11-29
folds_into: docs/agent-efficiency/github-issue-workflow-operations.md
tags: [agent, pipeline, skill, ship-issue, analyse-issue, delivery-issue, batch]
---

# Launch the To do column as one batch — spec and delivery proposal

> **Proposal, not accepted.** Nothing here changes behaviour yet. The owner decisions in §4.7 are open. When accepted,
> the decisions become `PIPE-V2-D-BATCH-*` rows in `github-issue-workflow-wire.md` (`Planned`) and this doc is folded
> into the operations doc and deleted.

## 1. Outcome

One owner command moves every eligible **To do** issue through analysis, and lets the owner release delivery in
ordered waves, without starting parallel `/ship-issue` sessions and without skipping the owner decisions or the
escalation gates.

## 2. What is true today (checked 2026-11-29)

| # | Fact | Evidence |
|---|------|----------|
| F1 | 12 open issues are in **To do**. All are `task` items: eleven are slices S4–S14 of umbrella #2717 (pipeline close-out audit), and #2742 is S1–S3 | Org field `Stage` = To do, `list_issues` with `field_filters` |
| F2 | #2742 (S1–S3) was already delivered in #2726. It needs a DoD tick and `finish-work`, not analysis | #2742 body: "Delivered in #2726" |
| F3 | A wake dispatches **one** issue. `mission=analyse` requires `issue_number` | `scripts/issue_pipeline_wake.js` (`resolveDispatchTarget`), PIPE-V2-D-ANALYSE-002 |
| F4 | The Ready queue is capped at **8** (`limits.wip`). Claude runner jobs are capped at **5** (`limits.runnerWip.claude`). Cursor has no repo-side cap | `.github/pipeline-agents.json` |
| F5 | All dispatches share one `concurrency` group. Pending runs can be displaced, and the queue fix is still an open owner decision | `pipeline-v2-concurrency-queue.md` (PIPE-V2-CQ-R-001, D-QUEUE-001). Documented workaround: batch the label and comment edits, run one wake, wait for that run's `tick` to start before touching the next issue |
| F6 | Ready auto-launches delivery unless the issue carries `analyse-only`. A bulk intake without that label lets delivery start on any issue that reaches Ready | `analyse-issue` SKILL §Ready boundary, PIPE-V2-D-ANALYSE-004 |
| F7 | Seven owner decisions (D1–D7) are still open on #2717. Four slices are sensitive: S3 (`deploy-prod.yml`), S8 R7 (who may auto-approve an execute-plan), S9/S10 (workflow edits), S11 (CI gate) | #2717 §Additional Context, §Security or Sensitive Area |
| F8 | Most slices touch the same engine files (`scripts/issue_pipeline_v2_*.js`, `scripts/issue_pipeline_v2_decide.js`, `.github/pipeline-agents.json`). Parallel delivery would collide | #2717 `agent-paths` globs |
| F9 | The repo's own rule is parallel agents only on disjoint paths | `.cursor/rules/agent-coordination.mdc`, `spawn-sprint-agents` §Never parallelize |

**Reading.** "Launch To do" is analysis: To do is the input to spec and review, and it writes no code. Delivery is a
separate, later step gated on `analyse-only` removal and the owner's decisions (F6, F7). The batch should cover
analysis by default and treat delivery as an explicit, per-wave owner act.

## 3. Options considered

| Option | Shape | Verdict |
|--------|-------|---------|
| A. Fan-out | N parallel `/ship-issue <n>` sessions, one each | **Reject.** N parked sessions and N timers. Wakes race under one concurrency group (F5). Delivery collides on shared files (F8). No single place to see or stop the batch |
| B. Engine batch | One workflow dispatch with an issue list, or `mission=analyse` without `issue_number` | **Defer.** Changes PIPE-V2-D-ANALYSE-002 and workflow inputs (CI-adjacent, sensitive). Should follow the queue decision (D-QUEUE-001) |
| **C. Batch router (recommended)** | One owner-invoked session resolves a set, labels it in one pass, wakes it sequentially with pacing, and parks once. Analysis is one wave. Delivery is a sequence of owner-approved waves | **Recommend.** Uses the existing single-issue engine contract unchanged. Each issue still goes through the same rows and holds |

## 4. Recommended spec (Option C)

### 4.1 Invocation

| Command | Effect |
|---------|--------|
| `/analyse-issue --todo` (or `/analyse-issue <n> <n> …`) | Analysis batch over the eligible To do members (§4.2) |
| `/ship-issue --wave <name>` | Delivery for one owner-approved wave (§4.4). Never runs by default |
| `/ship-issue --todo-status` | Read-only table: every member, its stage, holds, and what it is waiting for |

All write commands are preceded by a plan preview: the member list, the skipped members and the reason for each skip.
Nothing is written until the owner re-runs with `--live`, matching the `issue_pipeline_wake.js` default.

### 4.2 Analysis eligibility

A member is eligible when all of these hold:

- `Stage` is **To do** or **Backlog**
- no `Blocked` value is set
- the issue is not `manual-only`
- no open *blocked by* link
- `analyse-only` is not already present (already in flight)
- the issue is not already merged into `main` by a linked PR (the #2742 case; route to close-out)

Open owner decisions do **not** block analysis. Surfacing them is what the spec and review agents are for.

### 4.3 Pacing (analysis wave)

1. **Label pass first.** Add `analyse-only` to every selected issue before any wake. This closes F6 for the whole set
   before any tick can reach Ready.
2. **Sequential wakes with a cap.** Dispatch `issue_pipeline_wake.js --issue <n> --mission analyse --live` one at a
   time. Wait until that run's `tick` has started before the next wake (F5 workaround). Keep at most **K** issues in
   flight. Default **K = 3**, which leaves headroom under the Claude runner cap of 5 (F4) for doorbelled review legs.
3. **Park once.** One batch lease on a control issue (`v2:batch` marker, §4.5), one timer that re-enters the batch every
   60 minutes while any member is active, and one parking line.

The batch never raises `WIP_LIMIT` and never changes `limits.wip`. Delivery stays capped at 8 by the engine.

### 4.4 Delivery waves

- **Explicit wave list.** The owner names the members of each wave. The batch never picks a wave on its own.
- **Ready only.** A member must be **Ready** with `analyse-only` removed by the owner (PIPE-V2-D-DELIVER-002).
- **Decisions recorded.** Every decision the member's body lists as blocking must be accepted and recorded.
- **Escalations named.** Any member on the §Security or Sensitive Area list (F7) must appear in the wave command
  with explicit approval. The batch never auto-approves one.
- **Disjoint paths.** Two members in one wave must not have overlapping `agent-paths` globs (F8, F9). The planner
  refuses an overlapping wave and suggests the split.
- **Order.** A member waits for every *blocked by* dependency to be In Main or later. Its dependency's wave comes first.

### 4.5 Holds and the control issue

- The batch lease is a single `v2:batch` comment on a control issue, listing each member with its stage, hold and next
  action. The control issue is the umbrella #2717 for this programme, or a new issue under #2697 (decision B6).
- A human hold (`question`, `decision`, `sensitive`, `paused`) takes **only that member** out of the active set. The
  rest of the batch continues.
- An engine hold (`stalled`, `launch-failed`, `no-convergence`) is reported on the lease. It is never cleared by the
  batch (existing rule).

### 4.6 Skill and tooling changes (when accepted)

| Where | Change |
|-------|--------|
| `scripts/issue_pipeline_batch.js` (new) | `plan` (read-only: list, eligibility, reasons) and `apply --live` (label pass, paced wakes). Eligibility and overlap logic live here, not in prose, so they can be tested |
| `scripts/issue_pipeline_batch.test.js` (new) | Fixture tests for each skip reason, the cap K, the overlap refusal and the label-before-wake order |
| `.cursor/skills/analyse-issue/SKILL.md` | Add the `--todo` and list forms. Single-issue behaviour unchanged |
| `.cursor/skills/ship-issue/SKILL.md` | Add the batch lease and `--wave`. Per-member holds stop only that member |
| `.cursor/skills/delivery-issue/SKILL.md` | Add `--wave` gating (§4.4) to the Intake section |
| `scripts/check_ship_issue_skill.js`, `scripts/check_analyse_issue_skill.js` | Add invariants for the batch forms (labels before wakes, no `--live` by default, escalation named) |
| `.claude/skills/*` | Pointers only, as today (CLAUDE.md §Claude Code mechanics) |

### 4.7 Decisions needed from the owner

| ID | Question | Recommendation |
|----|----------|----------------|
| B1 | Option C (batch router) over fan-out (A) and engine batch (B)? | Yes, C |
| B2 | Analysis in-flight cap K | 3 |
| B3 | Analysis scope: all eligible To do, or a named list? | All eligible, with `--todo` as the default form |
| B4 | Delivery waves: owner names each wave, or the batch proposes them? | Owner names each wave. The batch only checks eligibility and overlap |
| B5 | Land the queue fix (PIPE-V2-CQ-R-001, D-QUEUE-001) before any wave larger than 3? | Yes |
| B6 | Where does the batch live: a new control issue, or a child of #2697 (`/ship-issue`)? | Child of #2697. It is the same router |

### 4.8 Applied to the current column (for the owner, not executed)

| Member | Slice | Proposed treatment |
|--------|-------|--------------------|
| #2742 | S1–S3 (delivered in #2726) | **Close-out only**: tick DoD, `finish-work`. Not analysis |
| #2741 | S5 (DoR lint, `dod:post-merge` marker) | Analysis; delivery wave 1 once D7 is accepted |
| #2743 | S14 R1 (docs drift, behaviour doc) | Analysis; delivery wave 1 (docs only) |
| #2744 | S4 (close-out rule) | Analysis; wave 2, after #2741 is In Main (S5 before S4) |
| #2745 | S6 (one driver per issue) | Analysis; wave 2 (needs D6). Not in the same wave as #2744 if they overlap on `issue_pipeline_v2_decide.js` |
| #2746 | S7 (AAT `quality` owner) | Analysis; wave 2 (needs D3) |
| #2747 | S8 phase 1 (execute-plan owner-only) | Analysis; wave 3 (needs D2). Not in the same wave as #2748 (both edit `.github/pipeline-agents.json`) |
| #2748 | S9 (runners vs methods) | Analysis; wave 3 (needs D4) |
| #2749 | S10 (one task builder) | Analysis; wave 4. R2 edits workflow inputs and needs explicit approval |
| #2750 | S11 (pipeline tests in CI) | Analysis; wave 4. **CI gate change**, needs D5 and explicit approval |
| #2751 | S12 (lifecycle tests) | Analysis; wave 4, after the rows it tests land |
| #2752 | S13 (duplication and hygiene) | Analysis; last wave |

The waves are a suggestion. The planner computes the real overlaps from `agent-paths` when the wave is requested.

## 5. Delivery suggestion

Atomic PRs, one outcome each (`docs/agent-efficiency/atomic-pr-policy.md`):

| PR | Outcome | Depends on |
|----|---------|------------|
| 0 (this PR) | Proposal doc only. No behaviour change | — |
| 1 | `scripts/issue_pipeline_batch.js` `plan` mode (read-only) with tests. `PIPE-V2-D-BATCH-*` rows as `Planned` | B1, B3, B4 accepted |
| 2 | `apply --live` for analysis: label pass, paced wakes, batch lease. Skill mirror and check-script invariants | PR 1; B2; B5 if the wave is larger than 3 |
| 3 | `--wave` gating and overlap refusal for delivery. Escalation check | PR 2; B4; #2742 closed out |
| 4 | Fold this doc into the operations doc; delete it | PRs 1–3 merged |

**Live check before the full batch.** Run `analyse --todo` on a three-issue test set first (for example #2741, #2743,
#2752). Confirm: labels land before wakes, no tick is displaced, the lease is current, and no member reaches Ready
without an owner act. Then run the full column.

**Sequencing against #2717.** Do not start any delivery wave until #2742 is closed out and S4 and S6 (close-out and
duplicate-driver rules) are on `main`. Until then the batch would hit the stalled and duplicate-delivery failures
that #2717 documents (#2418, #2419, #1541).

## 6. Risks

| Risk | Mitigation |
|------|-----------|
| Cost: 11 analyses, each with spec and review legs | Cap K; plan preview; owner-named scope |
| A dispatch is displaced by the shared concurrency group (F5) | Sequential wakes; wait for `tick` start; PR 2 waits for the queue decision when a wave exceeds 3 |
| A label mistake lets delivery start from Ready (F6) | Label pass before any wake; `plan` shows the exact label state |
| The batch auto-approves an escalation | Escalation members must be named in the wave command; checked by script and by a skill invariant |
| Two members edit the same engine file in one wave | Overlap refusal from `agent-paths` (§4.4) |

## 7. How the facts were checked

```bash
node scripts/issue_pipeline_wake.js --help                       # F3: one issue per dispatch
grep -n "wip\|runnerWip" .github/pipeline-agents.json            # F4
grep -n "analyse-only" .cursor/skills/analyse-issue/SKILL.md     # F6
grep -n "PIPE-V2-D-ANALYSE-00[24]" docs/agent-efficiency/github-issue-workflow-wire.md   # F3, F6
```

F1, F2 and F7 were read from the live board and the #2717 and #2742 bodies on 2026-11-29.
