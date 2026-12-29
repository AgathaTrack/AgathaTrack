---
name: delivery-issue
description: Engine-first delivery for one issue from Ready through engine close-out and hand off at In Main (legacy monitor until Done when v2 is off). Routes Method PR, light-plan, or execute-plan. Wakes mission=deliver. Spec docs/agent-efficiency/changes/delivery-issue-skill.md.
disable-model-invocation: true
---

# delivery-issue

**Outcome:** Delivery completes on `main` with DoD verified and delivery recorded (`progress.finished` → **In Main**). When v2 owns the issue the orchestrator exits at **In Main** or later (below); it never runs AAT.

**Engine contract:** Wake `mission=deliver` and `issue_number`. Never write `Stage`, `Acceptance`, or `Acceptance fail reason`. Never close the issue.

## Preconditions

- Org **`Stage`** is **Ready** (or **In progress** for `continue delivery #n`).
- Pawpet board; `ISSUE_PIPELINE_V2` on; not `manual-only`. When the repo sets **`ISSUE_PIPELINE_V2_LABEL`**, the issue must carry that label before deliver wakes and **`finish-work`**, or engine ticks only **plan** (`pipeline_v2_planned`) and legacy handlers may own **`Stage`** (`v2Owns` in `.github/scripts/pipeline-v2-owner.js`).
- **`Method:`** from **`## Delivery plan`** when present (`PR`, `light-plan`, `execute-plan`); absent section or line defaults to **`PR`** (same as `deliveryMethod()`).
- Umbrella (sub-issues): report blockers; do not delegate on the parent (PIPE-UMB-D-001). Child slices deliver on **sub-issues** only; the parent's last direct delivery is its own consolidation PR (e.g. S14 on #2717). The orchestrator **supervises** open child PRs (`Refs #parent` + `Refs #child`); do **not** resume engine delivery on the parent while child pipeline PRs are open (`progress.umbrella-child-delivery`). Do **not** open a second **direct** parent delivery PR (only `Refs #parent` with no child ref) — that competes with child drivers and may set `progress.duplicate-delivery` (D1, D6).

## Intake (label order)

1. `node scripts/github_issue_workflow.js start-work --issue <n> --body "…"` (pass `--lease-id` when continuing a `/ship-issue` child delivery; `--force --reason` only to override a stale holder). Exit `2` means another session still holds the issue — do not proceed without override.
2. If **`analyse-only`** is present, remove it and comment that delivery is starting (owner act, PIPE-V2-D-DELIVER-002).
3. **Pipeline scope (owner act, PIPE-V2-D-DELIVER-007)** — run `node scripts/ensure_pipeline_v2_scope.js --issue <n>` before the deliver wake. The script reads `ISSUE_PIPELINE_V2_LABEL` from the environment when set, otherwise the repo Actions variable; when the variable is unset or empty (whole-board cutover), it exits successfully with no label change. When configured, it adds the scope label if missing and posts one enrollment comment. Do **not** remove the scope label at Done.
4. Add **`delivery-issue`** (owner-invoked only — engine relaunches never set this).
5. `node scripts/issue_pipeline_wake.js --issue <n> --mission deliver --live`
6. Remove **`delivery-issue`** at **Done**, a validated **`finish-work --no-work`**, or a human hold (not at In Main).

## Method router (read skills; do not restate)

| `Method:` | Delegate |
|-----------|----------|
| `PR` | The engine-launched run implements (branch, code, one `Refs` PR). Engine prompt + [`autonomous-pr-policy.md`](../../../docs/agent-efficiency/autonomous-pr-policy.md) §Issue-pipeline delivery PRs |
| `light-plan` | [light-plan/SKILL.md](../light-plan/SKILL.md); resume `continue light-plan #n` |
| `execute-plan` | [execute-plan/SKILL.md](../execute-plan/SKILL.md); one `tick` per turn; no `/babysit-plus` on plan PRs |

Multi-phase body with **`Method: PR`** → engine sets **`Blocked=question`** (PIPE-V2-D-DELIVER-006); skill stops.

**One driver per issue (PIPE-V2-D-CLOSE-003, D6).** For `Method: PR`, the engine-launched delivery run implements the sole delivery PR and babysits it in-session (§Babysit). This orchestrator (`/delivery-issue` or the `/ship-issue` monitor) **must not** open a delivery PR or a second pipeline PR for the issue. It supervises only: the post-finish monitor, babysit authority, and close-out. Two open pipeline PRs into the same base set `Blocked=question` (`progress.duplicate-delivery`), so a human closes one.

## Babysit

**`AGENTS.md`** §Autonomy: `/delivery-issue` authorises babysit/merge for pipeline-authored or `prAuthors` PRs (PIPE-V2-D-DELIVER-005). Driver routing: [`autonomous-pr-policy.md`](../../../docs/agent-efficiency/autonomous-pr-policy.md) §Driver routing rows 10–11 (`/babysit-plus` on `main`).

### Method `PR` — in-session driver (mandatory)

Before `create_pr`, run `node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base <base> --title "<title>" --role delivery-worker` (add `--integration-branch` when the head is the programme integration branch; add `--wait-launch` for engine delivery workers; `--force` does not bypass Stage). Exit `2` blocks duplicate or ineligible delivery. Orchestrators must not pass `delivery-worker` to open a PR (PIPE-V2-D-CLOSE-003).

Opening the delivery PR does **not** end the run. Read [babysit-plus/SKILL.md](../babysit-plus/SKILL.md) from disk (not the Skill tool — `disable-model-invocation: true`) and follow it through squash merge.

1. **Watch** the linked PR for the whole babysit loop (**Cursor:** `cursor-subscriptions` on CI and review; **Claude Code:** background watch, PR-activity subscription, or `ScheduleWakeup` — see the mirror skill).
2. **`wait` + triage + CI + merge** — `node scripts/babysit_pr_reviews.js wait --pr <url>` per babysit-plus §0b; complete §0–§7; `babysit_pr_reviews.js gate` exit `0` or allowed `3` before merge.
3. **Finish** — squash merge. For engine-owned delivery, record `node scripts/pipeline_verdict.js done complete --pr <merged PR>` and include `--dod-evidence <file>` if verified. The engine owns the checklist and close-out. Pre-UAT runs asynchronously in Actions.

Do not stop after the first green CI or right after `create_pr` while the PR is open with pending reviews, unresolved threads, or red required checks.

### Timeout handoff (session cannot continue)

When the run cannot complete babysit (e.g. workflow timeout), on **both** the PR and the issue:

- comment the **next babysit step** (e.g. re-run `wait`, pending thread summary);
- leave **`busy`** on the issue;
- do **not** set `Blocked` — engine row `progress.babysit-fallback` or `continue delivery #n` resumes.

`Blocked` is only for unrecoverable failure (§Stop), not for handing off an open PR.

## Post-finish-work monitor

| Situation | Action |
|-----------|--------|
| In progress, delegate running | Keep **`delivery-issue`**; engine owns `progress.finished` |
| AAT fail `scope` | Monitor; engine `v2:aat-relaunch` once (PIPE-AAT-D-021) |
| AAT fail `implementation` | Monitor; engine relaunches delivery for the blocking PR on the parent; no follow-up filing |
| AAT fail `quality` | Monitor; engine relaunches delivery for the blocking PR on the parent; no follow-up filing |
| In Main → In UAT → Done, **v2 owns the issue** (engine on, issue in scope) | **Terminal handoff** (PIPE-V2-D-SHIP-004, amended): record issue, delivered PR, merge SHA, observed Stage and engine ownership in one comment; cancel this session's watches and timers; retire your ship lease (`next=released`) where one exists; exit. The engine owns acceptance, remediation, release progression and Done-label cleanup |
| In Main → In UAT → Done, v2 off or issue out of scope | Legacy monitor only; remove label at **Done** |
| Entry (wake) at In Main or later | Check Stage and your lease (`shipLeaseWakeGuard`) before `start-work`, `busy`, or any lease refresh; a released, superseded or unknown lease exits |
| `finish-work` run but the next reconciliation leaves the issue In progress | Record the observed missing fact or hold and the next owner; do not start a recurring monitor. Keep the timeout handoff while an open PR still needs a driver |

Do not wake `acceptance` or `release` missions. Subscribe to issue comments and PR activity only while work remains before the handoff. [Session lifetime table](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#session-lifetime-2905).

## Session release vs delivery close-out

- **`release-work`** — end a non-delivery session (analyse, spec, review, intent-review, blocked babysit handoff). Never posts `v2:delivered` or closes the issue.
- **`finish-work --issue <n> --pr <merged PR>`** — validated delivery after squash merge: CLI checks DoD, linked PR, and merge into `main`, then posts `v2:delivered`. It works at any Stage; the engine moves the issue to In Main, so do not wait for a Stage move before running it.
- **`finish-work --no-work`** — validated superseded/duplicate/already-shipped closure; closes the issue `not_planned`. Terminal for `/delivery-issue` and `/ship-issue` (remove **`delivery-issue`** on exit cleanup like **Done**).

On CLI refusal, read the JSON `reason`, fix the condition, and retry. Do not call `release-work` to bypass a failed delivery close-out.

## DoD and delivery close-out

Re-run `node scripts/ensure_pipeline_v2_scope.js --issue <n>` if intake skipped step 3 or the scope label was removed mid-delivery. For engine-owned delivery follow the [delivery contract](../../../docs/agent-efficiency/github-issue-workflow-behaviour.md#delivery-contract). Legacy delivery uses evidence-backed DoD ticks and `finish-work --issue <n> --pr <merged PR>` after the linked PRs have merged.

## Stop

Same human holds as analyse-issue (`decision`, `sensitive`, `paused`, `question`). Engine holds: diagnose, re-wake `deliver` after cause fixed; do not clear the hold yourself.

## Rules

- At **Ready**, ship/delivery orchestrators supervise and wake `mission=deliver`; they do **not** implement or open delivery PRs until the engine records a confirmed delivery launch. `busy` from `start-work` alone must not be treated as In progress delivery (#3096).
- **Cursor orchestration:** `composer-2.5` for wake, poll, triage ([`pr-review-cost-efficiency.md`](../../../docs/agent-efficiency/pr-review-cost-efficiency.md)).
- Evidence on the issue.
## Exit contract

Terminal states this leg hands back to its caller (`ship-issue` router, or the owner). The router depends on these headings only; the procedure above may change freely while they hold.

| Terminal | Condition | Caller action |
|----------|-----------|---------------|
| **Done** | `Stage` = Done; `delivery-issue` label removed | Router cancels its wake and posts the final summary |
| **No work** | Validated `finish-work --no-work`; issue closed `not_planned` | Remove **`delivery-issue`**, cancel watches, post outcome; same orchestrator cleanup as **Done** |
| **Handoff** | Driver timeout mid-babysit; comment with the next babysit step on the PR and issue; `busy` kept; `Blocked` not set | Router re-arms its wake; engine `progress.babysit-fallback` or `continue delivery #n` resumes |
| **Blocked** | Human hold (`question`, `decision`, `sensitive`, `paused`) or engine hold (`stalled`, `launch-failed`, `no-convergence`) | Router stops and reports; re-invoke after the human answers |
