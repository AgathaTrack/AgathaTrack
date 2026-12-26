---
title: Secondary code review (Babysit+)
domain: agent-efficiency
feature_id: secondary-code-review
status: active
related_prs: [2999, 3000, 3044, 3091, 3121, 3143, 3212, 3219, 3239]
last_updated: 2026-12-26
tags: [babysit, reviews]
---

# Secondary code review (Babysit+)

## Summary / scope

- **Owns:** Optional second automated review (Codex only) evaluated at `babysit_pr_reviews.js gate` before merge on Babysit+ family paths, and the watchdog that requests a missing review and alerts the owner.
- **Does not own:** Primary Copilot review policy, CI, issue stages, execute-plan v2 tick gate.
- **Depends on:** `autonomous-pr-policy.md` §Automatic reviews, `pr-review-cost-efficiency.md` §Agent-authored PRs.

## Requirements

| ID | Rule | Status |
|----|------|--------|
| SECONDARY-CODE-REVIEW-R-001 | Committed `mode` is `main-only`; repo variable `SECONDARY_REVIEW_MODE` may only narrow (for example to `off`), never widen | Live |
| SECONDARY-CODE-REVIEW-R-002 | Gate exit `4` means secondary does not cover head; exit `5` means blocked (budget, providers) | Live |
| SECONDARY-CODE-REVIEW-R-003 | Coverage requires exact full 40-hex head SHA (no patch-id equivalent in initial rollout) | Live |
| SECONDARY-CODE-REVIEW-R-004 | Execute-plan v2 programme PRs evaluate secondary as `not-required` (snapshot-bound, not branch-name alone) | Live |
| SECONDARY-CODE-REVIEW-R-005 | Waivers use automation-inaccessible approval (environment-protected dispatch), not owner-PAT comments | Live |
| SECONDARY-CODE-REVIEW-R-006 | Codex is the only secondary reviewer. No other review stands in for it. When Codex reports itself unavailable the gate stays closed (exit `4`; exit `5` during the cooldown), and Codex is asked again on the same head after `cooldownMinDefault` minutes without using a review round | Live |
| SECONDARY-CODE-REVIEW-R-007 | On every route (merge gate, label, manual dispatch) Codex is requested only when CI is green on the head and the primary review is finished: no pending Copilot review, publication window elapsed, every review thread resolved. A Copilot request unanswered for 15 minutes counts as unavailable. A held request spends no round | Live |
| SECONDARY-CODE-REVIEW-R-008 | At most three automated Codex requests per PR (`maxReviewRounds`), one per head | Live |
| SECONDARY-CODE-REVIEW-R-009 | `codex-review-watchdog.yml` runs hourly on open, non-draft PRs to `main` opened by `pawpet-bot` or `pawpet-claude`. When R-007 holds, the last check finished at least 15 minutes ago and Codex was not asked for the head, it dispatches the request workflow. R-008 still limits the rounds | Live |
| SECONDARY-CODE-REVIEW-R-010 | The watchdog posts one PR comment per head that mentions the owner, and fails its own run, when Codex has not answered 15 minutes after a request, its result is unusable, it is unavailable, the request is blocked or misconfigured, the rounds are spent on a ready head, or a dispatched request leaves no trace. A head already reported is not reported again | Live |
| SECONDARY-CODE-REVIEW-R-011 | `gate` alone waits for the secondary review once the primary review is ready. While the phase is `in_progress` it polls, up to `reviewTimeoutMin` (15 min). A request this run dispatched must show `in_progress` within `startTimeoutMin` (3 min), or the wait ends with exit `4`. It stops at once on unresolved threads, a blocked phase, a moved head, a primary review pending again, or a read error. After a completion seen during the wait (whether or not an `in_progress` snapshot was seen first) it takes one settle poll so late inline threads are seen before exit `0`; a review already complete on entry returns at once. The dispatch check reads the PR over REST, because `gh pr view` (GraphQL) is refused in Claude Code sessions. An expired primary timeout applies only to the Copilot request it was measured on; a fresh request is waited on. A timeout exits `4`, never `0` or `3`. CI not green means nothing is dispatched, so `gate` returns `4` without waiting. `wait` and `collect` are unchanged | In delivery |

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| Given `SECONDARY_REVIEW_MODE=off` When `gate` runs Then primary review rules unchanged and secondary is `not-required` | SECONDARY-CODE-REVIEW-R-001 | test: scripts/secondary_review_eval.test.js |
| Given committed `main-only` and PR base `main` When requirement evaluated without narrowing Then secondary is required | SECONDARY-CODE-REVIEW-R-001 | test: scripts/secondary_review_config.test.js |
| Given `main-only` is activated When Babysit evaluates eligible PRs Then it requires secondary review for PRs targeting `main` and excludes PRs targeting other branches | SECONDARY-CODE-REVIEW-R-001 | test: scripts/secondary_review_eval.test.js |
| Given secondary required and head uncovered When `gate` runs Then exit `4` | SECONDARY-CODE-REVIEW-R-002 | test: scripts/secondary_review_eval.test.js |
| Given execute-plan v2 programme PR When secondary evaluated Then `not-required: execute-plan-v2` | SECONDARY-CODE-REVIEW-R-004 | test: scripts/secondary_review_eval.test.js |
| Given Codex unavailable and a `pawpet-claude` review at head When `gate` runs Then exit `4` | SECONDARY-CODE-REVIEW-R-006 | test: scripts/secondary_review_eval.test.js |
| Given Codex unavailable on this head When the cooldown has passed Then Codex is requested again with the same round | SECONDARY-CODE-REVIEW-R-006 | test: scripts/lib/secondary_review_request_lib.test.js |
| Given green CI and a Copilot review pending, still publishing or with unresolved threads When the request actuator runs Then no Codex request is posted and no round is spent | SECONDARY-CODE-REVIEW-R-007 | test: scripts/lib/secondary_review_request_lib.test.js |
| Given Copilot has not answered 15 minutes after its request When the request actuator runs Then Codex is requested | SECONDARY-CODE-REVIEW-R-007 | test: scripts/lib/secondary_review_request_lib.test.js |
| Given two Codex rounds are spent When the head moves Then a third is requested, and a fourth is blocked | SECONDARY-CODE-REVIEW-R-008 | test: scripts/lib/secondary_review_request_lib.test.js |
| Given a ready PR with no Codex request When the watchdog runs Then Codex is requested | SECONDARY-CODE-REVIEW-R-009 | test: scripts/codex_review_watchdog.test.js |
| Given red CI, checks finished under 15 minutes ago, an unfinished primary review or a recent request When the watchdog runs Then nothing is requested or posted | SECONDARY-CODE-REVIEW-R-009 | test: scripts/codex_review_watchdog.test.js |
| Given a request unanswered for 15 minutes, or blocked When the watchdog runs twice on the same head Then the owner is alerted once | SECONDARY-CODE-REVIEW-R-010 | test: scripts/codex_review_watchdog.test.js |
| Given the watchdog dispatched a request When no state is recorded within 8 minutes and the PR is still ready Then the owner is alerted | SECONDARY-CODE-REVIEW-R-010 | test: scripts/codex_review_watchdog.test.js |
| Given the secondary phase is `in_progress` after the primary review is ready When `gate` runs Then it polls until the review completes (then one settle poll) or the timeout, and exits from the final snapshot | SECONDARY-CODE-REVIEW-R-011 | test: scripts/lib/babysit_secondary_wait.test.js |
| Given `gate` dispatched the request and it has not started within `startTimeoutMin` When the wait ends Then exit `4` | SECONDARY-CODE-REVIEW-R-011 | test: scripts/lib/babysit_secondary_wait.test.js |
| Given CI is not green so nothing is dispatched When `gate` runs Then it returns `4` at once, without waiting | SECONDARY-CODE-REVIEW-R-011 | test: scripts/lib/babysit_secondary_wait.test.js |
| Given a dispatched request completes between polls with no `in_progress` snapshot When the wait ends Then one settle poll runs before exit `0` | SECONDARY-CODE-REVIEW-R-011 | test: scripts/lib/babysit_secondary_wait.test.js |
| Given the primary timeout expired on one Copilot request and a fresh request is made during the secondary wait When the wait polls Then the fresh request is waited on, not treated as expired | SECONDARY-CODE-REVIEW-R-011 | none — #3239 |
| Given the head moves or threads appear during the wait When the wait ends Then a moved head never exits `0`, and new threads exit `2` | SECONDARY-CODE-REVIEW-R-011 | test: scripts/lib/babysit_secondary_wait.test.js |

## Decision log

**Superseded by D-026, not in force whatever their Status cell says:** D-009, D-015, D-016, D-017, and the Claude fallback parts of D-013 and D-014. The workflow and `assessClaudeCoverage` they name are deleted. The rows are kept unedited as history.

D-012–D-014 record the disabled release. D-018 records rollout safeguards (#3121). D-019 activates `main-only` (#3142). D-020 records the live Codex zero-findings contract (#3157). D-021 records activation merge on `main` (#3143).

| ID | Decision | Status |
|----|----------|--------|
| SECONDARY-CODE-REVIEW-D-001 | Phase 0 fixtures sourced from PR #2994 API payloads; adapter tests in #3000 | Live |
| SECONDARY-CODE-REVIEW-D-002 | Codex usage-limit strings classify as `provider-reported-limit`, not confirmed exhaustion ([source comment](https://github.com/openai/codex/issues/26867#issuecomment-4710903783)) | Live |
| SECONDARY-CODE-REVIEW-D-003 | Patch-id equivalent coverage deferred until rebase-cost evidence | Live |
| SECONDARY-CODE-REVIEW-D-004 | Waiver via protected workflow / admin-only store — not comment phrase signed by actuator PAT | Live |
| SECONDARY-CODE-REVIEW-D-005 | Bot-open PR account-connect errors captured (#2999/#3000); classification `provider-authentication-or-account-association-unavailable` | Live |
| SECONDARY-CODE-REVIEW-D-006 | Status-only Codex clean coverage disabled until live zero-findings contract verified | Live |
| SECONDARY-CODE-REVIEW-D-007 | Phase 1 adapter tests reject 39-char SHA and parse PR #2994 fixtures (`codex_review_adapter.test.js`) | Live |
| SECONDARY-CODE-REVIEW-D-008 | Codex actuator: per-head dedupe, reconcile-before-retry, label relay (light-plan P1) | In delivery |
| SECONDARY-CODE-REVIEW-D-009 | Claude fallback via `secondary-review-claude.yml` + structured summary marker only | In delivery |
| SECONDARY-CODE-REVIEW-D-010 | Waivers only through `secondary-review-waiver.yml` environment | In delivery |
| SECONDARY-CODE-REVIEW-D-011 | Rebase policy: re-request with `maxReviewRounds`; patch-id deferred | Live |
| SECONDARY-CODE-REVIEW-D-012 | Pre-activation hardening: waiver markers require successful `secondary-review-waiver.yml` run id; workflows `main`-only; relay gated when committed mode off | In delivery |
| SECONDARY-CODE-REVIEW-D-013 | Phases 2–4B delivered on `main` (release #3044): D-008 Codex actuator, D-009 Claude fallback, D-010 waivers, D-012 pre-activation hardening; `COMMITTED_MODE=off` | Live |
| SECONDARY-CODE-REVIEW-D-014 | Decisions D-008, D-009, D-010 and D-012 are Live on `main` with `COMMITTED_MODE=off`; babysit re-gate exits `4` and `7` after a quiescence wait continue as remediation | Live |
| SECONDARY-CODE-REVIEW-D-015 | Phase 5: `assessClaudeCoverage` binds to `secondary-review-claude.yml` workflow run attestation (`secondary-review-claude-attest:v1` on PR comments) alongside the structured `pawpet-claude` review marker | In delivery |
| SECONDARY-CODE-REVIEW-D-016 | Phase 5 attestation shipped on `main` (#3091): supersedes D-015 intent for gate behaviour | Live |
| SECONDARY-CODE-REVIEW-D-017 | AAT remediation: removed `CLAUDE_WORKFLOW_VERIFY_STUB` trust bypass; gate and prepare-mode regression tests for R-006 | Live |
| SECONDARY-CODE-REVIEW-D-018 | Ship rollout safeguards with the committed mode `off`. The trusted relay and gate share the committed mode. The planned `main-only` activation requires a separate reviewed PR with live validation and owner approval. | Live |
| SECONDARY-CODE-REVIEW-D-019 | Phase 5 activation (#3142): `COMMITTED_MODE=main-only` for Babysit+ merges into `main`; rollback via revert, `SECONDARY_REVIEW_MODE=off`, or recommit `off` | In delivery |
| SECONDARY-CODE-REVIEW-D-020 | Live zero-findings Codex contract (PR #3145, fixtures `pr-3145`): the clean result is an issue-comment receipt with an abbreviated reviewed commit, not a pull review. `assessCodexCoverage` accepts it only with a Codex-bot author, a reviewed commit of at least 7 hex characters that prefixes the head, and a completed status comment for the full head SHA reporting no findings. Status-only coverage (D-006) stays disabled. | Live |
| SECONDARY-CODE-REVIEW-D-021 | Activation merged on `main` via #3143 (`050e3381`); committed `main-only` is Live on trunk | Live |
| SECONDARY-CODE-REVIEW-D-022 | The protected waiver workflow needs `pull-requests: write` to post its marker comment on a PR. Canary run 50714594287 failed with 403 under `pull-requests: read`; the waiver is still approved only through the `secondary-review-waiver` environment. | Live |
| SECONDARY-CODE-REVIEW-D-023 | The request actuator applies the merge gate's primary-review check (`primaryReviewHold`), so the label and manual routes can no longer spend a round before Copilot findings are fixed | Live |
| SECONDARY-CODE-REVIEW-D-024 | Owner decision 2026-12-26: `maxReviewRounds` goes from 2 to 3 (first review, review of the fixes, one spare). #3176 and #3189 each needed a waiver for one small commit after round 2. Replaces the two-request cap approved in #3142 | Live |
| SECONDARY-CODE-REVIEW-D-025 | Agents finish docs, fixes and the base sync before the first `gate` run or label, because any later commit makes the Codex review stale | Live |
| SECONDARY-CODE-REVIEW-D-026 | Claude fallback removed (owner request, 2026-12-26): no PR needs a reviewer other than Copilot and Codex. Supersedes D-009, D-015, D-016 and D-017. Codex unavailability is retried after the cooldown; the waiver workflow (R-005) stays as the optional escape | Live |
| SECONDARY-CODE-REVIEW-D-027 | Owner decision 2026-12-26: a scheduled watchdog requests and alerts, because the two existing triggers (`gate` run, label added by an agent) both need an agent to act and #3212 waited unnoticed. Integration-branch PRs stay out, as in `main-only`. It runs with the workflow token only; the owner token stays in the request workflow. Scheduled runs can start late, so an alert can take more than an hour | Live |
| SECONDARY-CODE-REVIEW-D-028 | `gate` waits for the in-progress second review instead of returning `4` as soon as it dispatches the request. Codex usually answers in 1–3 minutes, so the delay was in the babysit flow, not in Codex. The existing `startTimeoutMin` and `reviewTimeoutMin` in `secondary_review_config.js` (which no code read before) now bound the wait. Codex stays the only second reviewer; the wait is not a required GitHub check | In delivery |
| SECONDARY-CODE-REVIEW-D-029 | The gate's dispatch check reads the PR, check runs and commit statuses over REST, because `gh pr view` (GraphQL) is refused in Claude Code sessions and the refusal was silently skipping the dispatch. The expired primary timeout is bound to the Copilot request it was measured on (latest `review_requested` timeline event), so a fresh request is not treated as expired. Both fixes came from Codex review on #3239 | In delivery |

## Evidence

See `docs/agent-efficiency/changes/secondary-code-review-programme.md` §Phase 0 evidence and `scripts/fixtures/secondary_review/`.

## Still open

- Bot vs owner Codex trigger matrix (Phase 0 validation runbook).
- Whether Codex auto-review fires on bot-authored PR open beyond account-connect errors.
