---
title: Pr Review Cost Efficiency
owner: Documentation Team
audience: both
status: active
last_updated: 2026-11-30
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

### Cloud Agent session lifetime

**Why.** A 7-day usage export for this repo (26 Nov to 2 Dec 2026) showed **1.66B tokens across 219 Cloud Agents**. Cache reads were **83%** of tokens; output was about **0.2%**. Turns with 1M+ tokens of context held **88%** of the total, and **22 events of 10M+ tokens** held **23%**. Idle wakes (under 1k output tokens) were **3.6%** (about 60M tokens). One ship agent (`bc-daefbb82`, #2834) woke every 30 minutes at 245–270k tokens per wake: 72 such wakes come to about 18–19M tokens over the week. That is a large amount for one agent but a small share of the week, so idle polling is **not** the main cost. The main cost is how much context each turn replays. A session resumed after a long gap re-pays to rebuild that context. This section therefore keeps sessions short on observable milestones and archives finished agents. It does not claim that archiving alone fixes the spend.

**One place for the numbers.** Skills link here and do not repeat them.

| Trigger (what the agent can observe) | Threshold | Action |
|--------------------------------------|-----------|--------|
| **PR merged** | The PR the agent was driving is squash-merged, and no `finish-work` or DoD step is left | Hand off on the issue, then archive. A new agent handles any follow-up. |
| **Second PR** | The agent opens a second PR in the same session | Hand the second PR to a new agent. Each PR gets one driver session. |
| **CI cycles watched** | **N = 3** CI runs on the PR's head SHAs (first run, after one triage fix, after a second fix) | Hand off on the PR and the issue (latest CI result, open threads, next step), then start a new agent. **Why 3:** a first pass plus two fixes covers normal triage. After that the transcript is long, and a fresh agent with the PR body and the latest CI log costs less than replaying the whole session. |
| **Session age** | **X = 12 hours** since the agent's first turn, with work still open | Hand off as above. **Why 12 h:** one PR's CI and review normally finish inside a working day. The export showed babysit agents open for days on 30-minute wakes. |
| **Monitor-only exit** | `finish-work` recorded and the issue is **In Main** | Post the handoff comment, cancel subscriptions and timers, then **archive** the agent. The engine owns AAT, In UAT and Done (`.cursor/skills/delivery-issue/SKILL.md` §Post-finish-work). |
| **Idle archive (sweep)** | Idle **≥ 24 hours** (`stalledInactivityHours` in `.github/pipeline-agents.json`), status not RUNNING, not the launch agent of a `busy` issue, activity timestamp present | Run `scripts/cursor_archive_idle_agents.js`. Dry run by default. Manual workflow only (`.github/workflows/cursor-archive-idle-agents.yml`). |

**Status of these rules.** Only the idle-archive sweep is enforced by code (AEC-D-016). The other triggers are skill rules that agents follow. They are not checked by a script.

**Wait choice.** While waiting on CI or review, prefer `subscribe_github_ci` / `subscribe_github_pr` on the linked PR. Use a timer only as a backstop.

Programme skills (`delivery-issue`, `light-plan`, `babysit-plus`, `ship-issue`) link to this table. Helper and operator steps: `docs/engineering/cursor-cloud-environment.md` §Archive idle Cloud Agents.

---

## Cost levers (summary)

| Lever | Effect |
|-------|--------|
| Pre-PR self-review | Fewer fix iterations after open |
| `composer-2.5` for babysit | Avoid thinking-model burn on triage/CI |
| Copilot once per PR (dashboard) | Automatic review off agent pool |
| Push batching | Fewer `ci.yml` runs (`AGENTS.md` §Autonomy and merging) |
| Pre-UAT cancel superseded runs | Stale E2E grids stop when `main` advances |
| Session rotation on observable milestones | Keeps replayed context small (§Cloud Agent session lifetime) |
| Archive idle Cloud Agents | Stop timer/subscription billing on finished programmes |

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
| AEC-D-014 | Agents hand off to a **new** Cloud Agent at the §Cloud Agent session lifetime triggers (PR merged, second PR, N = 3 CI cycles, X = 12 h) instead of extending the same bc id. Replaces the earlier "≥ 5M tokens" trigger, which an agent cannot observe | Planned (2026-12-02) |
| AEC-D-015 | When delivery reaches **In Main**, the delivery agent posts a handoff, cancels subscriptions and timers, and **archives** itself. The engine owns AAT, In UAT and Done; it launches fresh agents when it needs one. Supersedes the monitor-until-Done rule in PIPE-V2-D-SHIP-004 | Planned (2026-12-02) |
| AEC-D-016 | `scripts/cursor_archive_idle_agents.js` is dry-run unless `--apply`. It archives only agents idle ≥ `--idle-hours` (default 24) with a known activity timestamp, never RUNNING, never the excluded agent, and never a launch agent of a `busy` issue. `--apply` is refused when the busy check cannot run or a busy issue names no agent. The workflow is manual only | Live (2026-12-02) |

---

## Copilot unavailable

1. Do not request Copilot reviewer without credits.
2. Self-review + CI + `./scripts/pre-push.sh` before merge to `main`.
3. `wait --pr` exits `3` (Copilot still pending at the timeout) or Copilot absent — triage any existing threads; `gate --pr` must exit `0`, or `3` with nothing unresolved, before merge.
4. Optional PR comment: Copilot unavailable; CI + pre-push only.

---

## Related

[autonomous-pr-policy.md](./autonomous-pr-policy.md) · [atomic-pr-policy.md](./atomic-pr-policy.md)
