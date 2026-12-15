---
name: ship-issue
description: Owner-invoked router from Backlog through Done by chaining analyse-issue and delivery-issue without restating their procedure. Re-reads Stage, Blocked, and labels on every entry. Spec in docs/agent-efficiency/github-issue-workflow-operations.md §Ship.
disable-model-invocation: true
---

# ship-issue

**Outcome:** One `/ship-issue <n>` takes the issue to **Done** or a documented human hold. The router never duplicates leg procedure; it delegates and inherits future leg edits.

**Engine contract:** No new mission. Leg skills wake `mission=analyse` and `mission=deliver`. This skill writes no `Stage`, `Acceptance`, or `Acceptance fail reason`, and never closes the issue.

## Start (owner-invoked only)

1. `node scripts/github_issue_workflow.js start-work --issue <n> --body "…" --lease-id <this-run-id>` (refresh the same id on the `v2:ship` marker; `--force --reason` only when another session's lease is stale). Exit `2` with no writes means a foreign holder is still active.
2. Re-read the issue (`Stage`, `Blocked`, labels, comments).
3. Ensure the **`ship-issue`** label is present per [github-labels.md](../../../docs/agent-efficiency/github-labels.md) and [operations §Ship](../../../docs/agent-efficiency/github-issue-workflow-operations.md) (owner act; bots and engine ticks never set it).
4. Run the router below (read and follow the linked leg skill; do not restate its steps). Delegated legs inherit `check_duplicate_open_pr.js` before any new PR.

Remove **`ship-issue`** at **Done** only. On human or engine holds it stays so the unfinished chain stays visible; the owner re-invokes after answering or diagnosis.

## Router (re-read state on every entry)

| Issue state | Delegate (read and follow) |
|-------------|---------------------------|
| `Blocked` human hold (`question`, `decision`, `sensitive`, `paused`) | Stop. Use the active leg's stop rules in its skill. Tell the owner to re-invoke `/ship-issue <n>` after answering. |
| `Blocked` engine hold (`stalled`, `launch-failed`, `no-convergence`) | Follow the active leg's stop rules (diagnose; never clear the hold yourself). |
| Backlog, To do, In analysis | [analyse-issue](../analyse-issue/SKILL.md) |
| Ready | [delivery-issue](../delivery-issue/SKILL.md) §Intake — invoking `/ship-issue` is the owner's act at the Ready boundary (PIPE-V2-D-DELIVER-002). |
| In progress, In Main, In UAT | [delivery-issue](../delivery-issue/SKILL.md) (method router, babysit, post-finish-work monitor) |
| Done | Remove **`ship-issue`**, cancel orchestrator wakes, post a final summary comment on the issue. |

The router depends on each leg's **[`## Exit contract`](../analyse-issue/SKILL.md#exit-contract)** only — not on procedure text above those headings.

| Leg | Exit contract |
|-----|----------------|
| [analyse-issue](../analyse-issue/SKILL.md#exit-contract) | **Ready** \| **Blocked** |
| [delivery-issue](../delivery-issue/SKILL.md#exit-contract) | **Done** \| **Handoff** \| **Blocked** |

## Park rule (before every turn ends)

Do not end a turn without an armed wake and a parking line on the issue.

1. **Lease** — Refresh the `v2:ship` lease marker on one issue comment (grammar: `scripts/issue_pipeline_v2_ship_lease.js`; behaviour: `github-issue-workflow-behaviour.md` §Ship lease).
2. **Wakes** — Arm event wakes (issue comments; PR activity for every PR this run opened) and a durable timer that re-delivers `/ship-issue <n>` (heartbeat 30–60 min while Ready or In progress). **From In Main onward, when v2 owns the issue, do not park:** cancel watches and timers, retire your lease (edit your own comment to `next=released`), record the handoff and exit ([Session lifetime table](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#session-lifetime-2905); PIPE-V2-D-SHIP-004 amended). Arm the 6 h D4 heartbeat only on the legacy path (v2 off or issue out of scope). Every queued wake carries its lease id; a released, superseded or unknown lease exits before any claim, `busy` change or refresh.
3. **Parking line** — `Parked on <what> for #<n>; resuming on event or at <time>.`

Cursor mechanics: `cursor-subscriptions` (issue, PR, timer). Claude Code: read [`.claude/skills/ship-issue/SKILL.md`](../../../.claude/skills/ship-issue/SKILL.md).

Double wakes are safe: each entry re-runs this router. A wake that sees a **fresh lease held by another session** exits immediately.

## Follow-ups (D5)

AAT `implementation` and `quality` fails file no follow-up issues: the engine relaunches delivery for the blocking fix (PIPE-AAT-D-021), so there is nothing for `/ship-issue` to start from them. For intent-review follow-ups (`v2:follow-up of=#<parent>`) at **depth 1**, the engine copies parent `ship-issue` on `followup.todo` when the parent had it (PIPE-V2-D-SHIP-002 exception); owner `/ship-issue` on the child is only needed when the parent was not a ship programme. Deeper chains: report to the owner; do not nest further.

## Rules

- At **Ready**, do not implement delivery work (open PRs, phase branches, or code) until the engine has launched a delivery worker (`v2:launch` / `v2:launch-pending` with `purpose=delivery`) and the issue has a confirmed handoff. Your `v2:ship` lease and `start-work` `busy` label do not move **Stage** to In progress; wait for `ready.launch` / engine delivery (#3096).
- Evidence on the issue, not only in chat.
- **Cursor orchestration:** `composer-2.5` for poll and triage per `pr-review-cost-efficiency.md`.
- Decision rows **PIPE-V2-D-SHIP-*** in `github-issue-workflow-wire.md`.