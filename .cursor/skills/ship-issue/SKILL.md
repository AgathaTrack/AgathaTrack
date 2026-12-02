---
name: ship-issue
description: Owner-invoked router from Backlog to In Main by chaining analyse-issue and delivery-issue without restating their procedure. The router ends at In Main; the engine owns AAT, In UAT and Done. Re-reads Stage, Blocked, and labels on every entry. Spec in docs/agent-efficiency/github-issue-workflow-operations.md §Ship.
disable-model-invocation: true
---

# ship-issue

**Outcome:** One `/ship-issue <n>` takes the issue to **In Main** (delivered to `main`) or a documented human hold. The engine takes it from In Main to Done; the router does not wait for Done. The router never duplicates leg procedure; it delegates and inherits future leg edits.

**Engine contract:** No new mission. Leg skills wake `mission=analyse` and `mission=deliver`. This skill writes no `Stage`, `Acceptance`, or `Acceptance fail reason`, and never closes the issue.

## Start (owner-invoked only)

1. Re-read the issue (`Stage`, `Blocked`, labels, comments).
2. Ensure the **`ship-issue`** label is present per [github-labels.md](../../../docs/agent-efficiency/github-labels.md) and [operations §Ship](../../../docs/agent-efficiency/github-issue-workflow-operations.md) (owner act; bots and engine ticks never set it).
3. Run the router below (read and follow the linked leg skill; do not restate its steps).

On human or engine holds the label stays so the unfinished chain stays visible; the owner re-invokes after answering or diagnosis. No agent remains after In Main, so the owner removes **`ship-issue`** once the issue is **Done**.

## Router (re-read state on every entry)

| Issue state | Delegate (read and follow) |
|-------------|---------------------------|
| `Blocked` human hold (`question`, `decision`, `sensitive`, `paused`) | Stop. Use the active leg's stop rules in its skill. Tell the owner to re-invoke `/ship-issue <n>` after answering. |
| `Blocked` engine hold (`stalled`, `launch-failed`, `no-convergence`) | Follow the active leg's stop rules (diagnose; never clear the hold yourself). |
| Backlog, To do, In analysis | [analyse-issue](../analyse-issue/SKILL.md) |
| Ready | [delivery-issue](../delivery-issue/SKILL.md) §Intake — invoking `/ship-issue` is the owner's act at the Ready boundary (PIPE-V2-D-DELIVER-002). |
| In progress | [delivery-issue](../delivery-issue/SKILL.md) (method router, babysit) |
| In Main, In UAT | Stop. The leg has ended and the engine owns AAT, In UAT and Done. Post the final summary once if missing, cancel any wake, and end. |
| Done | Post a final summary comment on the issue if missing. The owner removes **`ship-issue`**. |

The router depends on each leg's **[`## Exit contract`](../analyse-issue/SKILL.md#exit-contract)** only — not on procedure text above those headings.

| Leg | Exit contract |
|-----|----------------|
| [analyse-issue](../analyse-issue/SKILL.md#exit-contract) | **Ready** \| **Blocked** |
| [delivery-issue](../delivery-issue/SKILL.md#exit-contract) | **In Main** \| **Handoff** \| **Blocked** |

## Park rule (before every turn ends)

Do not end a turn without an armed wake and a parking line on the issue.

1. **Lease** — Refresh the `v2:ship` lease marker on one issue comment (grammar: `scripts/issue_pipeline_v2_ship_lease.js`; behaviour: `github-issue-workflow-behaviour.md` §Ship lease).
2. **Wakes** — Arm event wakes (issue comments; PR activity for every PR this run opened) and a durable timer that re-delivers `/ship-issue <n>` (heartbeat 30–60 min while Ready or In progress). From In Main onward there are no wakes: the leg has ended (AEC-D-015).
3. **Parking line** — `Parked on <what> for #<n>; resuming on event or at <time>.`

Cursor mechanics: `cursor-subscriptions` (issue, PR, timer). Claude Code: read [`.claude/skills/ship-issue/SKILL.md`](../../../.claude/skills/ship-issue/SKILL.md).

Double wakes are safe: each entry re-runs this router. A wake that sees a **fresh lease held by another session** exits immediately.

## Follow-ups (D5)

AAT `implementation` and `quality` fails file no follow-up issues: the engine relaunches delivery for the blocking fix (PIPE-AAT-D-021), so there is nothing for `/ship-issue` to start from them. For intent-review follow-ups (`v2:follow-up of=#<parent>`), the owner starts `/ship-issue` on each one at depth 1. This router does not start them after In Main. Deeper chains: report to the owner; do not nest further.

## Rules

- Evidence on the issue, not only in chat.
- **Cursor orchestration:** `composer-2.5` for poll and triage per `pr-review-cost-efficiency.md`.
- Decision rows **PIPE-V2-D-SHIP-*** in `github-issue-workflow-wire.md`.