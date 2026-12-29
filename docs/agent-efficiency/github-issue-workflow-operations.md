---
title: GitHub issue workflow — operations
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-21
tags: [documentation, github-issues, automation, pipeline-v2]
---
# Issue pipeline — operations

Switches, preview and dry-run, enablement, migration, soak, and day-to-day observation. Entry point: [github-issue-workflow.md](./github-issue-workflow.md). Behaviour: [github-issue-workflow-behaviour.md](./github-issue-workflow-behaviour.md). Wire contract: [github-issue-workflow-wire.md](./github-issue-workflow-wire.md).

### Switches and identity

#### Pipeline switches (reference)

One table for every pipeline-related repo variable and JSON limit that used to be scattered across plan docs (#2560 P4). **Cutover** means moving live board writes to pipeline v2 (`ISSUE_PIPELINE_V2=on` with an empty soak label).

| Switch | Where | Read by (on `main`) | Values | Effect by combination |
|--------|-------|---------------------|--------|------------------------|
| `ISSUE_PIPELINE` | repo variable (retired) | **Nothing** — safe to delete on GitHub | was `off` / `dry-run` / `on` | v1 assignee dispatcher removed ([#2598](https://github.com/AgathaTrack/AgathaTrack/issues/2598)); plan docs removed run D ([#2411](https://github.com/AgathaTrack/AgathaTrack/issues/2411)). Never the cutover switch. |
| `ISSUE_PIPELINE_V2` | repo variable | [`issue-pipeline-v2.yml`](../../.github/workflows/issue-pipeline-v2.yml) gate and tick; merge/UAT/prod handlers; `issue_pipeline_v2.js` | `off` (default), `dry-run`, `on` | `off`: no v2 jobs. `dry-run`: decide + log only. `on`: live writes when `ENGINE_PAT` matches `engine.logins`. Legacy label workflows skip when `on`. |
| `ISSUE_PIPELINE_V2_LABEL` | repo variable | Same as `ISSUE_PIPELINE_V2` | e.g. `pipeline-beta`, `soak4`, or unset | With `on`: only labelled issues get live writes; others stay dry-run on the same tick. Unset/empty = whole board. GitHub's variable form rejects a blank value, so to clear the scope **delete** the variable (Settings → Secrets and variables → Actions → Variables, or `gh variable delete ISSUE_PIPELINE_V2_LABEL`); `vars.ISSUE_PIPELINE_V2_LABEL` then resolves to `''` in every workflow. |
| `WIP_LIMIT` | repo variable | `issue_pipeline_v2.js` | `off` or unset | `off` lifts the Ready queue cap (`limits.wip`) for the run. Any other value keeps the JSON limit. |
| `limits.wip` | `.github/pipeline-agents.json` | `issue_pipeline_v2.js` | positive integer (committed **8**, PIPE-V2-D-RUNNER-004) | Delivery slot count while `WIP_LIMIT` is not `off`. Not the Stage column. |
| `limits.runnerWip.claude` | `.github/pipeline-agents.json` | `scripts/pipeline_runners/claude.js` | positive integer (committed **5**; **3** when unset) | Concurrent Claude runner jobs (doorbell and delivery). Over the cap, the run is deferred with `queued` (PIPE-V2-D-RUNNER-001). Cursor has no repo-side cap. |
| `STAGE_MIRROR` | repo variable (retired) | **Nothing** | was `on` / `off` | Org `Stage` ↔ board `Status` mirror cancelled ([#2345](https://github.com/AgathaTrack/AgathaTrack/issues/2345)). |
| `WIP_MAX` | repo variable (retired) | **Nothing** | was `2` default on v1 | v1 dispatcher only. |
| `PIPELINE_IMPLEMENT_LAUNCH` | repo variable (retired) | **Nothing** | was `true` / unset | v1 implement lane only. |
| `PIPELINE_STUCK_MAX` | repo variable (retired) | **Nothing** | was `3` default on v1 | v1 monitor relaunch cap only. |

**Typical combinations**

| `ISSUE_PIPELINE_V2` | `ISSUE_PIPELINE_V2_LABEL` | What runs |
|---------------------|---------------------------|-----------|
| `off` | any | v2 workflow skipped; no live Stage writes from the engine. |
| `dry-run` | e.g. `soak4` | v2 ticks decide and log; scoped issues show what *would* be written; legacy flows still run. |
| `on` | set | Live v2 writes on labelled issues only; handlers skip v2-owned issues. |
| `on` | empty | Full board cutover: v2 owns all issues in scope. |

#### Identity and pool (`pipeline-agents.json`)

| Setting | Where | Meaning |
|---------|-------|---------|
| `engine.logins` | `.github/pipeline-agents.json` | The account(s) the engine writes as (`pawpet-engine`, secret `ENGINE_PAT` / `GH_PROJECTS_PAT` on the v2 tick). It is never a listed agent. With no matching token the tick runs as a dry run whatever the variable says. |
| `agents`, `limits`, `launchRunners`, `aat` | `.github/pipeline-agents.json` | Pool members: each entry has a logical **`id`** (rotation, timeouts, markers), an **`actsAs`** GitHub login (assignee, `@mention`, reactions), optional **`model`**, **`runner`**, and **`methods`**. Legacy rows with **`login` only** use that login as both `id` and `actsAs`. `engine.logins` must not match any `actsAs`. Limits and `launchRunners` as before. `aat` is `enabled` (boolean; true in this repo), `timeoutMin`, and `maxInconclusive`. A bad edit fails in CI. |

The workflow [`issue-pipeline-v2.yml`](../../.github/workflows/issue-pipeline-v2.yml) ticks the **whole board** when something relevant happens: issue edit, label, close, or reopen; a trusted issue comment (owner, member, collaborator, or configured agent login — not the engine account); a completed **Agent PR merge handler** run for a merged PR (PIPE-V2-D-WAKE-001, see below); a successful UAT or production deploy; or a finished Claude pipeline runner. The workflow has **no direct `pull_request` trigger**. Each event passes through `scripts/issue_pipeline_v2_event_wake.js` before the tick job runs; the :11 and :41 schedule is a **sweeper** for missed events (PIPE-V2-HT-R-003, #2560 P3).

**Merged-PR wake (PIPE-V2-D-WAKE-001, GH-03b).** The `automation` environment allows `main` only. A `pull_request` run carries the `refs/pull/N/merge` ref, so GitHub rejected its tick job before any runner started (89 failed tick jobs, 26 Nov–2 Dec 2026, zero successes). The merged-PR wake now comes from the existing trusted relay: `pull-request-relay.yml` dispatches `issue-agent-pr-merge.yml` on `main` only when `merged == true` and the PR head is the same repository (fork merges are out of scope — the relay never dispatches the handler, so there is no merge-specific pipeline wake until the :11/:41 sweeper). After the handler finishes, it dispatches `issue-pipeline-v2.yml` on `main` with `EXECUTE_PLAN_BOT_TOKEN` (a `GITHUB_TOKEN` relay dispatch does not reliably trigger `workflow_run` listeners). The `workflow_run` entry for the handler remains as a best-effort duplicate when the completing run was not opened via `GITHUB_TOKEN`. The gate accepts a handler `workflow_run` only when all of these hold: workflow name `Agent PR merge handler` and path `.github/workflows/issue-agent-pr-merge.yml`; `event` `workflow_dispatch`; `head_branch` `main`; repository and head repository equal to `GITHUB_REPOSITORY`; `action` `completed` when present. Reject reasons distinguish event, run, and head-repository mismatches (`untrusted-event-repository`, `untrusted-run-repository`, `untrusted-head-repository`).

**Post-merge verification (#2923 → `main` at `447665ed`, 2026-12-03).** Relay run [47003346865](https://github.com/AgathaTrack/AgathaTrack/actions/runs/47003346865) (`merge-handler` job) dispatched the handler; handler run [47003358645](https://github.com/AgathaTrack/AgathaTrack/actions/runs/47003358645) reached `automation` on `main`. No `Issue pipeline v2` `workflow_run` followed the handler within 60s (GitHub does not chain `workflow_run` from a `GITHUB_TOKEN` `workflow_dispatch`). The same merge window produced pipeline run [47003481303](https://github.com/AgathaTrack/AgathaTrack/actions/runs/47003481303) from **Deploy UAT** completion (`wake_reason` `workflow_run-completion`); the tick reached `automation` on `main` with no `refs/pull/` rejection (`pipeline_v2_tick_summary` on that run). Explicit bot dispatch after the handler (above) covers the missing handler→pipeline hop on the next merge.

**Conclusion policy for the handler wake.** `success` → reconcile. `failure` and `timed_out` → reconcile; the failed handler run stays red in Actions, so the failure remains visible even when the tick succeeds. `cancelled`, `skipped`, and any other or missing conclusion (`neutral`, `action_required`, `stale`, `startup_failure`) → no wake; the scheduled sweeper recovers the missed reconciliation within 30 minutes. A handler completion is never proof of delivery: the tick re-reads repository and issue facts, and In Main, In UAT and Done keep their existing evidence rules. Closed-unmerged PRs cause no merge-specific progression, because the relay never dispatches the handler for them. Duplicate or concurrent wakes converge through the single `issue-pipeline-v2` concurrency group and idempotent reconciliation; exactly-once delivery is not required. Manual dispatch also starts the workflow; it **previews by default**: a dry run even when the repo `ISSUE_PIPELINE_V2` is `on`. Both the gate and tick jobs skip while the switch is `off`. It writes only when the `live` input is ticked and the switch is `on`. The `issue_number` input is empty for the whole board or one positive integer; any other value is refused before the board is read. The optional **`mission`** input scopes stage rows for agent-woken runs: `board` (default, full pipeline) or `analyse` (Backlog intake through convergence to **Ready** only — requires `issue_number`, never `ready.launch`; see §Analyse mission). Agents wake the engine with `node scripts/issue_pipeline_wake.js --issue <n> --mission analyse --live`. Each run logs effective mode, target, and mission (`pipeline_v2_run`) before any write (#2553 P4).
Each issue gets one action per tick, logged as a `pipeline_v2_action` line. Every tick ends with one **`pipeline_v2_tick_summary`** line (`runId`, mode, target, mission, `boardReadComplete`, decision/effect/deferral/error counts, `durationMs`). A failed issue read does not abort other issues; `readFailures` marks a partial board read (#2556 P2). GitHub **blocked by** relationships (REST `issues/{n}/dependencies/blocked_by`) skip stage writes and handoffs while any blocker is open (`pipeline_v2_skip` / row `blocked-by`; #2556 P3).

**`/analyse-issue`:** Cursor skill [`.cursor/skills/analyse-issue/SKILL.md`](../../.cursor/skills/analyse-issue/SKILL.md) — engine-first spec and review until **Ready**, without delivery. The skill writes no `Stage`: an analyse wake moves a Backlog issue to To do (PIPE-V2-D-ANALYSE-003). Lane agents never write `Stage`. See §Analyse mission.

### Analyse mission (`/analyse-issue`)

A scoped tick for one issue, so an agent can drive intake through **Ready** without starting delivery. Wake with `node scripts/issue_pipeline_wake.js --issue <n> --mission analyse --live` (omit `--live` to preview). The helper refuses a non-integer issue, an unknown mission, `analyse` without an issue, and unknown flags, all before dispatch.

| Mission | `issue_number` | Stage rows | At Ready |
|---------|----------------|------------|----------|
| `board` (default, cron) | optional | all | `ready.launch` (delivery) |
| `analyse` | required | Backlog, To do, In analysis | `mission.analyse.complete`, no launch |

From In progress onward, `mission=analyse` returns `mission.analyse.post-ready` and changes nothing.

Engine-first flow. The runner takes one action per issue per tick, so intake and the spec request take two wakes:

1. Orchestrator comments that the analysis started, then wakes `mission=analyse`. The engine moves **Backlog → To do** (`analyse.intake`). A To do issue skips this step.
2. Next wake: the engine posts `v2:spec-request` and doorbells a tier-a agent.
3. Spec pass: the engine moves To do → In analysis and requests review.
4. Each reviewer leg is followed by a wake. Convergence sets **Ready**; the next wake logs `mission.analyse.complete`.

**Ready boundary (PIPE-V2-D-ANALYSE-004, label).** The `analyse-only` label is what stops the issue at Ready on every tick. The mission flag only scopes the tick it is dispatched with, and board ticks woken by label or comment events carry no mission, so the skill adds the label at start, before the first wake. Removing the label is the owner's decision to let the general pipeline launch delivery.

### Deliver mission (`/delivery-issue`)

Scoped delivery for one issue at **Ready** or **In progress** only. Wake with `node scripts/issue_pipeline_wake.js --issue <n> --mission deliver --live`. Skill: [`.cursor/skills/delivery-issue/SKILL.md`](../../.cursor/skills/delivery-issue/SKILL.md).

| Mission | `issue_number` | Stage rows | Otherwise |
|---------|----------------|------------|-----------|
| `deliver` | required | Ready (`ready.launch`), In progress (delivery, resume, finished) | Backlog–In analysis → `mission.deliver.premature`; In Main+ → `mission.deliver.out-of-scope` |

Remove **`analyse-only`** before the first deliver wake when present. The engine still checks that label on every Ready tick. Cron ticks stay **`board`** (opt-in `/delivery-issue` only; PIPE-V2-D-DELIVER-002).

**Scoped cutover (`ISSUE_PIPELINE_V2_LABEL`).** When the repo variable names a soak scope label, only labelled issues receive **live** engine writes; others still tick but log `pipeline_v2_planned` only (`issue_pipeline_v2.js` `inScope`). **`/delivery-issue` §Intake** runs `node scripts/ensure_pipeline_v2_scope.js --issue <n>` after `analyse-only` removal and before the **`delivery-issue`** label and deliver wake (PIPE-V2-D-DELIVER-007). Re-run before **`finish-work`** if enrollment was missed. Whole-board cutover (variable deleted / empty) skips the step. Owner invocation opts the issue into live v2 for that soak.

### Ship mission (`/ship-issue`)

Owner-invoked router only. Skill: [`.cursor/skills/ship-issue/SKILL.md`](../../.cursor/skills/ship-issue/SKILL.md). Chains [`analyse-issue`](../../.cursor/skills/analyse-issue/SKILL.md) and [`delivery-issue`](../../.cursor/skills/delivery-issue/SKILL.md) by re-reading `Stage`, `Blocked`, and labels on every entry — no new engine mission, no duplicated wake or babysit procedure.

| Step | Action |
|------|--------|
| Start | Owner invokes `/ship-issue <n>`. Add **`ship-issue`** on the issue (create once with `gh label create ship-issue` if missing). Do not set it on engine launches. |
| Route | Read Stage, Blocked, labels and delivery ownership with `scripts/issue_pipeline_v2_ship_status.js`; pass the lease id on queued wakes. Use the current router row and fetch individual comments when needed. |
| Ready handoff | At Ready, delegate to `delivery-issue` §Intake (same as invoking `/delivery-issue`; removes `analyse-only` when present). |
| Engine handoff | At In progress with a confirmed live-v2 PR or light-plan delivery worker and no hold, record the run by retiring the coordinator's lease, cancel coordinator subscriptions and timers, and exit. Existing GitHub events and the scheduled engine tick handle reconciliation and recovery. |
| Park | While the router still owns a wait, arm issue/PR subscriptions and a timer wake with the lease id. Refresh the same `v2:ship` lease comment and leave the parking line. |
| Done | Remove **`ship-issue`**, cancel orchestrator wakes, post a final summary. |

Merge authority for pipeline PRs opened in the chain matches **`/delivery-issue`** (PIPE-V2-D-SHIP-003). Engine **`ready.launch`** when both **`ship-issue`** and **`analyse-only`** are present (PIPE-V2-D-SHIP-006, D2 option B).

**Analysis recovery.** The router reports `analyse` until the engine advances Stage. A failed launch goes back through the analysis retry. The verdict CLI checks the authenticated account against the assigned pool identity before accepting a write and prefers `GH_TOKEN` over `GITHUB_TOKEN`.

**GitHub merge check.** The `Ship-issue delivery` workflow publishes `ship-issue-delivery` on PR heads targeting `main`. For linked live ship issues it requires engine delivery or resume authority at PR creation. A later launch cannot validate an early PR. The Actions job checks out trusted `main` code and evaluates the PR as data. After deploying the workflow, trigger it for open PRs targeting `main` with a PR edit or push. Then add `ship-issue-delivery` as a required status from GitHub Actions in the `main` ruleset. Fork PR tokens cannot publish this status, as with `execute-plan-scope`. The existing worker and Stage checks still apply at merge time.

### Compact delivery context

Cursor `Method: PR` delivery and resume prompts preview long issue task fields. A preview includes a command to read that field from the canonical issue. Read the full field before acting and use its `nextOffset` to retrieve any remaining pages. Keep the issue's workflow and verification requirements attached to the task.

- Start PR triage with `node scripts/pipeline_pr_context.js pr --pr <n>`. It returns the head, changed paths, unresolved thread links and failed check links. The output excludes discussion bodies, diffs, and full logs. If a list is capped, follow the PR link to the remaining entries.
- After a push, add `--since <previous-full-head-sha>` to see the file delta. On a rebased head, use the whole current PR file summary. For a failed Actions job on the current head, use `node scripts/pipeline_pr_context.js job --pr <n> --job <id>` for a bounded excerpt.
- When changing sessions at a permitted checkpoint, record the issue, PR, last verified head, outstanding thread or failing check links, and next action in the existing handoff. The next session uses that record and reads evidence on demand.

Run the existing workflow gates with current evidence before a merge, acceptance, or Stage change. A compact summary supports navigation and triage.

### Operating it

- **Lifting the WIP cap:** `WIP_LIMIT=off` (see the switches table) only changes the Ready gate. In `on` mode it still
  writes only to issues matching `ISSUE_PIPELINE_V2_LABEL`, but with the cap off every matching Ready issue launches on
  the next tick. Set it back or remove it when the soak is done.
- **Dry run:** set `ISSUE_PIPELINE_V2=dry-run`, or dispatch the workflow without `live` (a manual dispatch previews by default, so an operator following these steps cannot write while scheduled ticks are live), and read the `pipeline_v2_action` lines and the
  tick summary. Check that nothing acts on hand-driven issues (label them `manual-only`).
- **Migration (once):** dispatch [`issue-pipeline-v2-migrate.yml`](/.github/workflows/issue-pipeline-v2-migrate.yml)
  as a dry run, read the `pipeline_v2_migrate` lines, then dispatch with `apply`. It gives each open board issue a `Stage`
  (from the board column, else Backlog) and a `Blocked` reason from the legacy `question` / `needs-owner` labels.
- **Soak:** `dry-run` for a day; then `on` with `ISSUE_PIPELINE_V2_LABEL=pipeline-beta`, taking one sandbox issue
  To do → Done and sending one to each `Blocked` reason; then `on` for the board (clear the label variable).
- **Soak policy:** Live board soaks are **not** delivery DoD items. Defer to the [soak catalog](../e2e/pipeline-soak-catalog.md) and a **soak box** issue ([soak-testing.md](./soak-testing.md)). Legacy soak rows may stay `- [ ]` in delivery DoD only when they **start** with `<!-- soak-dod:defer -->` (`dodComplete` in `issue_pipeline_v2_release.js`); cite `SOAK-REG-*` in the text after the marker if needed. Operators set `ISSUE_PIPELINE_V2*` variables — not delivery agents.
- **Soak playbook (operators and agents):**
  - **`progress.finished` (delivery stage → In Main)** needs a merged PR that `Refs` the issue, no open linked PRs, every **delivery** Definition of Done item checked `[x]` or deferred per soak policy above, and no `busy` label. After merge, check DoD on the issue body, then `finish-work --pr <merged PR>` (or let the delivery agent do both). **Merged PR not counted:** comment the delivery PR on the issue, or `finish-work --pr` so the engine discovers it without a timeline cross-reference. `finish-work --pr` is accepted at any Stage; before In Main the engine then moves the issue (`delivered.recorded`).
  - **Merged delivery with incomplete close-out:** inspect the latest merge and Actions row. A verified completion verdict triggers reconciliation even with stale busy. The engine uses the two-hour quiet window when busy is clear and the 24-hour inactivity window while busy if the exit cannot be verified. For the evidence format, repeat attempts and repair routing, see the [delivery contract](./github-issue-workflow-behaviour.md#delivery-contract).
  - **Close-out holds:** read the unresolved rows in the hold comment. Clear an engine hold after resolving its cause to restart the retry budget. For a human decision, resolve it in the issue body and clear Blocked.
  - **`ready.queued`:** with default `limits.wip`, Ready issues wait for free slots. Likely explanation: **PIPE-V2-D-SOAK-003** — WIP counts engine-started **In progress** issues plus Ready issues with a delivery launch in flight (#2553 P3). A Ready issue with a pending or unacknowledged launch holds a slot until its ack window passes. For drain-only soak windows, set repo variable **`WIP_LIMIT=off`** (workflow passes it into the tick; see `applyWipOverride` in `issue_pipeline_v2_config.js`), then remove the variable when done.
  - **Live vs dry-run:** signed reviews and merges between ticks apply on the **next** `on` tick (**PIPE-V2-D-SOAK-007**).
  - **Teardown:** close sandbox issues only when no delivery PR is open and the row’s pass criteria are met or explicitly abandoned; closing early can orphan agent runs ([soak2 sign-off](./changes/pipeline-v2-soak2-findings.md) documents premature close of **#2498** / **#2501** with open PRs).
- **Soak2 (2026-11-21 – 2026-11-22):** sign-off
  [pipeline-v2-soak2-findings.md](./changes/pipeline-v2-soak2-findings.md) — **To do → Done not proven**; shipped **#2510**, **#2511**, **#2512**, **#2517**. Fixtures **#2493–#2508** closed 2026-11-22. **Soak3:** new fixtures and a new proposal under `changes/`; proposed gates are listed in the findings doc until accepted here.
- **Preflight:** the v2 launch preflight no longer runs the keyword risky-scope scan (PIPE-V2-D-REV4-004); the legacy launchers still do. The soak2 operator reword (**#2506**) is still governed by **SOAK-008** and by review, not by a scan.
- **Busy watchdog:** `node scripts/issue_busy_watchdog.js` (dry-run; `--apply` comments only). Default idle threshold is `limits.stalledInactivityHours` from `.github/pipeline-agents.json` (24 h as of 2026-11), optionally overridden per method via `limits.stalledInactivityHoursByMethod` when set. Wall-clock `updated_at` alone is insufficient: for each `busy` issue past its threshold the script fetches comments (capped at 25 marker checks per run, 100 ms between fetches) and **skips** flagging when fresh pipeline markers show live work (`cursor-agent-run` with active status, or engine `v2:launch*` records for delivery/doorbell within the freshness/ack windows). `--threshold-hours` overrides config for one run. Not scheduled in CI until a follow-up.
- **GraphQL in Claude Code sessions (#3109):** cloud sessions (`CLAUDE_CODE_REMOTE=true`) get 403 on `POST /graphql`, and Projects v2 field values and issue body-edit history have no REST equivalent. In a session these helpers throw `GraphqlUnavailableError` (`reason: graphql-unavailable`) before any request: `fetchIssue`, `getStatusOptionId`, `ensureProjectItem`, `updateProjectStatus`, `fetchProjectV2Item`, `fetchProjectV2ItemNodes` and `listProjectIssues` (`.github/scripts/github-project-lib.js`), and `fetchBodyEdits` and `fetchCommentEditor` (`scripts/issue_pipeline_v2_graphql.js`). An injected `graphqlFn` is not guarded. GitHub Actions is unchanged. **BLOCKED in sessions:**

  | Step | Session outcome |
  |------|-----------------|
  | Engine tick (`issue_pipeline_v2.js`): board list | `pipeline_v2_skip` (`issue: null`), result `skipped: true`, `boardReadPartial: true`, no error, exit 0 |
  | Engine tick: review facts (body edits, request-comment editors) | `pipeline_v2_skip` for that issue, entry in `readFailures`; no decision and no write for it |
  | `issue_pipeline_v2_migrate.js`, `issue_pipeline_v2_reconcile_assignees.js` | `pipeline_v2_skip`, exit 3 (blocked here; nothing read or written) |
  | `issue-agent-handlers.js` (merge, UAT and prod handlers, which read through `issue-agent-handlers-shared.js`) | `issue_agent_handler_skip`, exit 3 |
  | `launch-cursor-agent.js` board Status write (`updateProjectStatus`) | throws `GraphqlUnavailableError` (Actions only) |

  Reads already on REST (blocked-by, review-thread age via `ccr`) still run in sessions. **Follow-up (option b, not scheduled):** move the Projects v2 and body-edit reads to an engine-side source, such as a snapshot the Actions tick publishes, so sessions can read them without GraphQL.
- **Idle Cloud Agent archive (manual workflow):** `.github/workflows/cursor-archive-idle-agents.yml` runs `node scripts/cursor_archive_idle_agents.js` with `--dry-run` (default) or `--apply` and required `--exclude-bc` (current run). The script lists `GET /v1/agents` (non-archived), loads each candidate with `GET /v1/agents/{id}` for repo filter, archives only **`IDLE`** AgathaTrack agents idle ≥ 24 h (override `--idle-hours`), using `lastMessageActivityAtMs` / `lastMessageActivityAt` when present else `updatedAt`. No cron until owner review after programme P4 dry-run evidence.
  **Ownership safeguards (#2905 P2).** The job has job-scoped `issues: read` (plus `contents: read`) and reads, with `GITHUB_TOKEN`, every page of open issues (PR rows dropped) and every page of each issue's comments. Activity is taken from message activity, then generic activity, then `updatedAt` (ISO or ms; newer valid value within a tier; no usable timestamp = skipped). Candidates whose agent id is a current owner are skipped (`skipped_owned`): engine records with `cursor_agent=`, a matching legacy `cursor-agent-run` marker, or a fresh unreleased ship lease with `cursor_agent=`. Every current engine owner is protected (not only the newest), using each record's last edit time; a `busy` issue keeps its newest owner protected even past the idle threshold. An active legacy run beside a current engine claim for a different run, or without an agent id, is **unresolved**. A pipeline config that cannot be loaded, or a malformed issue or comment row, makes the scan incomplete. Known Claude runs (`claude:` run ids, `runner=claude` leases, Claude pending launches) and stub fixtures are non-Cursor. A pending Cursor launch, an old engine record with no `cursor_agent`, an untyped fresh lease or a `busy` issue with no resolvable owner is **unresolved**.
  **Dry-run** never POSTs; the summary line reports `scanned`, `candidates`, `archived=0`, `skipped_ineligible`, `skipped_owned`, `unresolved` and `ownership=complete|INCOMPLETE` (an incomplete scan is flagged and is not an empty result). **Apply** refuses before the first POST (exit 3) when the ownership read is incomplete or anything is unresolved. Before each POST it re-reads ownership and re-fetches the agent; it skips agents that became owned or ineligible and stops the batch (exit 3) on an incomplete or unresolved refresh, reporting the writes already made. GitHub and Cursor are separate services, so the recheck narrows but does not close the race. **Limits:** sessions with no marker (manual or unmarked sessions) are outside the ownership view; review the dry-run output before any manual apply.

#### Idle archive dry-run record (#2906 P4)

| Field | Value |
|-------|--------|
| Date (UTC) | 2026-12-04 |
| Operator | `/ship-issue` cloud orchestrator (`pawpet-bot`) |
| Inputs | `apply=false`, `exclude_bc=bc-c31bf09b-50c9-4da6-ac13-fd5dd96a6e6b` |
| Apply | **No** — dry-run only |

**Dispatch attempts (pre-release):**

1. [Actions run 47269365975](https://github.com/AgathaTrack/AgathaTrack/actions/runs/47269365975) on default branch — failed: `cursor_archive_idle_agents.js` not on `main` until #2906 integration release merges.
2. [Actions run 47269483103](https://github.com/AgathaTrack/AgathaTrack/actions/runs/47269483103) on `cursor/issue-2906-gaps-integration-7a9a` — rejected: `automation` environment allows deployment from `main` only.

**Programme verification (integration `e2bf9d62`):** `node --test scripts/cursor_archive_idle_agents.test.js` covers dry-run (`archived=0`, candidate tab-lines). P3 CI governance run [47268636601](https://github.com/AgathaTrack/AgathaTrack/actions/runs/47268636601) exercised the script in the issue-pipeline v2 manifest.

<!-- dod:post-merge -->
**Owner step after #2906 release to `main`:** `workflow_dispatch` **Archive idle Cloud Agents** with `apply=false` and the current run’s `bc` in `exclude_bc`. Append one line: workflow run URL, `scanned=`, `candidates=`, `archived=0`, and 2–3 sample tab-separated agent lines from the log. Do not enable cron until that live dry-run is reviewed. Log the post-#2905 live dry-run here too (run URL, `scanned=`, `candidates=`, `skipped_*`, `unresolved=`, `ownership=`, `archived=0`) before any manual apply.
- **S1–S3 verification (2026-11-29, #2742, parent #2717):** on `main` at `36ff6987`, `scripts/issue_busy_watchdog.test.js`, `scripts/lib/pipeline_busy_activity.test.js` and `scripts/test/deploy_prod_sparse_checkout.test.js` pass (23/23), and `scripts/issue_pipeline_v2_apply.test.js` and `scripts/issue_pipeline_v2_acceptance.test.js` pass (83/83). The watchdog reads the legacy `cursor-agent-run` marker through `scripts/lib/pipeline_run_marker.js` (restored in #2726) alongside the v2 `v2:launch*` records, so the freshness rule above is current.
- **Board:** group the Pawpet board by `Stage`; make sure new issues and follow-ups are added to it (auto-add).
- **Project workflows:** turn off the built-in "Item closed" and "Pull request merged" workflows (they set Done and
  race the engine). "Auto-close issue" (Status Done closes the issue) agrees with the engine closing at Done and can stay on.

