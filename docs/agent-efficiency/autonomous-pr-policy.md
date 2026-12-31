---
title: Autonomous PR Policy
owner: Documentation Team
audience: both
status: active
last_updated: 2026-11-29
tags: [agent-efficiency, policy]
---
# Autonomous PR policy (canonical)

Single source of truth for `/babysit`, `/babysit-plus`, and `/execute-plan`. Skills and commands **link here**; they do not restate full policy in different wording.

Whether an agent may merge is defined in [`AGENTS.md`](../../AGENTS.md) §Autonomy and merging; the babysit workflows below assume that gate is satisfied when the skill is active.

| Topic | Canonical location |
|-------|-------------------|
| Pre-PR self-review, review bots, Cursor model policy | [pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md) |
| One-outcome PRs + snag ladder | [atomic-pr-policy.md](./atomic-pr-policy.md) |
| Plan snapshot schema | [execute-plan-schema.md](./execute-plan-schema.md) |
| Phase exit profiles | [phase-exit-checklists.md](./phase-exit-checklists.md) |
| GitHub labels | [github-labels.md](./github-labels.md) |
| Lightweight PR loop | `.cursor/skills/babysit/SKILL.md` (cloud handoff: built-in `/autopilot`) |
| Babysit+ skill | `.cursor/skills/babysit-plus/SKILL.md` |
| Babysit-UAT skill | `.cursor/skills/babysit-uat/SKILL.md` |
| Execute-plan skill | `.cursor/skills/execute-plan/SKILL.md` |
| Runtime CLI | [execute-plan-runtime.md](./execute-plan-runtime.md) |

---

## Layering

| Entry | Role |
|-------|------|
| `/babysit` | Lightweight: sync, conflicts, comments, CI, push (skill; optional cloud handoff via `/autopilot`) |
| `/babysit-plus` | Autonomous PR operator: triage, fixes, debt issues, CI budget, **always merge** |
| `/babysit-uat` | Babysit+ through merge, then in-session pre-UAT watch — only on routes in §Driver routing rows 2, 4, 8b and 12 |
| `/execute-plan` (v1 schema-only plans) | Multi-phase orchestrator; babysit+ on phases, babysit-uat on final main merge. **v2:** `tick` and the driver own merge, pre-UAT and promotion; no babysit skill runs on plan PRs. |

Routing for any PR is in §Driver routing below. Other entry points may summarize it but must not contradict it. **Execute-plan v1 (historical):** intermediate phase PRs use **babysit-plus**; final PR to `main` uses **babysit-uat**. v2 uses row 1 only.

### Execute-plan (v2)

While a v2 worker or driver session is active, generic “stop and ask” rules are narrowed for in-scope
snapshot work; halt only on §Escalation or an unclear goal. Evidence goes to the control issue and PR
body, not routine user chat. See [execute-plan-v2.md](./plans/execute-plan-v2.md).

| Generic rule | During active v2 execute-plan |
|--------------|------------------------------|
| "Stop and ask human" (low confidence, minor policy conflict) | Proceed per snapshot; debt issue + continue; halt only on §Escalation or unclear goal |
| Multi-phase integration | Phase PRs target `integration_branch` from the v2 snapshot |
| `/execute-plan` without plan_id | Infer from conversation, branch, control issue, or single `busy` issue — skill §Resolve plan_id |

Skill: `.cursor/skills/execute-plan/SKILL.md` · **Instruction stack:** [execute-plan-instruction-stack.md](./execute-plan-instruction-stack.md)

#### Review threads on plan PRs

`tick` owns the review gate for plan PRs: any unresolved thread returns agent `triage-review` before the
driver arms or performs a merge (state-machine PR-ladder 5), PRs into `main` wait up to 15 min for Copilot
(PR-ladder 9), and the rulesets block merge while a thread is unresolved. The `triage-review` worker applies
§Review triage and §Debt issues to every listed thread, then replies on and resolves each one — an
unresolved thread relaunches the action. Copilot reviews only PRs into `main` (the release PR); phase PRs
into the integration branch carry human threads only.

---

## Babysit skill family

**Review conversations** = GitHub pull request **review threads** (`reviewThreads`). Rulesets on `main` and integration branches block merge while **any** review conversation is unresolved.

The **babysit skill family** is every agent entry that opens, updates, or merges a PR through a babysit workflow. **Procedure** (wait, triage every thread, reply and resolve each one, re-check after every push, `babysit_pr_reviews.js gate` before merge) is defined once in §Automatic reviews — skills link here; they do not duplicate those steps in different wording.

| Member | Resolve-all conversations |
|--------|---------------------------|
| `/babysit` | Yes — merge-ready = `gate` exit `0`; `/autopilot` handoff does not waive reply+resolve when you remain in session |
| `/babysit-plus` | Yes — §7 review gate; exit `2` → triage and resolve |
| `/babysit-uat` | Yes — babysit+ §0–7 on every merge, including remedial PRs |
| `/light-plan` phase and sync PRs | Yes — every one is driven by `/babysit-plus` (§7 `gate` exit `0` before merge); the release PR uses `/babysit-plus` (§Driver routing row 6) |
| Issue-pipeline delivery PR (`Method: PR`, or R1 scope in [issue-pipeline-babysit-gap.md](./plans/issue-pipeline-babysit-gap.md)) | Yes — driver per §Driver routing rows 10–11; delivery run keeps `busy` until the driver's gate passes |
| `/dependabot-batch` | Yes — Phase 3 babysit+ (wait, reply+resolve, `gate`) + Phase 5 `/babysit-uat` |
| `/execute-plan` workers (`triage-review`) | Yes — reply and resolve every listed conversation; `tick` relaunches while any stay unresolved |
| `/execute-plan` driver | Yes — `tick` PR-ladder 5 blocks on `unresolved_threads` (GraphQL; CCR route in Claude Code cloud sessions); ladder 9 waits for Copilot on young PRs to **`main` only**; driver arms auto-merge when the ladder passes (does **not** invoke `babysit_pr_reviews.js`; workers + ruleset enforce resolve-all) |
| `.cursor/rules/pr-hygiene.mdc` | Points agents at §Babysit skill family and §Automatic reviews |
| Claude **steward** skill | Same pointers for Claude-driven PRs |

**Doc drift guard:** `node scripts/check_babysit_skill_family.js` (pre-push and CI governance — see `_reusable-test.yml`).

**Driver.** A driver is the procedure in the linked skill file, plus the scripts that file names, followed by an agent in whatever session runs it. `disable-model-invocation: true` only stops the Skill tool from loading the file; it does not change which procedure counts as the driver. Unattended runs are told to read the skill file and follow it ([issue-pipeline-babysit-gap.md](./plans/issue-pipeline-babysit-gap.md) §1c).

### Driver routing

**Precedence.** The first matching row wins. `/babysit-uat` contains all of `/babysit-plus`; where a row says uat, uat is the driver.

| # | Case | Driver | Ends at |
|---|------|--------|---------|
| 1 | Active execute-plan v2 worker or driver on the PR (plan phase, sync, release or remedial) | `tick` and the driver, or the `triage-review` worker. **No babysit skill.** | Per [execute-plan-v2.md](./plans/execute-plan-v2.md) |
| 2 | Remedial PR from `/e2e-debug`, outside a v2 plan | `/babysit-uat` (mandatory) | Pre-UAT green on the merge SHA |
| 3 | `/dependabot-batch` CI phase | `/babysit-plus` | Squash merge |
| 4 | `/dependabot-batch` landing on `main` | `/babysit-uat` | Pre-UAT green on the merge SHA |
| 5 | `/light-plan` phase or sync PR → integration | `/babysit-plus` (the light merge is the integration mechanic) | Squash merge, or merge commit for the release-conflict sync only |
| 6 | `/light-plan` release PR → `main` | `/babysit-plus` | Squash merge; pre-UAT runs async in Actions |
| 7 | Sprint agent PR → `cursor/sprint-*-integration-*` | `/babysit-plus` | Squash merge into integration |
| 8 | Sprint integration PR → `main`, no flagged shard | `/babysit-plus` | Squash merge; pre-UAT runs async |
| 8b | Sprint integration PR → `main`, touches a shard flagged by `babysit_uat_shard_risk.mjs` | `/babysit-uat` | Pre-UAT green on the merge SHA |
| 9 | Narrow CI-only or docs-only PR to `main`, `## Docs` states pre-UAT `N/A — <reason>` | `/babysit-plus` | Squash merge |
| 10 | Pipeline delivery (`Method: PR`) → integration base | `/babysit-plus` | Squash merge |
| 11 | Pipeline delivery → `main` | `/babysit-plus` | Squash merge; pre-UAT runs async |
| 12 | User invokes `/babysit-uat` on a PR | `/babysit-uat` | Pre-UAT green on the merge SHA |
| 13 | User invokes `/babysit-plus` on a PR | `/babysit-plus` | Squash merge |
| 14 | User invokes `/babysit`, or asks for merge-ready only | `/babysit` | Gate exit `0`, no merge |
| 14b | Snag, micro-PR, or spin-off PR opened during a session that already has a **merge-authorized** driver on another PR (rows 2, 4, 8b, 9, 10–13, or 12 — **not** row 14 alone unless the user separately authorizes merge on the spin-off) | The **opening run** — on the spin-off use `/babysit-plus` when targeting `main` unless the spin-off itself matches row 2, 4, 8b, or 12 | Squash merge (per spin-off base). Parent issue linkage per §Spin-off session scope below |
| 15 | PR of the current authorized task (or a handoff assigns it), no skill named, no earlier row matching | `/babysit-plus` (default for standalone and issue-linked PRs). Use the claim, gate, recheck and SHA-pinned squash of `merge_coordinated` (`scripts/universal_babysit.sh`). Pass `--driver babysit-plus`: the pipeline delivery guard is skipped outside engine-launched runs (GITHUB-ISSUE-WORKFLOW-D-013) | Squash merge pinned to the validated head; WAIT or REMEDIATE on recoverable results; BLOCKED otherwise |
| 15b | Agent PR with no authorization for the change | **None. The user merges** ([`AGENTS.md`](../../AGENTS.md) §Autonomy and merging) | — |
| — | Any base not listed above, for a programme or pipeline PR | `/babysit-plus`; comment the unexpected base on the issue | Squash merge |

`/babysit-uat` is the driver for rows 2, 4, 8b and 12 only. Plan remedials are owned by row 1 (`tick`), not row 2. Row 2 covers standalone `/e2e-debug` remedials. **Row 14b** applies to PRs the opening run created in that session (snags and spin-offs) and wins over row 15. Do not end the run while any such PR is still open without a driver.

**Spin-off session scope.** A snag or micro-PR is not a handoff to row 15. The same session babysits each PR it opened through that PR’s “Ends at” column before the run’s final message. **In-session babysit is primary** — engine fallback still waits `babysitFallbackHours` and only sees linked open PRs ([issue-pipeline-babysit-gap.md](./plans/issue-pipeline-babysit-gap.md) §Spin-off PRs).

**Parent issue linkage.** `handleMergedPr` in `.github/scripts/issue-agent-handlers.js` parses `Refs #n` (and Fixes/Closes/Resolves) on every merged PR — UAT queue enqueue always runs; legacy (non–v2-owned) issues get `busy` cleared, reopen, and In Main tracking. **Do not** put `Refs` on a spin-off that is not part of the parent delivery outcome (exemplar: docs-only snag [#2728](https://github.com/AgathaTrack/AgathaTrack/pull/2728)). When the spin-off **is** delivery work and the parent is **v2-owned**, `Refs #<n>` is appropriate (`listLinkedPrs` and merge handler skip legacy stage/busy). Comment the spin-off PR on the parent issue for humans regardless. **`[DEBT]` issues without a `## Delivery plan` section** are deferred work only: contextual `Refs` must not advance Stage or count as linked delivery PRs (exemplar [#3083](https://github.com/AgathaTrack/AgathaTrack/issues/3083) vs rollout [#3084](https://github.com/AgathaTrack/AgathaTrack/pull/3084)); remediation `node scripts/revert_false_deferred_debt_delivery.js --issue <n>`.

**Execute-plan v1 (historical).** Not in the table above: intermediate phase PRs → `/babysit-plus`; final programme PR to `main` → `/babysit-uat`. Skills mark these "v1 only". v2 supersedes them with row 1.

### Issue-pipeline delivery PRs

Driver per §Driver routing rows 10–11. Plain `/babysit` is not a driver for agent PRs.

**Busy watchdog.** After long silence on a `busy` issue, `scripts/issue_busy_watchdog.js` comments on the issue. It does not merge anything. Non-light-plan issues are told to resume the owning PR with `/babysit-plus`, or to clear `busy` and record the state on the issue if the run is abandoned. Pipeline and programme drivers still follow §Driver routing rows 10–11 when the agent resumes. Light-plan issues point at `continue light-plan`.

## Auto Babysit (GH-04a)

The PR label `auto-babysit+` marks a handoff to the engine. A delivery run applies it to the PR when handing off and records the next step on the issue. The opening run owns same-session `/babysit-plus` through squash merge under the driver routing table, including standalone PRs. The automatic event launcher requires an issue. The idle and review-debt fallback also uses the issue to recover its labeled PRs.

The relay dispatches for a labeled, ready, same-repository PR into `main` when the label is added or the PR opens, reopens, becomes ready, is edited or receives a push. `auto-babysit.yml` launches one `pipeline-claude-run` with `purpose=babysit` when `AUTO_BABYSIT_LIVE=on`, the PR is in R1 scope, it has exactly one `Refs #n`, and no owner holds it (table below). It rechecks the live label and head before dispatch. Removing the label stops new unattended pickup. Ineligible, obsolete and superseded outcomes are logged in Actions. The explicit `diagnostic_dry_run` input still posts the read-only report.

**Rollout.** Before enabling the label filter, create the repository label (`gh label create 'auto-babysit+' --description 'Engine babysit-plus handoff' --color 5319e7`). Backfill ready PRs into `main` with a confirmed engine handoff using `gh pr edit <pr-url> --add-label 'auto-babysit+'`. Check the issue and the current driver before applying the label.

| Existing owner | Outcome | Lifts when |
|----------------|---------|------------|
| Linked issue is `busy` | `active_driver` | the pipeline run ends, or the watchdog clears `busy` |
| Programme PR: execute-plan plan branch, light-plan or sprint integration base, or `execute-plan` label on the issue | `active_driver` | never by babysit: the programme driver owns it (§Driver routing rows 1, 5, 7) |
| Fresh `v2:ship` lease | `ownership_wait` | the lease goes stale (two heartbeats) |
| Active `cursor-agent-run` marker from a trusted author, updated within the last hour | `active_driver` | the run stops being active, or the marker ages out |

Recovery stays open. An expired lease, a stale run marker or a cleared `busy` label lets the next revision launch. A stale `busy` label blocks automatic launch until the watchdog clears it; the engine's `progress.babysit-*` fallback covers labeled open PRs tracked by the issue.

**Sync failures in `universal_babysit.sh`.** `babysit_sync_base.sh` tags each failure with `failure_class=`. `dirty_tree`, `wrong_branch`, `rebase_conflict` and `unexpected` stop the run at once with one PR comment and exit `1`. Only `transient` (fetch or push failed, exit `4`) is retried, twice. A conflicted rebase is left in progress for a person. Nothing is aborted or discarded automatically. While another PR holds `merge-lease`, the sync waits (`merge_lease_wait`, exit `0`) and does not rebase. The read-only merge preflight gates the sync fail-closed: exit `0` or `1` allows it, exit `2` waits, and any other result (`3` halt or evaluation error, `4` integration conflict) stops with `merge_preflight_stop` and does not sync. A missing remote head or base branch is `wrong_branch` (permanent), not `transient`.

---

## Proactive base sync

Detect when `main` (or the PR base branch) has moved; do **not** rebase the whole fleet on every poll.

| When | Command |
|------|---------|
| Start of babysit / babysit-plus | `./scripts/babysit_sync_base.sh --pr <url> --check` |
| Before every push, CI wait, long review poll (§0–§5) | `--check` only — see **§0–§5 `--push` exceptions** below |
| Immediately before merge (§7) | After `--claim`: one authoritative `./scripts/babysit_sync_base.sh --pr <url> --push` when action `rebase` (§Merge coordination) |

Script: `scripts/babysit_sync_base.sh` — fetches `origin/<base>`, rebases when behind, optional `--push` with `--force-with-lease`. Use `--pr <url>` so the rebase uses the PR's base, not always `main`. A head ref matching `cursor/*-integration-*` is not rebased and is not caught up to `main` because it is behind ([merge-policy](../../.cursor/rules/merge-policy.mdc)).

**Rebase-once-at-merge (babysit+):** During triage and CI fix loops (§0–§5), run `--check` only when the base moved — exit `1` (behind) alone is **not** a `--push` trigger. Defer the **authoritative** catch-up rebase to §7 (§Merge coordination, under `merge-lease`).

**§0–§5 `--push` exceptions** (still never on `cursor/*-integration-*` heads):

1. Sync cannot proceed without rebasing (rebase/merge conflict while resolving the PR branch onto the base).
2. Required CI is red and the failure is **attributable to being behind** the base — not an unrelated failure under §CI retry budget.

When another PR holds `merge-lease`, do **not** `--push` in §0–§5; wait (preflight exit `2`).

---

## Merge coordination

Serialize merge attempts when several PRs reach the merge step together. This reduces rebase and CI churn. It is a cooperative lock built on the `merge-lease` label, not an atomic one; §Residual limits lists what it does not prevent. There is no merge queue and no other locking service.

**Remote before local (GH-04b).** `babysit_merge_preflight` decides in this order and never touches the working tree: do-not-merge → integration conflict → `merge-lease` held → FIFO yield → behind base. Behind base comes from the REST compare endpoint (`behind_by`). The preflight never fetches, checks out, rebases or reads the worktree, so a PR that must wait cannot hit a local sync failure. Exit `2` is an expected wait, not a sync failure. Evaluation order is unchanged: lease and FIFO are decided before `behind_base`.

**Claim and confirmation.** `--claim` adds `merge-lease` through the REST issue-labels API, then reads this PR's labels directly and re-lists open PRs on the base (up to 100). A successful POST is not ownership. The claim is confirmed only when this PR carries the label, appears in the holder list, and is the lowest-numbered holder. Confirmation re-reads a bounded number of times (`MERGE_PREFLIGHT_CONFIRM_ATTEMPTS`, default 3).

| Claim exit | Meaning | Lease |
|------------|---------|-------|
| `0` | Clear, confirmed (a label already on this PR is confirmed, not claimed) | Held; this run releases it only if it added the label |
| `1` | Behind base, confirmed. Hold through the one rebase. | Held; same ownership rule as `0` |
| `2` | Another PR holds the lease, FIFO yield, or this claim lost the tie-break (`concurrent_claim_lost`) | This run's label removed |
| `3` | `claim_unconfirmed` after bounded attempts, `holder_list_truncated` (the open-PR holder list reached its 100-PR limit, so the holder set is incomplete), or a GitHub or authentication failure during the claim | This run's label removed; never merge |
| `4` | Integration head conflicts with its base | Not claimed |

Ownership: a run removes only a label it added itself. A label already on the PR before the claim is confirmed but not owned (`owned: false`), so the claiming run never removes it. Explicit `--release` on a PR remains unconditional, as before. Release is idempotent, and a label already absent is success.

**Stale holders (policy unchanged).** A holder whose PR `updatedAt` is at least `MERGE_PREFLIGHT_LEASE_STALE_MINUTES` old (default 45) is reported as a diagnostic: `lease_stale` on the wait, and `stale_holder` when a forced claim loses to it. Takeover still needs an explicit `--claim --force`. A stale holder with a lower number still wins the tie-break, so an operator releases it deliberately. No heartbeat and no automatic stealing.

**Universal Babysit `--merge` (GH-04b).** Ordinary remediation (sync, triage, fixes, pre-push, push, CI wait) never claims the lease, and a merge run never rebases during remediation. Final merge preparation starts only once the PR is otherwise eligible (review threads resolved and the gate passed):

1. **Claim** (above). Exit `2` ends the run with `merge_lease_wait`, exit `0`, and nothing else done. Exits `3` and `4` stop the run.
2. **One final sync under the lease** when behind: `babysit_sync_base.sh --pr --push`. Integration heads are not rebased. A mergeable integration release merges while behind.
3. **Required CI on the revision being merged.** Every check must pass. Pending waits up to `MERGE_CI_TIMEOUT_MIN` (default 30). Red releases the lease and stops the run (`required_ci_failed`); remediation belongs to the operator or `/babysit-plus`.
4. **Review gate** (`babysit_pr_reviews.js gate`). Exit `2` releases the lease and returns to triage in the loop (`review_gate_failed`).
5. **Recheck** (`babysit_merge_preflight --recheck --expect-sha <validated head>`). The PR must be open and not a draft, carry no `do-not-merge`, have its head equal to the validated SHA (`superseded_revision` otherwise), hold its own label as the lowest holder (`merge_lease_held` otherwise), and be `MERGEABLE`.
6. **Synchronous squash merge pinned to the validated SHA**: `PUT /pulls/{n}/merge` with `sha`. A `409` means the head moved (`superseded_revision`, back to triage).
7. **Observe `merged == true`** before reporting success. A lost response still counts if GitHub recorded the merge. Only then release the lease (`merge_completed`).

Every stop releases a lease this run confirmed. An EXIT, INT or TERM trap does this, so an interrupted run does not hold the lease. A SIGKILL cannot run the trap; the lease then ages into the stale-holder case above. Universal Babysit no longer uses `gh pr merge --auto`, which completes asynchronously and cannot hold the lease through completion.

**Driver contract.** `/babysit-plus` §7 follows the same contract: `--claim`, one sync when `1`, required CI, review gate, merge pinned to the validated head with `gh pr merge --match-head-commit`, observe `MERGED`, then `--release`. The Execute-plan v2 merge engine does not use this lease (architectural input to #2919).

**Outcomes.** `BABYSIT_OUTCOME` lines from `universal_babysit.sh` and the `outcome`/`reason` fields of preflight JSON use these names: `merge_lease_wait` (`merge_lease_held`, with `holder`), `claim_unconfirmed`, `concurrent_claim_lost`, `fifo_yield`, `integration_conflict`, `obsolete_pr`, `superseded_revision`, `required_ci_failed`, `ci_timeout`, `review_gate_failed`, `merge_api_failed`, `merge_unobserved`, `merge_completed`, `lease_released`, `holder_list_truncated` and `lease_release_failed` (the PR merged but the `merge-lease` label could not be removed; exit `1`, `merged: true`, remove the label manually).

**Residual limits (cooperative lock).**
- Labels are not an atomic lock. Two claimants can each see only themselves in the window between a POST and the re-list. The lowest-number rule decides the next evaluation, and the recheck before merge re-evaluates ownership. This narrows the race and does not remove it.
- Holder lists are read as the 100 most recent open PRs per base. A PR outside that window is `claim_unconfirmed`, which fails closed.
- Staleness depends on the holder PR's `updatedAt`. CI that runs without PR activity can look stale. The result is diagnostic only.
- The merge-time CI check requires every check on the PR to pass, which is stricter than required checks alone.
- A SIGKILL during the lease leaves the label until the stale-holder decision.

## CI cost (Actions minutes)

Linux runner usage scales with **open PR count**, **pushes per PR**, and **jobs per `ci.yml` run**. Copilot review is a separate meter — see [pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md).

| Practice | Why |
|----------|-----|
| **≤4 open `cursor/**` PRs** with full CI at once | Limits parallel matrix fan-out across branches |
| **Programme integration branch** (`cursor/*-integration-*`) | One CI-heavy line; single release PR to `main` |
| **Merge-lease (§Merge coordination)** | Reduces thundering-herd rebase + duplicate CI on the same base |
| **Babysit+ push batching** | `.cursor/skills/babysit-plus/SKILL.md` §5 — one push per logical fix batch |
| **§Driver routing** | One table for which skill owns each PR — most `main` landings use plus; pre-UAT async unless rows 2, 4, 8b or 12 |

See [pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md) § GitHub Actions minutes.

**§0–§5 sync:** `--check` at preflight and before push; `--push` only per §Proactive base sync exceptions (not on `cursor/*-integration-*`). **§7:** `--claim` → one `--push` rebase if needed (skip on an integration head) → required CI green (release lease if red) → review `gate` → `--recheck --expect-sha` → `gh pr merge --match-head-commit` → observe `MERGED` → `--release`. A `MERGEABLE` integration release squash-merges while `BEHIND`.

---

## Pre-PR critical self-review (mandatory — all PR work)

Applies to **every** agent session and human-driven agent use **before** the first push that opens a PR and before any behavior-changing PR update. Not limited to `/babysit-plus`.

Checklist: [pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md) §Pre-PR critical self-review. Always-on rule: `.cursor/rules/pr-hygiene.mdc`.

Only after self-review passes: commit, push, create/update PR. Then continue with babysit workflow below.

---

## Automatic reviews (mandatory wait, triage and gate)

Applies to `/babysit`, `/babysit-plus` and `/babysit-uat`. Execute-plan v2 plan PRs: §Execute-plan (v2) review threads.

**Only Copilot and Codex are needed on any PR.** No PR waits for a human, code-owner, Cursor or Claude review, sensitive paths included (AEC-D-018). Agents never request other reviewers; remove such a request if a tool adds one (on agent PRs to `main` the review runner withdraws it, AEC-D-020). A review someone else posts anyway is triaged like any other thread.

**Primary reviewer:** GitHub **Copilot** PR review (`copilot-pull-request-reviewer`) when enabled — **must be triaged when it posts review threads**. The `main` ruleset requests Copilot once when the PR opens (drafts included, not on later pushes); it posts 2–7 minutes later. Both the `main` and integration rulesets require every review thread to be **resolved** before merge.

**Agent-authored PRs to `main`:** the ruleset requests Copilot as the bot author, which has no licence, so
`pr-review-request.yml` requests Copilot with the owner's token. When Copilot does not start it is recorded as
unavailable; no other reviewer runs (`reviewers.cursor` only reports that request and old Cursor reviews) —
[pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md) §Agent-authored PRs.

**Model (Cursor):** [pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md) §Cloud Agent model policy.

`scripts/babysit_pr_reviews.js` (REST + review-thread GraphQL; works with the `repo`-scoped bot token). The babysit scripts read PRs, check runs and statuses through REST only (`scripts/lib/babysit_rest_snapshot_lib.js`), so they need no `scripts/ccr-bin/gh` wrapper. Review threads try GraphQL first. Only the Claude Code refusal of GraphQL switches to the CCR review-thread route joined to REST comments. Any other failure, and any unaccounted comment, exits `1`. Same exit codes, same gate. Mechanics are in the Claude `babysit` wrapper (`.claude/skills/babysit/SKILL.md` §Babysit scripts).

| Command | Use | Exit |
|---------|-----|------|
| `wait --pr <url>` | Before triage — polls until no Copilot review or request is in progress (a PR younger than 3 min counts as awaiting the Copilot request) | `0` ready · `3` a review still pending at the timeout (default 15 min; 25 min while the owner's Copilot request is open) — threads listed are triageable · `7` primary review lifecycle missing or configuration-blocked on an eligible agent PR to `main` · `1` error |
| `gate --pr <url>` | Merge gate — `wait`, then require no unresolved threads and secondary review (`secondary` in JSON; committed `mode: main-only`, SECONDARY-CODE-REVIEW-R-001). Once the primary review is ready, `gate` also waits while the secondary (Codex) review is in progress: up to `reviewTimeoutMin` (15 min), and a request this run dispatched must start within `startTimeoutMin` (3 min). It stops at once on unresolved threads, a blocked phase, a moved head or a read error, and takes one settle poll after completion (SECONDARY-CODE-REVIEW-R-011). `wait` and `collect` do not wait for it. Precedence: `2` → `7` → `5` → `4` → `6` → `0` → `3` (`resolveBabysitGateExit`). **Continuations** (ordinary `collect_and_triage` vs merge path in `universal_babysit.sh`): `4` / `7` → request or recover, wait, continue (not a hard stop where a continuation exists); `6` → wait for quiescence; `5` → block for owner (ordinary and merge return `1` after lease release on merge). See §Gate exit continuations. | `0` merge-ready · `2` unresolved threads → triage · `3` primary review unavailable at timeout and **all other applicable** requirements satisfied (including secondary when required) · `4` secondary does not cover head · `5` secondary blocked · `6` Copilot quiescence (merge blocked; not exit `3`) · `7` primary review lifecycle missing or configuration-blocked on an eligible agent PR to `main` (reactive `pr-review-request.yml` dispatch once when detectable) · `1` error |
| `collect --pr <url>` | One snapshot (no waiting) | `0` · `1` error |

### Gate exit continuations (babysit drivers)

`scripts/universal_babysit.sh` applies the same `gate` exits in **ordinary remediation** (`collect_and_triage` during the fix loop) and on the **merge path** (after CI green, before squash). None of these end the run as a hard failure where a defined continuation exists, except exit `5` (confirmed secondary block) and script errors (`1`).

| Exit | Meaning | Ordinary remediation | Merge path |
|------|---------|----------------------|------------|
| `4` | Secondary pending or stale for head | Reactive secondary request/recovery; `MERGE_RETURN_REMEDIATE` — sleep and continue the loop | Release `merge-lease`; `MERGE_RETURN_REMEDIATE` — re-request or wait, then resume fixing |
| `5` | Secondary blocked (budget, providers, configuration) | Return `1` into triage/fix; owner escalation when unrecoverable | Release lease; return `1` — halt for owner (no bypass) |
| `6` | Copilot quiescence | When zero unresolved threads, poll the publication window then re-`gate`; exits `0`/`3` continue, exit `2` triages, exit `6` retries; re-`gate` exits `4`/`7` return `MERGE_RETURN_REMEDIATE` (continuation, same as direct `4`/`7`); re-`gate` exit `5` returns `1` (block for owner) | Poll quiescence; on budget exhaust release lease and `MERGE_RETURN_REMEDIATE` |
| `7` | Primary lifecycle missing or configuration-blocked | Reactive `pr-review-request.yml` once when detectable; `MERGE_RETURN_REMEDIATE` — wait/recover | Release lease; `MERGE_RETURN_REMEDIATE` — recover primary lifecycle, resume |

Every review-thread page is read. A fetch or GraphQL error exits `1` and is never “no threads”: fix the error (identity, network) before continuing.

1. Mark PR **ready for review** before merge gates (`gh pr ready <url>` when draft).
2. **Wait, then triage** — `wait --pr <url>`; triage **every** unresolved thread in the JSON `threads` array (any author) per §Review triage. Never declare “no automated review” while Copilot is pending (`reviewers.copilot.state` / `reviewers.cursor.state == "pending"`) or threads exist.
3. **Close every thread** — reply on the thread (fixed in `<sha>` / false positive because … / deferred to #issue) and resolve it. Unresolved threads block merge (ruleset) and the merge gate.
4. **After every push** — run `wait` again and triage any new threads before entering or continuing the CI wait loop (human or re-requested Copilot reviews arrive at any time).
5. **Before merge** — `gate --pr <url>` must exit `0` as the last step before `gh pr merge`, after any sync push (§Merge gates → Execution). Exit `2` → back to triage.
6. **Copilot unavailable** — `wait` / `gate` exit `3`: comment `Copilot review did not finish within 15 min; proceeding on triage + CI + pre-push.` once; triage the listed threads; `gate` exit `3` (nothing unresolved, secondary satisfied when required) then counts as passing. Exit `3` never waives mandatory secondary review, **Copilot quiescence** (exit `6`), or the **primary review lifecycle** on eligible agent PRs to `main`. Exit `3` applies only after the trusted `<!-- pr-review-request: … -->` marker shows a completed dispatch lifecycle (Copilot engaged, or recorded as not started: `primary_providers_unavailable`). **Never dispatched** and **configuration failure** (missing `OWNER_COPILOT_REQUEST_TOKEN`, refused Copilot request) block with exit `7` — distinct from Copilot REST `absent` after the grace window. `gate` / `wait` dispatch `pr-review-request.yml` once per run when recovery is indicated. See [pr-review-cost-efficiency.md](./pr-review-cost-efficiency.md) §Copilot unavailable.
7. **Copilot quiescence** — For three minutes after the latest submitted Copilot review (REST `submitted_at` only — not suppressed by a stale re-request), `gate` exit `6` blocks merge while inline threads may still publish; triage during the window is allowed when threads exist. Exit `6` is distinct from exit `3` and is not bypassed when the wait times out. `universal_babysit.sh` polls through quiescence at merge time and, during ordinary remediation, treats exit `6` with zero unresolved threads as a wait (no triage comment or fix loop).
8. **Secondary review last** — finish docs, fixes and any needed base sync, and resolve every thread, before the first `gate` run or the `secondary-review-requested` label. Codex covers one exact head and has three automated rounds per PR, so each later commit spends one ([secondary-code-review.md](./features/secondary-code-review.md) R-007, R-008).
9. **Cursor Bugbot:** Retired — the script ignores it; never wait on it.
10. **Autofix:** Off by policy — babysit+ owns fixes (no duplicate Cloud Agent spend).

---

## Review triage

Run `node scripts/babysit_pr_reviews.js wait --pr <url>` and triage **every** unresolved thread in the output before applying fixes.

Post a **triage comment** on the PR before applying fixes. After acting on each thread, reply with the outcome and resolve it (§Automatic reviews step 3).

| Bucket | Signals | Action |
|--------|---------|--------|
| **Must-fix** | `request changes`, failing tests, bugs, security, migration risk, `blocker` / `critical` / `high` / `must` | Fix in this PR |
| **Nits** | `nit`, `minor`, `optional`, style-only in touched files | Fix if local + low-risk |
| **Ignore** | scope creep, future ideas, wrong reviewer read | Do not code; track in issue |

**Never ignore** blocker / critical / high / must signals.

**During active execute-plan** (`gate` exit `0`): prefer **debt issue + continue** unless must-fix vs merge-safety is genuinely ambiguous; halt with `**Needs you:**` on the **control issue** + short chat alert — not permission-seeking chat. **Otherwise:** low confidence → decide and record (PR comment or debt issue); ask only per `AGENTS.md` §When to ask.

**In-scope valid feedback stays in the PR.** Out-of-scope deferrals become issues (see §Debt issues). Aligns with `testing.mdc`.

### Nit heuristics

Apply when all true: same files as PR diff (or allowed exception), no API/behavior change, reviewer not wrong, matches repo rules.

Skip nit → debt issue when: auth/security paths, conflicts with conventions, needs product/architecture decision.

---

## Debt issues

Every **ignore** and every **skipped nit** must be tracked via **create or update** (never silent deferral).

### Dedupe key

```
sha256(plan_id + pr_number + file_path + normalized_concern)
```

`normalized_concern` = lowercase, collapsed whitespace, first 120 chars of reviewer text.

### Algorithm

1. Search: `label:review-follow-up label:tech-debt "<plan_id>"` + file path in body
2. Match on dedupe key → comment on existing issue
3. No match → `gh issue create` with labels `tech-debt`, `review-follow-up`, `plan:<id>`
4. Record issue # in `phase.debt_issue_refs`

### Batching

≥ **3** trivial nits, same reviewer, same PR, same file → **one** batched issue: `[tech-debt] Nits in <file> (PR #N)`.

**Never batch** blocker / critical / high / must items.

### Failure

If create and update both fail → `status: blocked`, `status_reason: issue_create_failed`.

---

## CI retry budget

Canonical rules for **red pushes on the PR head branch** before merge. Skills link here — do not restate numeric budgets elsewhere.

### Definitions

| Term | Meaning |
|------|---------|
| **Red push** | A push whose `CI` workflow run for the PR concludes **failure** (`cancelled` does not count). |
| **Streak** | Consecutive red pushes on one PR head branch; resets on the first green `CI` run. |
| **Same signature** | The same failing required **job name**, or for Playwright the same test id (`file:line › title`). |

### Limits

| Condition | Action |
|-----------|--------|
| Streak **2** with a Playwright failure | Before the next push, reproduce locally on `localhost:3000` (`./scripts/pre-push-changed.sh --e2e-specs …`, `--project=full` as CI). Record classification per `.cursor/agent-kernel/protocols/e2e.md` §1 in the PR. |
| Streak **3** on the **same signature**, or streak **5** on **any** signature | **Halt** pushing. One summary comment (failing tests, classification, hypotheses tried). Hand off: `/e2e-debug` for E2E; otherwise `**Needs you:**`. |
| `ci-loop` label on the PR (when `ci-loop-detector` is deployed) | `./scripts/pre-push-changed.sh` exits **4** unless `--ci-loop-override "<reason>"` (distinct from exit `3` on `babysit_pr_reviews.js`). |

Mechanical labelling (non-blocking workflow) is specified in `docs/agent-efficiency/plans/ci-pass-rate-improvement.md` §S2.

### Pre-UAT remedial (separate counter)

After merge to `main`, **pre-UAT remedial rounds** are capped by `/babysit-uat` (max **3** full `babysit-uat` loops per original feature PR). That budget does not share the PR-head red-push streak counter above.

**One remedial PR per failure wave.** A remedial PR is opened only through `node scripts/e2e_debug_status.mjs --create-pr`, which re-checks for an open remedial PR immediately before it opens one. While a remedial PR is open, further fixes join it (`--join`). A merged or closed remedial PR does not block a new wave. `--force` needs `--reason` and is recorded on the control issue and in the PR body. Each `/e2e-debug` session handles one wave, and the session ends after the `/babysit-uat` handoff.

Then halt. Never weaken CI gates to pass.

---

## Merge (always auto)

Babysit+ and execute-plan **always squash-merge** when merge gates pass. There is no `manual` or `labeled` mode.

### Halting before merge

Do **not** merge when: `do-not-merge` label, control issue `autonomous-revoked`, or PR is `draft` (when merge intended).

### Merge gates (before agent merge)

- **CI green on the PR head SHA** (`pr.headRefOid`, not a synthetic merge commit): `babysit_merge_preflight.sh --ci-state` / `summarizeCiRollup` must be `green`, which **positively requires** a successful `ci-gate / CI passed` (or `CI passed`) check on that SHA. A subset of green checks without the umbrella gate is **pending**, not merge-ready.
- No approval is required (§Automatic reviews: only Copilot and Codex are needed)
- Review gate: `node scripts/babysit_pr_reviews.js gate --pr <url>` exits `0` (no Copilot review in progress, every thread triaged and resolved; `3` after the Copilot-unavailable comment) — the last check before `gh pr merge`
- Not draft; no `do-not-merge`
- **Verification on the final validated head SHA** (the SHA passed as `--expect-sha` to the merge preflight; any push invalidates it):
  - **Applicable CI green** on that SHA (see above). Path-scoped CI may skip Flutter, E2E and coverage jobs (`docs/pipelines/ci-cd-gates.md`, CI scope); the umbrella gate must still be present and green.
  - **Full-suite evidence** — required for an integration or release PR into `main`, and for any PR that changes merge-gate or verification tooling (`scripts/pre-push*.sh`, `scripts/lib/prepush-*`, `scripts/ci/**`, `.github/workflows/**`). Such a PR carries `ci-full` (label or `[ci-full]` commit token), and CI runs the full suite green on the head SHA.
  - **Local pre-push (advisory):** `./scripts/pre-push-changed.sh` / `./scripts/pre-push.sh` remain the default before push and catch cheap failures early. They are **not** blocking for merge when CI is green on the head (`universal_babysit.sh` treats a local failure as advisory unless `PREPUSH_MERGE_REQUIRED=1`). A pass may still be recorded in `scripts/lib/prepush-pass-stamp.sh` to skip duplicate runs during remediation; it does not substitute for CI.
- **CI unavailable** (required checks not reported on the head SHA, `ci-full` cannot be applied, or a run errors or stays stuck): do not merge autonomously. Record it on the PR and halt for the owner.
- BDD gate unchanged or intentionally updated
- File size gate respected
- Dual-backend parity when routes touched
- `approved_until` not past; not revoked
- **Documentation:** behaviour-changing PRs pass the docs gate (`## Docs`, canonical doc sync or `N/A — reason`) per `.cursor/skills/canonical-docs/SKILL.md` and babysit+ §Exit checklist

### Execution

Run merge coordination first (§Merge coordination):

```bash
./scripts/babysit_merge_preflight.sh --pr <url> --claim
# Exit 2 → wait (do not rebase; no lease held). Exit 3 → claim_unconfirmed or error: halt, re-run --claim once, never merge unconfirmed. Exit 1 after --claim → lease held; rebase once below.
# Integration head (`cursor/*-integration-*`): do not --push; MERGEABLE while BEHIND is OK. Exit 4 → merge base into release.
./scripts/babysit_sync_base.sh --pr <url> --push    # when action rebase and head is not an integration release; skip if up to date
# Required CI red while holding merge-lease → --release, §5 fixes, --claim when green (§Merge coordination)
node scripts/babysit_pr_reviews.js gate --pr <url>  # must exit 0 — after the last push; 2 → release the lease, back to triage
./scripts/babysit_merge_preflight.sh --pr <url> --recheck --expect-sha <validated head>   # exit 0 → merge; 2 → lease not ours; 1 → superseded or not mergeable
gh pr merge <url> --squash --match-head-commit <validated head>   # synchronous; the head sha comes from gh pr view <url> --json headRefOid after the gate
gh pr view <url> --json state,mergedAt,mergeCommit               # must show MERGED before the lease is released
./scripts/babysit_merge_preflight.sh --pr <url> --release        # after MERGED, or on any stop that holds the lease
```

Verify merge commit is ancestor of `origin/<base_branch>` before next phase.

---

## Post-merge pre-UAT

**CI always runs** `pre-uat-e2e.yml` on every merge to `main`. Most programme and pipeline PRs use `/babysit-plus` only (§Driver routing rows 6, 8, 11): the agent session ends at squash merge; pre-UAT is asynchronous.

**In-session pre-UAT watch** (`/babysit-uat`) applies only on §Driver routing rows 2, 4, 8b and 12. See `.cursor/skills/babysit-uat/SKILL.md`.

**CI owns promotion** after pre-UAT green: `pre-uat-e2e.yml` → `promote-uat.yml` →
`deploy-uat.yml` → `prod-ready`. Neither babysit+ nor babysit-uat polls deploy.

After merge to `main` when `/babysit-uat` is the driver:

1. Record merge SHA.
2. Watch `pre-uat-e2e.yml` for **that merge SHA**; remedial loop per `.cursor/skills/babysit-uat/SKILL.md`.
3. **Do not poll** `deploy-uat.yml` or prod-ready from the main session.

A red pre-UAT on an async path is handled outside the delivery session (for example a standalone `/e2e-debug` run). See [babysit-routing-reconciliation.md](./changes/babysit-routing-reconciliation.md) §8 C1.

See `docs/e2e/uat-deploy-tiers.md` · `docs/pipelines/ci-cd-gates.md` §3 · `docs/e2e/uat-promote-manual.md`.

**Infra-only blockers** (e.g. `UAT_AUTO_MIGRATE` unset with pending live migrations) → comment on PR/control issue and escalate; do not weaken gates.

---

## Issue hygiene (autonomous runs)

| When | Control issue | User chat (execute-plan) |
|------|---------------|--------------------------|
| Create issue and **start work immediately** | `node scripts/github_issue_workflow.js start-work --issue <n> --body "…"` (comment + `busy`) | — |
| Create debt issue for **later** | Comment on PR with issue # only | — |
| Progress / milestone | Comment on the issue | None — control issue only (gate `0`) |
| Pause or question for human | `**Needs you:**`; halt/pause when blocked on human | Short alert: issue link + unblock action (halt-class only) |
| Plan or task complete | Close with summary (`complete-plan --write` for control issues) | Brief completion note **only after** `complete-plan` |

**Project board status** (the Project `Status` field) is **not** updated by Cloud Agents — GitHub does not grant Projects write on agent tokens. Use comments + `busy`. The org field `Stage` is governed by the who-writes-what table in [github-issue-workflow-behaviour.md §Who writes what](./github-issue-workflow-behaviour.md#who-writes-what), the `/analyse-issue` intake is an engine row (**PIPE-V2-D-ANALYSE-003**, revised 2026-11-26), so agents write no `Stage`.

---

## Halt and resume

### Revoke = halt only

Does **not** close PRs, delete branches, or revert merged commits.

Does stop new commits, merge attempts, and new phases.

**Revoke:** add `autonomous-revoked` on control issue; optional `do-not-merge` on open PRs.

**Expiry:** past `approved_until` (default 48h from approval) → treat as `halted` / `revoked`. Re-approve after reviewing plan size and blockers.

### Graceful shutdown

1. Finish safe atomic step only
2. Do not merge if revoke detected pre-merge
3. Update live plan: `autonomy: halted`, `next_action`, `artifact_ref`, `pr_head_sha`
4. Comment on control issue + open PRs
5. Push plan artifact to phase branch
6. Stop agent

### Resume

1. Remove `autonomous-revoked`; comment `resume-plan <plan_id>`
2. `/execute-plan <plan_id> resume`
3. Revalidate: snapshot hash, not expired, not revoked
4. `gh pr view` → `headRefOid` == `phase.pr_head_sha` else `resume_mismatch` (human `accept-head` to override)
5. Continue from `next_action`; do not redo `merged` phases

Plan changes after approval → new snapshot + `approve-autonomous` again. For schema v1 plans, the destination-only exception in [execute-plan-schema.md](execute-plan-schema.md#legacy-schema-v1-destination-only-exception) applies. v2: plans are immutable after approval; changing the plan's goal means a new plan. A fix outside the approved scope that the plan needs in order to land is not a scope change: land it as a plan-linked side PR (runbooks §7.5); time and budgets are renewed with `resume-autonomous`.

---

## Escalation (always stop)

- Security / crypto
- Breaking API without version bump
- Production data migrations
- CI workflow gate changes
- Product / legal decisions
- Drift (`status_reason: drift`)
- CI budget exhausted
- Issue tracking failed

(UAT prod-ready failure uses **pause** + sub-agent remedial + **auto-resume** — not escalation. True halt only for infra blockers per babysit-plus §9.)

---

## Approval

| Keyword | Action |
|---------|--------|
| `approve-autonomous <plan_id>` | Grant upfront autonomy; freeze snapshot; start phase 1 |
| `resume-plan <plan_id>` | Continue after halt |
| `accept-head` | On control issue — acknowledge PR force-push; update `pr_head_sha` |

`approved_until` = `approved_at + 48 hours` (mandatory).
