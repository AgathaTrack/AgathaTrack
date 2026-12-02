---
title: Pr Review Cost Efficiency
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-02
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
3. **Design quality** — Smallest change; match patterns; no drive-by refactors.
4. **Better solution** — Adopt clearer/safer approach now if equal or less scope.
5. **Documentation** — `/canonical-docs sync` when behaviour changes (`.cursor/rules/documentation.mdc`).
6. **Verification** — `./scripts/pre-push-changed.sh` after adjustments.

Then: commit → push → create or update the PR.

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
  → babysit_pr_reviews.js gate --pr <url>   (exit 0) → pre-push.sh → merge
```

When Copilot is unavailable or posts no threads: proceed after self-review + CI green + review gate (§Copilot unavailable). Full procedure: autonomous-pr-policy §Automatic reviews.

---

## Agent-authored PRs (Copilot request + Cursor fallback)

The `copilot_code_review` ruleset requests Copilot **as the PR author**. Only the owner's personal account has a
Copilot licence, so PRs opened by `pawpet-bot` / `pawpet-claude` never get the automatic review. The org does not
buy a second licence.

`.github/workflows/pr-review-request.yml` (runner `scripts/pr_review_request.js`) handles these PRs:

| Step | Behaviour |
|------|-----------|
| Trigger | `pull-request-relay.yml` on `pull_request` (`opened` / `ready_for_review` / `reopened` → `main`, same-repo, non-draft, author `pawpet-bot` or `pawpet-claude`) re-dispatches `workflow_dispatch` on `main` (`pr-review-request.yml`); the handler re-fetches the PR via API. PR workflow YAML is never checked out on the relay path. |
| 1. Request Copilot | With `OWNER_COPILOT_REQUEST_TOKEN` (owner fine-grained PAT, Pull requests: read and write). A Copilot request the ruleset already made (as the unlicensed author) is withdrawn and replaced, so Copilot reviews on the owner's licence. No owner token → straight to step 3. |
| 2. Wait | Up to 8 min for `copilot_work_started` (issue events) or a Copilot review. The last check runs after the deadline: a PR closed or a Copilot start in the final interval stops the run. |
| 3. Fallback | Withdraw the Copilot request and launch a **review-only** Cursor agent (`composer-2.5`, bot identity) from the PR head with `workOnCurrentBranch: false`, so any stray change lands on a new agent branch, not the PR. It posts one `COMMENT` review with inline findings marked `<!-- cursor-pr-review -->`, and must not edit, push, approve or request changes (prompt rule; the bot token itself can push). |
| State | One `github-actions[bot]` comment with a `<!-- pr-review-request: … -->` marker (`requested` → `copilot` / `cursor-launched` / `unavailable`). `cursor-launched` records `launched_at` and `reviewer_login`. Markers from other authors are ignored. |

Babysit: `babysit_pr_reviews.js` reports the fallback as `reviewers.cursor`, waits for it (up to
`--fallback-timeout-min`, default 25) and labels its threads `cursor`. Only marked reviews by `reviewer_login`
submitted after `launched_at` count, so a quoted marker never completes the fallback. Once the marker is
`cursor-launched` or `unavailable`, a leftover Copilot request counts as superseded, not pending. `unavailable`
(no Cursor key, launch failed) sets `cursorUnavailable` → `wait` / `gate` exit `3` (§Copilot unavailable). Cursor
threads are triaged like Copilot threads. Repository variable `PR_REVIEW_FALLBACK` defaults to `on`; set it to `off`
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

Controls: this section (SSOT), `AGENTS.md` §Cursor model (cost), `.cursor/rules/pr-hygiene.mdc` pointer, **`scripts/lib/cursor_implementation_model.js`** on every automated `POST /v1/agents` (always sends an explicit model id; refuses `*-fast` ids from config or env; **pins `model.params: [{ id: "fast", value: "false" }]` for `composer-2.5`** so the Create-Agent API does not default to the fast billing variant), **`assertCursorLaunchServedNotFast`** in `launch-cursor-agent.js` and `execute-plan-launch.js` (poll until GET `originalModelName === composer-2.5`; reject fast; fail closed when absent and the POST did not pin `fast=false`; accept with log event `cursor_launch_model_verified_pin` when `composer-2.5` was pinned and GET never exposes metadata; cancel run + DELETE agent on fast or wrong-SKU refusal), **`scripts/check_cursor_fast_model_ban.js`** on pre-push (no `composer-2.5-fast` in tracked agent config), structured `cursor_launch_model` / `cursor_launch_model_verified` / `cursor_launch_model_verified_pin` log lines, and `scripts/cursor_launch_model_audit.js` (GET agent + run; `--fail-on-fast` exit `3` when API metadata shows the fast SKU; exit `2` when the API exposes no model field) to compare API metadata with the dashboard. Do not rely on the Cursor workspace default — set the Cloud Agent default model to **`composer-2.5`**, not fast. Separate cloud agent for babysit-only sessions. During execute-plan gate `0`, model mismatch alone is not a chat stop — autonomous-pr-policy §Execute-plan overrides.

Automated **implementation** launches (pipeline v2 `cursor-a`, execute-plan workers, dependabot batch) must not pass `composer-2.5-fast` or other fast-variant ids. Sending only `model.id: composer-2.5` without `fast=false` still bills as **`composer-2.5-fast`** on the usage dashboard (Cursor API default). The post-launch GET guard (#2778–#2796) catches mis-resolution when metadata exposes it; the **`fast=false` pin** is the primary cost fix. Escalate to Cursor support if a launch sends `fast=false` but usage still bills fast.

---

## Cost levers (summary)

| Lever | Effect |
|-------|--------|
| Pre-PR self-review | Fewer fix iterations after open |
| `composer-2.5` for babysit | Avoid thinking-model burn on triage/CI |
| Copilot once per PR (dashboard) | Automatic review off agent pool |
| Push batching | Fewer `ci.yml` runs (`AGENTS.md` §Autonomy and merging) |
| Pre-UAT cancel superseded runs | Stale E2E grids stop when `main` advances |

---

## Weekly usage report

Agent spend is measured from the Cursor usage export and the repo's PRs for the same window, so every later cost change
has a baseline. Tokens only: the export has no cost (every row says `Included`).

**Script:** `scripts/agent_usage_report.js` (logic in `scripts/lib/agent_usage_*.js`, facade `scripts/lib/agent_usage_report_lib.js`).
Tests: `scripts/lib/agent_usage_report_lib.test.js`, run by `./scripts/pre-push-changed.sh` (synthetic data only).

**Inputs**

| Input | Where it comes from |
|-------|---------------------|
| Usage CSV (required) | Export the usage events CSV from the Cursor dashboard for the 7-day window. Columns: Date, Cloud Agent ID, Automation ID, Kind, Model, Max Mode, Input (w/ Cache Write), Input (w/o Cache Write), Cache Read, Output Tokens, Total Tokens, Cost. Rows with an empty Cloud Agent ID are IDE/local. The file lists agent IDs: keep it out of git. |
| PRs (optional) | `--fetch-prs` runs `gh api` REST search for PRs created in the CSV's day range (`--from`/`--to` override it). Or `--prs <file.json>` with a saved search result. No `gh pr` and no GraphQL. |
| Previous report (optional) | The `--json` output of last week's run. Adds per-metric deltas (section 9). |

**Weekly run** (a human runs this; nothing is scheduled):

```bash
node scripts/agent_usage_report.js \
  --csv ~/reports/cursor-usage-2026-12-02.csv \
  --fetch-prs \
  --previous ~/reports/usage-2026-11-25.json \
  --out ~/reports/usage-2026-12-02.md
```

With `--out`, the JSON goes next to the Markdown (`usage-2026-12-02.json`). Keep it: it is next week's `--previous` input.
Without `--out`, Markdown goes to stdout and JSON is written only with `--json`.

**Sections:** Flags · 1 Totals (token shares and tokens per day) · 2 By model (fast-SKU hard flag; any other model is flagged) ·
3 By agent (median gap, cumulative share) · 4 Event size buckets (every event of 10M or more) · 5 Idle wakes (output under
1,000 tokens; timer pollers) · 6 Launch bursts (4 or more new agents within 15 minutes) · 7 Concurrency (distinct cloud agents per
UTC hour) · 8 Pull requests (outcomes, tokens per merged PR, categories, near-duplicate titles) · 9 Baseline (metrics table, deltas
with `--previous`) · Data notes.

**Heuristics:** timer pollers (10 or more idle wakes with a median gap of 25 to 35 minutes), launch bursts, PR categories (title
keywords) and near-duplicate titles (token Jaccard of 0.6 or more, after dropping `(#123)` and `Refs ...`). The report says so
where they appear. Treat them as leads, not verdicts.

**Baseline: 26 Nov to 2 Dec 2026** (one-off analysis of the 7-day export. Re-run the script on that CSV to confirm these figures):

| Metric | Value |
|--------|-------|
| Events | 775 |
| Tokens | 1,663,063,599 |
| Groups | 219: 218 cloud agents plus one empty-ID group |
| Tokens per day (M) | 11-26 239.5 · 11-27 221.0 · 11-28 76.4 · 11-29 292.2 · 11-30 293.2 · 12-01 481.6 · 12-02 59.1 |
| `composer-2.5-fast` | 111 events, 256.3M tokens (15.4%); none after 2026-11-30 00:24 UTC |
| Events of 10M or more | 22 events, 23.3% of tokens |
| Events of 1M or more | about 88% of tokens |
| Idle wakes (output under 1k) | 188 events, 59.4M tokens (3.6%) |
| Cache reads / output | about 83% / about 0.2% of tokens |
| PRs created | 223 (about 204 merged) |

Compare later weeks with this table and with `--previous`. Cache reads dominate tokens, so a week-on-week change in total
tokens or in the 10M-or-more share is the number to watch, not output tokens.

---

## GitHub Actions minutes (Linux runners)

Copilot credits and Actions minutes are separate meters. Levers: batch pushes, integration programmes, merge-lease, ≤4 open `cursor/**` PRs with full CI — autonomous-pr-policy § CI cost.

### Decision log

| ID | Decision | Status |
|----|----------|--------|
| AEC-D-001 | Oct 2026 Actions spike mainly `ci.yml` volume, not Copilot runners | Live |
| AEC-D-002 | Trim triggers, push batching, Pre-UAT cancel-in-progress, PR E2E max 2 legs | Live |
| AEC-D-003 | Babysit skills wait for Copilot before triage, re-check reviews after every push and gate merge on `babysit_pr_reviews.js gate` (PR #2017 merged 1 s before Copilot's 3 threads; `collect` also failed under the `repo`-only bot token) | Live |
| AEC-D-004 | Agent-authored PRs: request Copilot with the owner's token, fall back to a review-only `composer-2.5` Cursor agent when Copilot does not start within 8 min (§Agent-authored PRs). Cursor Bugbot rejected (separate subscription, no review-only fallback trigger) | Live |
| AEC-D-005 | Claude Code cloud sessions (GraphQL blocked by the session proxy) run the babysit scripts unchanged through `scripts/ccr-bin/gh`. It answers the review-thread query from the CCR `review_threads` route joined to REST review comments; `gh pr view` base/head (sync-base); and merge-preflight snapshot reads (`gh repo view` nameWithOwner, snapshot `gh pr view`, `gh pr list`) from REST. It fails closed when any comment is unaccounted for. Chosen over porting the scripts so the review-gate logic stays single-path (owner, 2026-11-22) | Live |
| AEC-D-006 | Automated Cursor launches always send an explicit implementation model id via `cursor_implementation_model.js`; fast-variant ids from env or config are refused. Proof-run evidence showed the dashboard could label `composer-2.5` requests as “Composer 2.5 fast”, so enforcement is on the request id and logging — post-launch SKU verification uses `cursor_launch_model_audit.js` | Live |
| AEC-D-007 | All agents (interactive and automated) must not use `composer-2.5-fast`; `AGENTS.md` §Cursor model (cost), `check_cursor_fast_model_ban.js`, and `cursor_launch_model_audit.js --fail-on-fast` | Live |
| AEC-D-008 | Post-launch guard must read Cursor `originalModelName` on GET `/v1/agents/{id}` (not only `model` / `modelName`); without it, API launches requesting `composer-2.5` still served fast while audits looked clean (2026-11-29) | Live |
| AEC-D-009 | Post-launch guard polls GET agent + run (≈24s default) because `originalModelName` is often absent on the first GET; a single immediate GET let fast API launches through after #2778 (#2778 merged 17:46 UTC; `bc-b1abb904` fast at 17:49) | Live |
| AEC-D-010 | Success requires GET `originalModelName === composer-2.5` (not `modelName` alone); on refusal cancel run + DELETE agent so `aat-relaunch-failed` orphans do not keep billing fast (`bc-5f1fc22f` @ 19:02 after #2782) | Live |
| AEC-D-011 | Create-Agent API defaults omitted `fast` to true for `composer-2.5`; POST must send `model.params: [{ id: "fast", value: "false" }]` or usage bills `composer-2.5-fast` while GET metadata can still look like non-fast (Cursor forum 2026-06) | Live |
| AEC-D-012 | After AEC-D-011, fail-closed GET when `originalModelName` never appeared aborted every pipeline v2 Cursor doorbell (`doorbell-failed:cursor-a`, issue #2478). Pin fallback accepts only when both GETs succeeded, POST/GET expose no fast hints, every non-empty model hint equals `composer-2.5`, and `originalModelName` never appeared after polling; refuse wrong SKU, failed GETs, and fast metadata | Live |
| AEC-D-013 | `execute-plan-scope.yml` runs on `pull_request` + `pull_request_review` (not `pull_request_target`) so forbidden-path gating and owner-ack re-runs survive GitHub's 2026-12-02 public-repo block. Runner still checks out trusted `main`; owner **APPROVING** review remains the ack path. Same-repo integrity relies on Guard-rail CODEOWNERS ruleset on `.github/` ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478) Phase 3) — agents must not weaken scope workflow YAML without owner review | Live |
| AEC-D-014 | Weekly usage report is tokens-only, run by a human from the Cursor usage CSV plus PRs; no scheduled workflow. Heuristics are labelled in the output. Baseline table: §Weekly usage report | Live |

---

## Copilot unavailable

1. Do not request Copilot reviewer without credits.
2. Self-review + CI + `./scripts/pre-push.sh` before merge to `main`.
3. `wait --pr` exits `3` (Copilot still pending at the timeout) or Copilot absent — triage any existing threads; `gate --pr` must exit `0`, or `3` with nothing unresolved, before merge.
4. Optional PR comment: Copilot unavailable; CI + pre-push only.

---

## Related

[autonomous-pr-policy.md](./autonomous-pr-policy.md) · [atomic-pr-policy.md](./atomic-pr-policy.md)
