---
title: Pr Review Cost Efficiency
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-31
tags: [agent-efficiency, policy, actions-cost]
---
# PR review & cost efficiency

**Homes:** pre-PR self-review · Copilot triage · **Cloud Agent model policy** · Actions cost levers.

| Topic | Also see |
|-------|----------|
| Babysit+ workflow | `.cursor/skills/babysit-plus/SKILL.md` |
| Triage / merge gates | [autonomous-pr-policy.md](./autonomous-pr-policy.md) |
| Always-on rule | `.cursor/rules/pr-hygiene.mdc` |

**Cursor Bugbot:** Retired for this repo (user decision). Do not configure, wait on, or document active Bugbot flows.

---

## Pre-PR critical self-review (mandatory)

Before the first push that opens a PR and before any behavior-changing PR update:

1. **Correctness & impact** — Happy paths, edge cases, error handling, regressions.
2. **Risks** — Security, data integrity, migrations, API contracts, concurrency.
3. **Changed-contract evidence** (behaviour-changing diffs only) — Name **one** highest-risk changed contract, shared helper surface, or existing caller your diff touches. State a plausible failure mode (regression, caller break, or silent wrong behaviour). Run or cite a **focused** check against a real caller, fixture, test, or minimal repro — prefer an existing test before adding one. Record the result and where it ran (local command, suite name, or CI job). For docs-only or mechanical diffs, one sentence under §PR verification is enough (e.g. “Docs-only — no runtime contract change”).
4. **Design quality** — Smallest change; match patterns; no drive-by refactors.
5. **Better solution** — Adopt clearer/safer approach now if equal or less scope.
6. **Documentation** — `/canonical-docs sync` when behaviour changes (`.cursor/rules/documentation.mdc`).
7. **Verification** — `./scripts/pre-push-changed.sh` after adjustments.

Then: commit → push → create or update the PR.

### PR verification (test plan row)

In the PR body **Verification** / test-plan section, add **one compact bullet** for changed-contract evidence when the diff is behaviour-changing. Distinguish:

- **Local** — command you ran and pass/fail.
- **Expected CI** — which job or project should cover it (e.g. `ci-canary`, governance manifest).
- **Observed CI** — link or note after push (fill on PR update if not green yet).

Example: `` `enableFlutterAccessibility` on `about:blank` → returns without navigation → `ci-canary` spec passed locally; expect `ci-e2e-canary` on PR. ``

If you cannot run or observe evidence before open, say what remains unverified and use autonomous-pr-policy escalation instead of guessing.

On **behaviour-changing PR updates**, refresh this bullet when the relevant contract, test, or result changed. Babysit-family invocations on an already-open PR must **read** this row on entry and **update** it when pushing a behaviour-changing fix (same checklist steps 1–7).

---

## Review stack

```
Implementation
  → pre-PR critical self-review (mandatory)
  → open PR / mark ready

Copilot PR review (when enabled) → triage when threads exist

Babysit+ (composer-2.5 for babysit steps — see below)
  → babysit_pr_reviews.js wait --pr <url>   (Copilot done → triage every thread)
  → fix + pre-push-changed.sh → reply + resolve threads → push → wait again → CI
  → babysit_pr_reviews.js gate --pr <url>   (exit 0) + CI green on the PR head → merge
```

When Copilot is unavailable or posts no threads: proceed after self-review + CI green + review gate (§Copilot unavailable). Full procedure: autonomous-pr-policy §Automatic reviews.

---

## Agent-authored PRs (Copilot request)

The `copilot_code_review` ruleset requests Copilot **as the PR author**. Only the owner's personal account has a
Copilot licence, so PRs opened by `pawpet-bot` / `pawpet-claude` never get the automatic review. The org does not
buy a second licence.

`.github/workflows/pr-review-request.yml` (runner `scripts/pr_review_request.js`) handles these PRs:

| Step | Behaviour |
|------|-----------|
| Trigger | `pull-request-relay.yml` on `pull_request` (`opened` / `ready_for_review` / `reopened` / `synchronize`, and `edited` when the base branch changed → `main`, same-repo, non-draft, author `pawpet-bot` or `pawpet-claude`) re-dispatches `workflow_dispatch` on `main` (`pr-review-request.yml`); the handler re-fetches the PR via API. The review-request relay is **exempt** from the moved-head skip (recovery beats superseded `opened` events, #3032). `babysit_pr_reviews.js gate` / `wait` may dispatch the same workflow once when the primary lifecycle is missing on an eligible PR. PR workflow YAML is never checked out on the relay path. |
| 1. Request Copilot | With `OWNER_COPILOT_REQUEST_TOKEN` (owner fine-grained PAT, Pull requests: read and write). A Copilot request the ruleset already made (as the unlicensed author) is withdrawn and replaced, so Copilot reviews on the owner's licence. No owner token, or a refused request → `unavailable` with a configuration reason, which blocks merge (exit `7`) and is retried on the next run. |
| Withdraw other requests | On every run and poll, a pending request for anyone but Copilot is withdrawn when an agent account (`pawpet-bot`, `pawpet-claude`) made it, because it reads as a required approval (AEC-D-020). A request made by a person is kept. Best effort: a failure is logged and never blocks merge. A request added after the runner has finished stays until the next push. PRs into integration branches are not covered. |
| 2. Wait | Up to 8 min for `copilot_work_started` (issue events) or a Copilot review. The last check runs after the deadline: a PR closed or a Copilot start in the final interval stops the run. |
| 3. Not started | Withdraw the Copilot request and record `unavailable` (`primary_providers_unavailable`). No other reviewer is launched. |
| State | One `github-actions[bot]` comment with a `<!-- pr-review-request: … -->` marker (`requested` → `copilot` / `unavailable`). Per PR, not per head SHA: no cancel-and-re-request while `requested`. Configuration failures (`missing_owner_copilot_token`, `copilot_request_failed`) block merge (babysit exit `7`); `primary_providers_unavailable` uses the exception path (exit `3`). Markers from other authors are ignored. Old `cursor-launch-intent` / `cursor-launched` markers: a Cursor review that already finished still counts, otherwise Copilot is requested again. |

Babysit: `babysit_pr_reviews.js` waits for the open request (up to `--fallback-timeout-min`, default 25). Once the
marker is `unavailable`, a leftover Copilot request counts as superseded, not pending → `wait` / `gate` exit `3`
(§Copilot unavailable). Repository variable `PR_REVIEW_FALLBACK` defaults to `on`; set it to `off`
to disable the workflow. Human-authored PRs keep the ruleset path.

---

## Cloud Agent model policy

Usage data showed thinking models on babysit-scale work burn disproportionate tokens. **Babysitting stays on Composer 2.5.**

**Banned:** `composer-2.5-fast` and any Composer 2.5 “fast” SKU — for **all** repo agent work (Cloud UI sessions, babysit, workers, pipeline, and `POST /v1/agents`). The fast variant burns credits disproportionately; there is no repo-approved use case.

| Work | Model |
|------|--------|
| Feature implementation, refactors, execute-plan workers | `composer-2.5` default |
| Deep architecture / ambiguous product trade-offs | Thinking models **only when explicitly needed**; switch back after |
| `/babysit`, `/babysit-plus`, `/babysit-uat`, triage, CI loop, merge | **`composer-2.5` only** |

Controls: this section (SSOT), `AGENTS.md` §Cursor model (cost), `.cursor/rules/pr-hygiene.mdc` pointer, **`scripts/lib/cursor_implementation_model.js`** on every automated `POST /v1/agents` (always sends an explicit model id; refuses `*-fast` ids from config or env; **pins `model.params: [{ id: "fast", value: "false" }]` for `composer-2.5`** so the Create-Agent API does not default to the fast billing variant), **`assertCursorLaunchServedNotFast`** in `launch-cursor-agent.js` and `execute-plan-launch.js` (poll until GET `originalModelName === composer-2.5`; reject fast; fail closed when absent and the POST did not pin `fast=false`; accept with log event `cursor_launch_model_verified_pin` when `composer-2.5` was pinned and GET never exposes metadata; skip the GET poll for a non-Composer model such as `cursor-b` `grok-4.7-medium` (log event `cursor_launch_model_verify_skipped`, AEC-D-016; fast ids and fast POST responses are still refused); cancel run + DELETE agent on fast or wrong-SKU refusal), **`scripts/check_cursor_fast_model_ban.js`** on pre-push (no `composer-2.5-fast` in tracked agent config), structured `cursor_launch_model` / `cursor_launch_model_verified` / `cursor_launch_model_verified_pin` log lines, and `scripts/cursor_launch_model_audit.js` (GET agent + run; `--fail-on-fast` exit `3` when API metadata shows the fast SKU; exit `2` when the API exposes no model field) to compare API metadata with the dashboard. Do not rely on the Cursor workspace default — set the Cloud Agent default model to **`composer-2.5`**, not fast. Separate cloud agent for babysit-only sessions. During execute-plan gate `0`, model mismatch alone is not a chat stop — autonomous-pr-policy §Execute-plan overrides.

Automated **implementation** launches (pipeline v2 `cursor-a`, execute-plan workers, dependabot batch) must not pass `composer-2.5-fast` or other fast-variant ids. Sending only `model.id: composer-2.5` without `fast=false` still bills as **`composer-2.5-fast`** on the usage dashboard (Cursor API default). The post-launch GET guard (#2778–#2796) catches mis-resolution when metadata exposes it; the **`fast=false` pin** is the primary cost fix. Escalate to Cursor support if a launch sends `fast=false` but usage still bills fast.

---

## Actions wait pilot

Set the repo Actions variable `PIPELINE_BABYSIT_WAIT_PR` to the number of one ready, engine-owned `Method: PR` Cursor delivery. The worker arms `Pipeline Babysit Wait` for the current full head SHA and parks its own subscriptions after GitHub confirms the run ID. The workflow checks the live PR, issue stage and worker authority from `main`. Pending checks and reviews only use Actions reads. A triage-ready finding, red check, or green CI with completed review can resume the same worker. An engine-authored receipt prevents duplicate delivery for the same head and evidence. A failed or ambiguous Cursor follow-up stays reserved for diagnosis instead of retrying automatically.

The worker still applies the existing review, merge lease, final SHA recheck, squash merge and closeout. A moved head, unavailable worker, or a 45-minute timeout uses the ordinary delivery recovery path. Check the Actions result before manually resuming a pilot run. Unset the variable to disable new pilot waits.

## Session lifetime (#2905)

One table for when a Cloud Agent session ends. Token counts are advisory; exit decisions use checkpoints the runner can observe. Cursor and Claude wrappers follow the same rows.

| Entry point | Milestone and exit evidence | Next owner | Wake / lease action |
|-------------|-----------------------------|------------|---------------------|
| Engine-launched delivery worker (incl. light-plan) | Merge done, delivery DoD ticked, `finish-work --pr <merged PR>` run; signed `done complete` verdict last where the runner requires it | Engine | None to keep; exit after recording completion |
| Engine-owned `/ship-issue` coordinator, `Method: PR` or `light-plan` | **In progress**, no hold, current engine delivery worker confirmed by `issue_pipeline_v2_ship_status.js` | Delivery worker, with engine reconciliation and recovery | Retire the ship lease with the run ID on its existing comment. Cancel coordinator watches and timers and exit |
| Engine-owned `/delivery-issue` or `/ship-issue` (v2 on, issue in scope) | **In Main** or later: record issue, delivered PR, merge SHA, observed Stage, engine ownership | Engine (acceptance, remediation, release, Done-label cleanup) | Cancel own watches and timers; retire own ship lease (`next=released`); exit. On entry in those stages check Stage before claiming work or refreshing a lease; a wake whose lease is released/superseded/unknown exits |
| Orchestration waiting for reconciliation | After `finish-work`: rely on the engine wake and scheduled sweep. If the next reconciliation leaves the issue In progress, record the missing fact or hold and its owner | Engine / named owner | No new recurring monitor; keep the timeout handoff while an open PR still needs a driver |
| Legacy (v2 off or issue out of scope) | Existing D4 monitor rows until Done | Orchestrator | Existing 6 h heartbeat; pre–In Main lease unchanged |
| Standalone `babysit` | Merge-ready | Human | End at merge-ready |
| Standalone `babysit-plus` | Authorized merge and close-out complete | — | End after close-out |
| Standalone `babysit-uat` | Post-merge UAT watch finished | — | Keeps its required post-merge watch |
| Babysit family, work remains | Rotate only at a resumable checkpoint: durable record of PR, head SHA, outstanding checks/reviews, next action, and a confirmed driver or the engine fallback | Named driver / engine fallback | A timer or pending CI alone is a continuation signal, not an exit |
| Actions wait pilot | Workflow run ID confirmed for the current PR head | Same delivery worker on an actionable result | Cancel overlapping subscriptions for that PR and park the turn |

Wire: PIPE-V2-D-SHIP-004 (amended). Lease grammar and retirement: `github-issue-workflow-behaviour.md` §Ship lease. Manual idle archive: `github-issue-workflow-operations.md`.

---

## Cost levers (summary)

| Lever | Effect |
|-------|--------|
| Pre-PR self-review | Fewer fix iterations after open |
| `composer-2.5` for babysit | Avoid thinking-model burn on triage/CI |
| Copilot once per PR (dashboard) | Automatic review off agent pool |
| Push batching | Fewer `ci.yml` runs (`AGENTS.md` §Autonomy and merging) |
| Pre-UAT coalescing (AEC-D-017) | A merge burst queues one pending E2E grid, not one per merge |

---

## Weekly usage report

Agent spend is measured from the Cursor usage export and the repo's PRs over **one reporting window**, so every later cost
change has a baseline. Tokens only: the export has no cost (every row says `Included`). A human runs it; nothing is scheduled.

**Script:** `scripts/agent_usage_report.js` (logic in `scripts/lib/agent_usage_*.js`, entry point `scripts/lib/agent_usage_report_lib.js`).
Tests: `scripts/lib/agent_usage_report_lib.test.js` and `agent_usage_report_window.test.js`, run by `./scripts/pre-push-changed.sh`
(synthetic data in `scripts/test/fixtures/agent-usage/`).

**Commands**

```bash
# CSV only; Markdown to stdout. Window inferred from the CSV and labelled so.
node scripts/agent_usage_report.js --csv usage.csv

# Weekly run: explicit window, PRs fetched with your gh login, comparison with last week
node scripts/agent_usage_report.js --csv usage.csv --from 2026-12-03 --to 2026-12-09 \
  --fetch-prs --previous ~/reports/usage-2026-11-26.json --out ~/reports/usage-2026-12-03.md

# Offline PRs from a saved file (contract below)
node scripts/agent_usage_report.js --csv usage.csv --from 2026-12-03 --to 2026-12-09 --prs prs.json
```

With `--out`, the JSON goes next to the Markdown (or to `--json`); keep it as next week's `--previous`. Without `--out`,
Markdown goes to stdout and JSON only with `--json`. The CSV lists agent IDs: keep exports and reports local, and record only
aggregates in PRs and issues.

**Window (UTC).** `--from` and `--to` are inclusive UTC calendar days, must be given together, must be real dates and
`from <= to`. They apply to both sources: usage events are restricted to the window, and the daily table has a row for every
day in it, including zero-usage days, whatever the CSV row order. Without them the window is the CSV's first to last UTC day
and is labelled **inferred**. The operator must supply a complete export for the selected dates; the script cannot detect a
partial one. If no event falls in the window the report says so, writes no JSON baseline and exits 0.

**PR definitions.** *Opened* = `createdAt` in the window. *Merged* = `mergedAt` in the window, including PRs opened earlier;
a merge after the window is not counted, so a later merge never changes an earlier window. *Tokens per merged PR* = window
usage tokens / window merges, repository-wide (not attributed per PR); `n/a` without PR data or with zero merges.
Opened and merged category counts use their own event dates; near-duplicate titles use the opened set. Categories (title
keywords) and near-duplicates (token Jaccard of 0.6 or more after dropping `(#123)` and `Refs ...`) are heuristics.

**PR input.** `--fetch-prs` runs two paginated `gh api -X GET search/issues` queries, `is:pr created:FROM..TO` and
`is:pr is:merged merged:FROM..TO` (100 per page). Search items already carry `pull_request.merged_at` (a timestamp, or null
when unmerged), so there are no per-PR requests. Every page must carry `items` and a valid `total_count`; the first page's
total governs its search, and a total that changes between pages fails the run (rerun the report). Coverage counts **distinct
PR numbers**, not rows. Paging continues through a full page that only repeats PRs, and the run fails if distinct PRs fall
short of the total or exceed it. Repeated rows are reported as `duplicateRows` per search. Rows are kept for validation, so a
PR repeated with different creation or merge dates still fails, even when it is listed in both groups. The run also fails, with the reason, on `incomplete_results: true`, on a
page without `items` or `total_count`, and when the total exceeds GitHub's 1,000-result search cap (shorten the window).
`--prs file.json` takes either a bare list (array, or `{ "items": [...] }`) of every PR opened or merged in the window, or
`{ "opened": <list>, "merged": <list> }` for the two searches. Each list may be a bare array or `{ "items": [...] }`, with or
without `total_count`; without one, the operator supplies the complete list. A `total_count` must be a non-negative integer
equal to the list's distinct PR count. Items are search items or flat `{ number, title, state, createdAt, mergedAt }`.
`mergedAt` must be present: a timestamp, or an explicit `null` for an unmerged PR. A missing merge field, a missing created
date, a mismatched `total_count` or `incomplete_results: true` is rejected. In the two-group form, every PR in `opened` must
have been created in the window and every PR in `merged` must have been merged in it; a PR outside the window is rejected
rather than dropped, since the search that produced it should not have returned it. A single list may hold PRs outside the
window, which are filtered out.

**Comparison.** The JSON records `window` (`from`, `to`, `provenance`), `schema`, `metricsVersion` and, for PR data,
`pullRequests.coverageVersion` (currently 2). `--previous` shows numeric deltas only when both reports share schema and metric
version, both windows are explicit, equal in length and non-overlapping. Otherwise section 9 lists why it is unavailable
(legacy file, different metric version, inferred or mismatched or overlapping windows). Reports from before this schema (v1)
are legacy and never compared.

PR figures (PRs opened, merged and closed unmerged, tokens per merged PR, near-duplicate pairs) need a previous baseline with
`coverageVersion` 2 or later. When it is missing, or the previous baseline has no PR data, the usage deltas are still shown,
and section 9 says under **PR figures not compared** why the PR deltas are blank.

**Baselines written before the coverage fix (#2904).** Earlier builds counted raw rows, so a repeated PR could hide a missing
merged PR. The merge count was then too low, and tokens per merged PR were overstated. Opened counts could be affected the same
way. The metric version is unchanged because the formula is unchanged, but such baselines carry no `coverageVersion` and are
handled as above. Regenerate them with the current script (`--fetch-prs` or the complete `--prs` input) to get PR deltas.

**Sections:** Flags · 1 Totals and daily totals · 2 By model (any non-`composer-2.5` model is flagged; `*-fast` is a hard flag) ·
3 By agent (including the empty-ID group) · 4 Event size buckets (events of 10M tokens or more listed) · 5 Idle wakes
(output under 1,000 tokens; timer pollers) · 6 Launch bursts · 7 Concurrency · 8 Pull requests · 9 Baseline · Data notes.
Operational heuristics and their thresholds: timer pollers = 10 or more idle wakes by one agent with a median gap of 25 to 35
minutes; launch burst = 4 or more new agents within 15 minutes; concurrency = distinct cloud agents per UTC hour, over every hour of the window (quiet hours count as zero).

**Reproducing the historical baseline (26 Nov to 2 Dec 2026).** Re-run on that export with
`--from 2026-11-26 --to 2026-12-02 --fetch-prs` and compare it with the reference below. The PR figures are recomputed with the
definitions above, so the earlier "223 created" count (created-date only) is not a comparison target. The original export was
not available when this was written, so these one-off figures remain **unverified** by replay.

| Metric | Reference value |
|--------|-----------------|
| Events | 775 |
| Tokens | 1,663,063,599 |
| Groups | 219: 218 cloud agents plus one empty-ID group |
| `composer-2.5-fast` | 111 events, about 256.3M tokens, none after 2026-11-30 00:24 UTC |

---

## GitHub Actions minutes (Linux runners)

Copilot credits and Actions minutes are separate meters. Levers: batch pushes, integration programmes, merge-lease, ≤4 open `cursor/**` PRs with full CI — autonomous-pr-policy § CI cost.

### Decision log

| ID | Decision | Status |
|----|----------|--------|
| AEC-D-001 | Oct 2026 Actions spike mainly `ci.yml` volume, not Copilot runners | Live |
| AEC-D-002 | Trim triggers, push batching, Pre-UAT cancel-in-progress, PR E2E max 2 legs | Live (Pre-UAT cancel part superseded by AEC-D-017) |
| AEC-D-003 | Babysit skills wait for Copilot before triage, re-check reviews after every push and gate merge on `babysit_pr_reviews.js gate` (PR #2017 merged 1 s before Copilot's 3 threads; `collect` also failed under the `repo`-only bot token) | Live |
| AEC-D-004 | Agent-authored PRs: request Copilot with the owner's token, fall back to a review-only `composer-2.5` Cursor agent when Copilot does not start within 8 min (§Agent-authored PRs). Cursor Bugbot rejected (separate subscription, no review-only fallback trigger) | Live |
| AEC-D-005 | Claude Code cloud sessions (GraphQL blocked by the session proxy) run the babysit scripts on REST. Sync-base, merge-preflight and PR snapshots read `gh api` REST directly (`scripts/lib/babysit_rest_snapshot_lib.js`). Review threads try GraphQL first and use the CCR `review_threads` route, joined to REST review comments, only when GraphQL is refused. It fails closed when any comment is unaccounted for. Supersedes the earlier `scripts/ccr-bin/gh` shim route for these scripts (the shim is kept for other callers). Review-gate logic stays single-path. (owner, 2026-11-22; scripts changed 2026-12-16) | Live |
| AEC-D-006 | Automated Cursor launches always send an explicit implementation model id via `cursor_implementation_model.js`; fast-variant ids from env or config are refused. Proof-run evidence showed the dashboard could label `composer-2.5` requests as “Composer 2.5 fast”, so enforcement is on the request id and logging — post-launch SKU verification uses `cursor_launch_model_audit.js` | Live |
| AEC-D-007 | All agents (interactive and automated) must not use `composer-2.5-fast`; `AGENTS.md` §Cursor model (cost), `check_cursor_fast_model_ban.js`, and `cursor_launch_model_audit.js --fail-on-fast` | Live |
| AEC-D-008 | Post-launch guard must read Cursor `originalModelName` on GET `/v1/agents/{id}` (not only `model` / `modelName`); without it, API launches requesting `composer-2.5` still served fast while audits looked clean (2026-11-29) | Live |
| AEC-D-009 | Post-launch guard polls GET agent + run (≈24s default) because `originalModelName` is often absent on the first GET; a single immediate GET let fast API launches through after #2778 (#2778 merged 17:46 UTC; `bc-b1abb904` fast at 17:49) | Live |
| AEC-D-010 | Success requires GET `originalModelName === composer-2.5` (not `modelName` alone); on refusal cancel run + DELETE agent so `aat-relaunch-failed` orphans do not keep billing fast (`bc-5f1fc22f` @ 19:02 after #2782) | Live |
| AEC-D-011 | Create-Agent API defaults omitted `fast` to true for `composer-2.5`; POST must send `model.params: [{ id: "fast", value: "false" }]` or usage bills `composer-2.5-fast` while GET metadata can still look like non-fast (Cursor forum 2026-06) | Live |
| AEC-D-012 | After AEC-D-011, fail-closed GET when `originalModelName` never appeared aborted every pipeline v2 Cursor doorbell (`doorbell-failed:cursor-a`, issue #2478). Pin fallback accepts only when both GETs succeeded, POST/GET expose no fast hints, every non-empty model hint equals `composer-2.5`, and `originalModelName` never appeared after polling; refuse wrong SKU, failed GETs, and fast metadata | Live |
| AEC-D-013 | `execute-plan-scope.yml` runs on `pull_request` + `pull_request_review` (not `pull_request_target`) so forbidden-path gating and owner-ack re-runs survive GitHub's 2026-12-02 public-repo block. Runner still checks out trusted `main`; owner **APPROVING** review remains the ack path. Same-repo integrity relies on Guard-rail CODEOWNERS ruleset on `.github/` ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478) Phase 3) — agents must not weaken scope workflow YAML without owner review | Live |
| AEC-D-014 | Weekly usage report is tokens-only, run by a human from the Cursor usage CSV plus PRs; no scheduled workflow. One inclusive UTC window applies to usage and PRs; opened by `createdAt`, merged by `mergedAt`; comparisons only across explicit equal-length non-overlapping windows. Heuristics are labelled. Guide: §Weekly usage report | Live |
| AEC-D-015 | Copilot quiescence: for 3 min after the latest submitted Copilot review, `babysit_pr_reviews.js gate` exit `6` blocks merge while triage remains allowed; distinct from exit `3` (unavailable) and polled by `universal_babysit.sh` at merge time (#2017 race) | Live |
| AEC-D-017 | Pre-UAT E2E (`pre-uat-e2e.yml`) uses `cancel-in-progress: false`: one running plus one pending run, the pending run tests `origin/main` HEAD when it starts, so a merge burst ends on a green run for the latest head (Fred, 2026-12-15). A superseded run stays red and is not promoted (this part superseded by AEC-D-019). Promotion manifest records `covered_pr_numbers` since the previous green Pre-UAT head. Supersedes the cancel part of AEC-D-002 | Live |
| AEC-D-016 | The post-launch GET guard is Composer-fast billing specific. A launch that explicitly requests a non-Composer model (`cursor-b` `grok-4.7-medium`) skips the GET poll and logs `cursor_launch_model_verify_skipped`: the Cursor GET responses expose no model fields, so the check could never succeed and every `cursor-b` acceptance launch failed (`#3021` 2026-12-15, `#2887` 2026-12-10, none successful since 2026-11-29). The explicit `*-fast` id ban and the POST-response fast refusal still apply to every model; Composer launches keep the full poll and pin fallback (AEC-D-008..012) | Live |
| AEC-D-018 | Copilot and Codex are the only reviewers any PR needs (owner request, 2026-12-26). Removed: owner approval for sensitive paths (CI-GATE-D-023), `CODEOWNERS`, the Cursor fallback for Copilot, and the Claude fallback for Codex (SECONDARY-CODE-REVIEW-D-026). Supersedes the owner-ack part of AEC-D-013 | Live |
| AEC-D-019 | A green Pre-UAT run promotes the commit it tested even when `main` moved on during the run, provided the commit is on `main` and no `uat-*` tag sits on a later one (owner request, 2026-12-26). Replaces the "latest `main` HEAD only" throttle. Rule and guards: [uat-deploy-tiers.md](../e2e/uat-deploy-tiers.md) §Pipeline overview | Live |
| AEC-D-020 | The PR review runner withdraws reviewer requests that agent accounts make for anyone but Copilot (owner request, 2026-12-31). Cursor sessions requested the owner seconds after opening a PR, and [#3379](https://github.com/AgathaTrack/AgathaTrack/pull/3379) then sat ready for about 26 hours although AEC-D-018 needs no approval. The requests come from the Cursor session, not from this repository, so the runner removes them after the fact | Live |

---

## Copilot unavailable

No other reviewer stands in for Copilot. Where the Codex review is required it stays required.

1. Do not request Copilot reviewer without credits.
2. Self-review + CI green on the PR head before merge to `main`; release or merge-gate tooling PRs also `ci-full`. Local pre-push is advisory ([autonomous-pr-policy.md](./autonomous-pr-policy.md) §Merge gates).
3. `wait --pr` exits `3` (Copilot still pending at the timeout) or Copilot absent — triage any existing threads; `gate --pr` must exit `0`, or `3` with nothing unresolved, before merge.
4. Optional PR comment: Copilot unavailable; self-review + CI only.

---

## Related

[autonomous-pr-policy.md](./autonomous-pr-policy.md) · [atomic-pr-policy.md](./atomic-pr-policy.md)
