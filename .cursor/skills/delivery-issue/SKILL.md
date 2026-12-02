---
name: delivery-issue
description: Engine-first delivery for one issue from Ready through finish-work to In Main. The leg ends at In Main and the agent archives itself; the engine owns AAT, In UAT and Done. Routes Method PR, light-plan, or execute-plan. Wakes mission=deliver. Spec docs/agent-efficiency/changes/delivery-issue-skill.md.
disable-model-invocation: true
---

# delivery-issue

**Outcome:** Delivery completes on `main` with DoD ticked and `finish-work` (`progress.finished` → **In Main**). This leg ends there: it does not run AAT, does not monitor past In Main, and does not wait for Done. The engine takes the issue from In Main to Done.

**Engine contract:** Wake `mission=deliver` and `issue_number`. Never write `Stage`, `Acceptance`, or `Acceptance fail reason`. Never close the issue.

## Preconditions

- Org **`Stage`** is **Ready** (or **In progress** for `continue delivery #n`).
- Pawpet board; `ISSUE_PIPELINE_V2` on; not `manual-only`.
- **`Method:`** from **`## Delivery plan`** when present (`PR`, `light-plan`, `execute-plan`); absent section or line defaults to **`PR`** (same as `deliveryMethod()`).
- Umbrella (sub-issues): report blockers; do not delegate on the parent (PIPE-UMB-D-001). Child slices deliver on **sub-issues** only; the parent's last direct delivery is its own consolidation PR (e.g. S14 on #2717). The orchestrator **supervises** open child PRs (`Refs #parent` + `Refs #child`); do **not** resume engine delivery on the parent while child pipeline PRs are open (`progress.umbrella-child-delivery`). Do **not** open a second **direct** parent delivery PR (only `Refs #parent` with no child ref) — that competes with child drivers and may set `progress.duplicate-delivery` (D1, D6).

## Intake (label order)

1. If **`analyse-only`** is present, remove it and comment that delivery is starting (owner act, PIPE-V2-D-DELIVER-002).
2. Add **`delivery-issue`** (owner-invoked only — engine relaunches never set this).
3. `node scripts/issue_pipeline_wake.js --issue <n> --mission deliver --live`
4. Remove **`delivery-issue`** at a human hold, or once the issue is **Done**. No agent remains after In Main, so the owner removes it at Done (see §Post-finish-work).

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

Opening the delivery PR does **not** end the run. Read [babysit-plus/SKILL.md](../babysit-plus/SKILL.md) from disk (not the Skill tool — `disable-model-invocation: true`) and follow it through squash merge.

1. **Watch** the linked PR for the whole babysit loop (**Cursor:** `cursor-subscriptions` on CI and review; **Claude Code:** background watch, PR-activity subscription, or `ScheduleWakeup` — see the mirror skill).
2. **`wait` + triage + CI + merge** — `node scripts/babysit_pr_reviews.js wait --pr <url>` per babysit-plus §0b; complete §0–§7; `babysit_pr_reviews.js gate` exit `0` or allowed `3` before merge.
3. **Finish** — squash merge, tick delivery DoD, `node scripts/github_issue_workflow.js finish-work --issue <n> --pr <merged PR>`; pre-UAT is async in Actions.

Do not stop after the first green CI or right after `create_pr` while the PR is open with pending reviews, unresolved threads, or red required checks.

### Timeout handoff (session cannot continue)

When the run cannot complete babysit (e.g. workflow timeout), on **both** the PR and the issue:

- comment the **next babysit step** (e.g. re-run `wait`, pending thread summary);
- leave **`busy`** on the issue;
- do **not** set `Blocked` — engine row `progress.babysit-fallback` or `continue delivery #n` resumes.

`Blocked` is only for unrecoverable failure (§Stop), not for handing off an open PR.

## Post-finish-work (In Main onward)

This leg has ended. The engine owns everything after **In Main**, and it launches a new agent whenever it needs one. No agent is subscribed or timer-woken after In Main.

| Situation | Who acts |
|-----------|----------|
| In progress, delegate running | This leg (`delivery-issue`) until the engine records `progress.finished` |
| AAT fail `scope` | Engine: `v2:aat-relaunch` once, with a new agent |
| AAT fail `implementation` | Engine: parent returns to **In progress** and a new delivery agent is launched. Follow-up issues: the owner starts delivery on them |
| AAT fail `quality` | Parent stays In Main. The acceptance agent files follow-up issues; the owner starts delivery on them |
| In Main → In UAT → Done | Engine only. The owner removes `delivery-issue` at Done |

Do not wake `acceptance` or `release` missions. Do not subscribe to issue comments or PR activity after In Main.

### Session lifetime (token cost)

Thresholds and their justification live in [`pr-review-cost-efficiency.md`](../../../docs/agent-efficiency/pr-review-cost-efficiency.md) §Cloud Agent session lifetime. This skill does not restate them.

- When **`finish-work`** is recorded and the issue is **In Main**: post a short handoff comment (merged SHA, open follow-ups), **cancel subscriptions and timers**, and **archive this Cloud Agent**. Do not timer-wake on monitor-only work.
- While the leg is open, **start a new agent** at a rotation trigger in that section, instead of continuing this transcript. Finish the current babysit step first if it is safe.
- Prefer **`subscribe_github_ci` / `subscribe_github_pr`** on the delivery PR over **`subscribe_timer`** as the primary wait.

## DoD before `finish-work`

Tick delivery DoD, no open linked `Refs` PRs, merge to `main` when code required, `## Docs` on behaviour PRs, self-review on issue or release PR. Use `finish-work --pr <n>` so the engine records the delivery PR (`v2:delivered`).

## Stop

Same human holds as analyse-issue (`decision`, `sensitive`, `paused`, `question`). Engine holds: diagnose, re-wake `deliver` after cause fixed; do not clear the hold yourself.

## Rules

- **Cursor orchestration:** `composer-2.5` for wake, poll, triage ([`pr-review-cost-efficiency.md`](../../../docs/agent-efficiency/pr-review-cost-efficiency.md)).
- Evidence on the issue.
## Exit contract

Terminal states this leg hands back to its caller (`ship-issue` router, or the owner). The router depends on these headings only; the procedure above may change freely while they hold.

| Terminal | Condition | Caller action |
|----------|-----------|---------------|
| **In Main** | `finish-work` recorded (`progress.finished`); handoff comment posted; subscriptions and timers cancelled; this agent archived | Router ends the chain here, posts the final summary if missing, and stops its wake. The engine owns AAT, In UAT and Done; this leg does not wait for Done |
| **Done** | Engine event, after this leg has ended. `Stage` = Done and the engine closes the issue | No caller action: this leg does not wait for it. The owner removes `delivery-issue` (and `ship-issue`, if set) |
| **Handoff** | Driver timeout mid-babysit; comment with the next babysit step on the PR and issue; `busy` kept; `Blocked` not set | Router re-arms its wake; engine `progress.babysit-fallback` or `continue delivery #n` resumes |
| **Blocked** | Human hold (`question`, `decision`, `sensitive`, `paused`) or engine hold (`stalled`, `launch-failed`, `no-convergence`) | Router stops and reports; re-invoke after the human answers |
