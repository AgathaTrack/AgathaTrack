---
name: ship-issue
description: Owner-invoked router from Backlog through Done by chaining analyse-issue and delivery-issue without restating their procedure. Re-reads Stage, Blocked, and labels on every entry. Spec in docs/agent-efficiency/github-issue-workflow-operations.md §Ship.
disable-model-invocation: true
---

# ship-issue

**Outcome:** One `/ship-issue <n>` takes the issue to **Done** or a documented human hold. The router never duplicates leg procedure; it delegates and inherits future leg edits.

**Engine contract:** No new mission. Leg skills wake `mission=analyse` and `mission=deliver`. This skill writes no `Stage`, `Acceptance`, or `Acceptance fail reason`, and never closes the issue.

## Start (owner-invoked only)

1. Read the compact router state with `node scripts/issue_pipeline_v2_ship_status.js --issue <n>` before claiming or refreshing work. On a queued wake pass its `--lease-id <id> --retire`. Fetch a specific comment or review thread only if the active decision needs it.
2. `stop-wake` means cancel this session's watches and timers and exit before any claim, `busy` change, or lease refresh. `engine-handoff` means follow [Engine handoff](#engine-handoff). For `park` or a failed state read, diagnose the read and retry it before claiming work. For `analyse`, follow the analysis row below. For `route`, handle hold and post-merge rows before claiming work.
3. If the router still needs a claim, use `node scripts/github_issue_workflow.js start-work --issue <n> --body "…" --lease-id <this-run-id>` (reuse the same id on the `v2:ship` marker; `--force --reason` only for a stale holder). Exit `2` with no writes means a foreign holder is still active.
4. Ensure the **`ship-issue`** label is present per [github-labels.md](../../../docs/agent-efficiency/github-labels.md) and [operations §Ship](../../../docs/agent-efficiency/github-issue-workflow-operations.md) (owner act; bots and engine ticks never set it). Run the router below. Delegated legs inherit `check_duplicate_open_pr.js` before any new PR.

Remove **`ship-issue`** at **Done** only. On human or engine holds it stays so the unfinished chain stays visible; the owner re-invokes after answering or diagnosis.

## Router (re-read state on every entry)

| Issue state | Delegate (read and follow) |
|-------------|---------------------------|
| `Blocked` human hold (`question`, `decision`, `sensitive`, `paused`) | Stop. Use the active leg's stop rules in its skill. Tell the owner to re-invoke `/ship-issue <n>` after answering. |
| `Blocked` engine hold (`stalled`, `launch-failed`, `no-convergence`) | Follow the active leg's stop rules (diagnose; never clear the hold yourself). |
| Backlog, To do, In analysis (`analyse`) | [analyse-issue](../analyse-issue/SKILL.md). If a spec or review launch fails, wake analysis for the engine retry and park. Re-read Stage before routing again. |
| Ready | [delivery-issue](../delivery-issue/SKILL.md) §Intake — invoking `/ship-issue` is the owner's act at the Ready boundary (PIPE-V2-D-DELIVER-002). |
| In progress, confirmed live-v2 worker (`engine-handoff`) | [Engine handoff](#engine-handoff). |
| In progress, In Main, In UAT | [delivery-issue](../delivery-issue/SKILL.md) (method router, babysit, post-finish-work monitor) |
| Done | Remove **`ship-issue`**, cancel orchestrator wakes, post a final summary comment on the issue. |

At **In progress**, always run `issue_pipeline_v2_ship_status.js` first. When it returns `engine-handoff`, follow [Engine handoff](#engine-handoff) — do not enter `delivery-issue` as the coordinator.

The router depends on each leg's **[`## Exit contract`](../analyse-issue/SKILL.md#exit-contract)** only — not on procedure text above those headings.

| Leg | Exit contract |
|-----|----------------|
| [analyse-issue](../analyse-issue/SKILL.md#exit-contract) | **Ready** \| **Blocked** |
| [delivery-issue](../delivery-issue/SKILL.md#exit-contract) | **Done** \| **Handoff** \| **Blocked** |

## Engine handoff

For `Method: PR` or `light-plan`, the status command requires live v2 ownership, **In progress**, no hold, and a current engine delivery worker. The worker drives delivery, review, and closeout. GitHub events and the engine's scheduled reconciliation handle waits and recovery.

If you hold a ship lease and the result does not yet include `leaseRetired: true`, run the status command with `--lease-id <id> --retire`. The command records the engine run on the existing lease comment. Once the lease is retired, cancel this coordinator's issue and PR subscriptions and timers, then exit. Leave the worker's subscriptions and issue state in place. If the evidence changed and the command returns `route`, apply the current router row.

## Park rule (while the coordinator still owns a wait)

Before parking, rerun the status command with your lease id and `--retire`. Park only if the router still needs a coordinator for an outstanding wait. Holds, terminal rows and engine handoff exit through their own rules.

1. **Lease** — Refresh the `v2:ship` lease marker on one issue comment (grammar: `scripts/issue_pipeline_v2_ship_lease.js`; behaviour: `github-issue-workflow-behaviour.md` §Ship lease).
2. **Wakes** — Arm event wakes (issue comments; PR activity for every PR this run opened) and a durable timer that re-delivers `/ship-issue <n>` with the lease id (heartbeat 30–60 min while Ready or while the coordinator still owns an In progress wait). From **In Main** onward, use the delivery leg's terminal handoff under live v2. The 6 h D4 heartbeat applies only to the legacy path (v2 off or issue out of scope).
3. **Parking line** — `Parked on <what> for #<n>; resuming on event or at <time>.`

Cursor mechanics: `cursor-subscriptions` (issue, PR, timer). Claude Code: read [`.claude/skills/ship-issue/SKILL.md`](../../../.claude/skills/ship-issue/SKILL.md).

Every queued wake checks its lease before writes, including when a cancellation and an already queued delivery overlap.

## Follow-ups (D5)

AAT `implementation` and `quality` fails file no follow-up issues: the engine relaunches delivery for the blocking fix (PIPE-AAT-D-021), so there is nothing for `/ship-issue` to start from them. For intent-review follow-ups (`v2:follow-up of=#<parent>`) at **depth 1**, the engine copies parent `ship-issue` on `followup.todo` when the parent had it (PIPE-V2-D-SHIP-002 exception); owner `/ship-issue` on the child is only needed when the parent was not a ship programme. Deeper chains: report to the owner; do not nest further.

## Rules

- The coordinator supervises. Implementation, opening delivery PRs and merging them belong to the authorized delivery worker. At **Ready**, wait for the engine's confirmed launch. A spec, review, pending launch or coordinator `busy` claim cannot grant delivery authority.
- Evidence on the issue, not only in chat.
- **Cursor orchestration:** `composer-2.5` for poll and triage per `pr-review-cost-efficiency.md`.
- Decision rows **PIPE-V2-D-SHIP-*** in `github-issue-workflow-wire.md`.
