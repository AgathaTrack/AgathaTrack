---
title: Issue pipeline delivery PRs — babysit gap and proposed fix
owner: Documentation Team
audience: both
status: in-delivery
status_note: Gap Phase 1b in-session handoff shipped #2690. Phase 1a/1c/1e shipped 2026-11-26 (#2664/#2670). Phase 3b review-debt (#2672). Spin-off row 14b (#2734). Phase 2 live auto-babysit + dry-run visibility (#2671) and engine `progress.babysit-unlinked` shipped 2026-11-29 (repo var `AUTO_BABYSIT_LIVE=on` to enable live dispatch).
last_updated: 2026-11-29
tags: [agent-efficiency, github-issues, babysit, pipeline]
---

# Issue pipeline delivery PRs — babysit gap and proposed fix

> **Proposal (2026-11-26), draft for review.** §Proposed changes below are text for review and land in their own PRs unless marked **Delivered** in a section. **Normative spin-off babysit** (row 14b) is in [autonomous-pr-policy.md](../autonomous-pr-policy.md), not in §Proposed changes.

## Problem

PR [#2651](https://github.com/AgathaTrack/AgathaTrack/pull/2651) (`feat(pet-care): offer sibling pets on carer app invite (AP-18)`) was opened at 11:12 UTC on 2026-11-26 by the pipeline agent `pawpet-claude`. The PR delivers issue [#2103](https://github.com/AgathaTrack/AgathaTrack/issues/2103) with `Refs #2103`.

Nothing drove the PR after it opened:

- Copilot review was requested at 11:13. No agent replied to threads, pushed a fix, or watched CI.
- Issue #2103 stayed `busy` with `Stage = In progress`.
- The PR stayed `blocked`.

Another agent picked up #2651 by hand and it merged to `main` as `a838ef5`. That fixes one PR and not the cause. Every agent-opened PR without another driver has the same problem.

> **Revision 2 (2026-11-26).** Applied review comments on PR #2658: decision-rule table moved into the policy (R4); R1 scope aligned to `prAuthors`; R7 added (light-plan end state for `Method: PR`); the claude-prepare line dropped (1d); the guard checks structured markers (1e); the Phase 2 design note made a prerequisite; open questions 2–4 tightened.

## Reproducible failure mode (R3, 2026-11-27)

Exemplar pipeline deliveries [#2678](https://github.com/AgathaTrack/AgathaTrack/pull/2678) (issue #1541) and
[#2680](https://github.com/AgathaTrack/AgathaTrack/pull/2680) (issue #2418): the sanitized implementation prompt
included Phase 1c babysit text, but the run ended right after `create_pr`. Issues stayed `busy`; Copilot threads and CI
were unwatched until the owner babysat manually or idle reached `babysitFallbackHours` (~4 h).

| Dominant cause | Evidence |
|----------------|----------|
| Agents treat implementation-only success as session end at PR open | Exemplar runs; base prompt lacks “implementation task complete” guard |
| `babysit-plus` / `delivery-issue` not loaded via Skill tool | `disable-model-invocation: true` on both skills |
| `delivery-issue` Babysit section pointed at policy only | No mandatory subscriptions, `wait`, or “do not end at PR open” before #2690 |
| Fast engine relaunch | Only `progress.babysit-fallback` after 4 h idle; no PR-open trigger (#2671 optional) |

Regression: `issue_pipeline_v2_launch.test.js` (METHOD_PROMPTS.PR) and `check_delivery_issue_skill.js` (delivery skill markers).

## Spin-off PRs (non-delivery)

Exemplar [#2728](https://github.com/AgathaTrack/AgathaTrack/pull/2728): opened during `/babysit-plus` on [#2726](https://github.com/AgathaTrack/AgathaTrack/pull/2726) as a docs inventory snag, with no `Refs #…`, then the session ended. Row 15 applied; engine `progress.babysit-*` never saw the PR because it was not linked to busy [#2717](https://github.com/AgathaTrack/AgathaTrack/issues/2717). **Policy fix (2026-11-29):** row **14b** and babysit spin-off sections. **Engine (2026-11-29):** `progress.babysit-unlinked` when a pipeline PR is mentioned on the issue without `Refs` on the PR; in-session babysit (14b) remains primary.

## Root causes

Each row cites the file that causes the gap. All seven were read on `main` at the time of writing.

| # | Where | What it does today |
|---|---|---|
| RC1 | `scripts/issue_pipeline_v2_launch.js`, `METHOD_PROMPTS` | `PR: ''`. The default delivery method (no `Method:` line means `PR`) adds no instruction beyond the base prompt. |
| RC2 | `scripts/pipeline_claude_prepare.js`, prompt assembly | The Claude run prompt says only "Follow AGENTS.md and CLAUDE.md". |
| RC3 | `docs/agent-efficiency/github-issue-workflow-behaviour.md` §Delivery contract | Four obligations: set `busy`, use `Refs`, tick the delivery DoD, clear `busy` or set `Blocked`. None covers review threads, CI or babysitting. |
| RC4 | `docs/agent-efficiency/autonomous-pr-policy.md` §Babysit skill family | The table lists `/light-plan`, `/execute-plan` and `/dependabot-batch`. It has no row for a pipeline PR. |
| RC5 | `.cursor/skills/babysit*/SKILL.md` and `.claude/skills/babysit*/SKILL.md` | `babysit`, `babysit-plus` and `babysit-uat` all set `disable-model-invocation: true`. A model cannot load them through the Skill tool, so a prompt that names them is not enough. Whether `claude-code-action` honours the flag in unattended runs is not verified. |
| RC6 | `.github/workflows/auto-babysit.yml` | Runs on `pull_request: [opened, synchronize, reopened]`. It calls `universal_babysit.sh --dry-run` with `continue-on-error`, and its permissions are read-only. _(GH-04a: the automatic dry-run and its base sync were removed; it now runs only on an explicit `diagnostic_dry_run` request. See [autonomous-pr-policy.md](../autonomous-pr-policy.md) §Auto Babysit.)_ It cannot push, reply to threads or resolve them. |
| RC7 | `scripts/issue_pipeline_v2*.js`, `scripts/issue_busy_watchdog.js` | The engine waits for the linked PR to merge. The busy watchdog only posts a comment on a `busy` issue after 6 hours of silence. Neither returns an agent to an open PR. |

## Requirements

- **R1.** Every PR a pipeline delivery opens has a babysit driver from the moment it opens until it merges or closes. Scope: any PR whose author is a pipeline login (`pawpet-claude`, `pawpet-bot`), or whose author is in the issue's `prAuthors` set. `prAuthors` is produced in `scripts/issue_pipeline_v2_release.js` (about line 185) from the issue's **merged** linked PRs only, so an open PR by a new author is not covered by this set. `scripts/issue_pipeline_v2_decide.js` only consumes it. Phase 1 covers the pipeline logins and the set as it stands. Widening the set to open PRs would change the engine and is a separate decision.
- **R2.** The driver follows the PR's base branch (decision rule in `autonomous-pr-policy.md`, see Phase 1a).
- **R3.** A delivery run does not end while the PR has an unresolved review thread or a Copilot review in progress. It either finishes the babysit loop or records a handoff with a `Blocked` reason on the issue.
- **R4.** The rule is written once, in `autonomous-pr-policy.md` §Babysit skill family, including the decision-rule table. The prompt and the delivery contract refer to that section and do not restate it. This plan doc keeps the history and is not a dependency of the policy.
- **R5.** `scripts/check_babysit_skill_family.js` fails CI if the policy section or its decision-rule table is removed (Phase 1e).
- **R6.** An open pipeline PR that no run is watching is picked up without a person doing it first (fallback, phase 3 below).
- **R7.** End state for default `Method: PR`: the delivery agent keeps `busy` through squash merge (driver `/babysit-plus` per [autonomous-pr-policy.md](../autonomous-pr-policy.md) §Driver routing row 11), then ticks the delivery DoD and runs `finish-work`. Pre-UAT runs asynchronously in Actions. It does not close the issue and does not write `Stage` while the engine owns it. Supersedes the pre-UAT-green end state from revision 2 ([babysit-routing-reconciliation.md](../changes/babysit-routing-reconciliation.md) §8 C2).

## Decision rule (driver by base)

**Canonical table:** [autonomous-pr-policy.md](../autonomous-pr-policy.md) §Driver routing rows 10–11. This doc does not duplicate it.

For `Method: PR` with base `main`, the driver is `/babysit-plus`; pre-UAT is async. A red `main` is handled outside the delivery session (policy §Post-merge pre-UAT; routing spec §8 C1).

## Proposed changes (not applied)

Phases are independent and each is one outcome, per `atomic-pr-policy.md`.

### Phase 1: policy, prompt and guard (docs and scripts only)

**1a. `docs/agent-efficiency/autonomous-pr-policy.md`, §Babysit skill family.** **Delivered** (`cursor/babysit-routing-phase1-b077`) — family row plus §Driver routing (single canonical table). No separate issue-pipeline subsection table.

**1b. In-session handoff (R3).** Obligation 4 delivered (`cursor/babysit-pipeline-phase4-b077`). **#2690** closes the hole where delivery runs stopped at PR open: `delivery-issue` skill mandates post-PR babysit (subscriptions, `wait`, merge or timeout handoff without `Blocked`), `METHOD_PROMPTS.PR` carries the same inline steps, and `github-issue-workflow-behaviour.md` documents in-session vs `progress.babysit-fallback`.

Replace the current obligation 4 (remove `busy`) with the two obligations below. The old obligation 4 becomes 5 and is kept as written:

```markdown
4. keep `busy` while the PR it opened is open and a babysit driver (autonomous-pr-policy §Babysit skill family, issue-pipeline subsection) is working it. For `Method: PR` the end state is Pre-UAT green on the merge SHA, then DoD ticks and `finish-work`, as light-plan does (R7).
5. remove `busy` when finished, or set `Blocked` with a reason when it gives up.
```

**1c. `scripts/issue_pipeline_v2_launch.js`, `METHOD_PROMPTS.PR`.** **Delivered** (`cursor/babysit-pipeline-phase4-b077`). **Amended (delivery handoff guard):** prompt orders push → duplicate guard → open `Refs` PR before `done handoff`; `pipeline_verdict.js` refuses handoff when the branch is ahead of `main` without an open linked PR on the same head.

Replace the empty string with:

```js
PR:
  'Delivery method: PR. After you open the PR, do not finish yet. Pick the driver from autonomous-pr-policy §Driver routing (rows 10–11; both `/babysit-plus`). ' +
  'Read `.cursor/skills/babysit-plus/SKILL.md` (or `.claude/skills/babysit-plus/SKILL.md` in Claude Code) and follow it to completion. Do not invoke it through the Skill tool. ' +
  'After squash merge, tick the DoD and run `finish-work`. Pre-UAT runs async in Actions.',
```

The prompt names the policy and the skill file. It does not restate the base-branch mapping, so the policy stays the only source of that rule (R4).

**Driver lifetime (must be settled in Phase 1).** `.github/workflows/pipeline-claude-run.yml` sets `timeout-minutes: 45`. A `babysit-uat` driver can wait for CI and reviews, merge, and then run the pre-UAT watch (up to 90 minutes) and up to three remedial rounds. It will not finish inside one run. Phase 1 therefore does not promise the full loop inside one run. When a driver cannot finish, it:

1. comments the next step on the PR and the issue (`Blocked` is not set),
2. leaves `busy` set on the issue,
3. hands the open PR to the Phase 3 fallback, which starts a new driver run.

Raising the timeout is a CI workflow change and needs the owner's approval. It is not part of Phase 1.

**1d. Dropped.** The line proposed for `scripts/pipeline_claude_prepare.js` was a checkbox that could invite a checkbox reading of R3. 1c already carries the instruction, and `finish-work` is the gate. No change to `pipeline_claude_prepare.js` in Phase 1.

**1e. `scripts/lib/babysit_skill_family_policy.js` and `scripts/check_babysit_skill_family.js`.** The guard checks literal and regex markers, not table rows. Add to `POLICY_MARKERS`:

- the literal heading `### Issue-pipeline delivery PRs`,
- a regex that matches the `main` row naming `/babysit-uat`,
- a regex that matches the integration row naming `/babysit-plus`.

Add a test next to `check_babysit_skill_family.test.js` that removing any of the three fails the check (R5).

**Docs gate for Phase 1:** `## Docs` lists `docs/agent-efficiency/autonomous-pr-policy.md` and `github-issue-workflow-behaviour.md`, because they describe a behaviour change.

### Phase 2: event-driven trigger (needs owner approval; design note **done**)

`.github/workflows/auto-babysit.yml` is a CI workflow change. `AGENTS.md` lists CI gate changes as requiring the owner's approval.

**Design note (delivered #2670; live dispatch #2671 2026-11-29).** `github-issue-workflow-behaviour.md` §Launch documents `purpose=babysit`, `stage=babysit`, and `METHOD_PROMPTS.PR`. **`auto-babysit.yml`:** when `AUTO_BABYSIT_LIVE=on`, R1-scope PRs with exactly one `Refs #n` dispatch `pipeline-claude-run.yml` via `.github/scripts/auto_babysit_run.js`; otherwise dry-run plus `<!-- auto-babysit:dry-run -->` PR comment. Fork PRs skip live dispatch. Engine `progress.babysit-unlinked` covers busy issues with mentioned but un-`Refs` pipeline spin-offs.

### Phase 3: engine fallback (needs owner approval, separate PR)

**Delivered** (`#2670` idle fallback; `#2672` review-debt trigger): `progress.babysit-fallback` launches `purpose=babysit` when a pipeline-authored open PR is idle for `babysitFallbackHours` (default 4). `progress.babysit-review-debt` (#2672) does the same when an unresolved review thread or a pending Copilot review on that PR is older than the same threshold, even when the PR is not idle.

When a linked PR is open, has no active run and has an unresolved thread or a pending Copilot review for more than `limits.babysitFallbackHours` (currently 4), the engine rings the babysit doorbell (the same mechanism as the existing review and acceptance doorbells). The transition row is in `github-issue-workflow-behaviour.md` §Transitions (`progress.babysit-review-debt`); the reader is `issue_pipeline_v2_review_debt.js` and the decide row is in `issue_pipeline_v2_decide.js`. Leftover Copilot requests superseded by the Cursor fallback are not counted as debt.

## Acceptance criteria

1. A test pipeline PR gets a babysit run within one Phase 2 trigger cycle, verified by a dry run on a test branch.
2. A delivery run never ends with an unresolved thread and no `Blocked` reason.
3. Removing the pipeline subsection heading, or either base-branch row, fails `check_babysit_skill_family` (guard markers from 1e).
4. Existing `light-plan`, `execute-plan` and `dependabot-batch` paths keep their current drivers. Verified by the existing tests.

## Open questions for review

1. **Driver on `main`.** Should `Method: PR` on `main` use `/babysit-uat`? The policy runs pre-UAT after every merge to `main`, so a babysit-uat driver fits, and light-plan already ends the same way (R7). Recommendation: yes. Cost: the run waits for the pre-UAT gate.
2. **`disable-model-invocation`.** Keep the flag, and have the prompt tell the agent to read the skill file (1c). Follow-up to verify: that `claude-code-action` reads files when instructed. Not verified in this proposal.
3. **Order of Phase 2 and Phase 3.** Recommendation: Phase 2 first, since it is event-driven and smaller. Phase 3 covers what Phase 2 misses. Phase 2 cannot start until its design note exists (see Phase 2).
4. **Handoff.** Timeouts hand off to the Phase 3 fallback. `Blocked` is for an unrecoverable agent failure only, consistent with the existing `stalled` and `launch-failed` holds.

## Non-goals

- No change to merge gates, `babysit_pr_reviews.js gate`, or the merge-lease scripts.
- No change to the babysit skills' frontmatter until question 2 is decided.
- No change to the acceptance (AAT) or prod gates.

## Rollout

1. This PR: the proposal only.
2. Phase 1 after review.
3. Phase 2 after the owner approves the CI change.
4. Phase 3 after Phase 2 has run on real pipeline PRs for a week and the remaining gap is known.
