---
title: Secondary code review (Babysit+)
domain: agent-efficiency
feature_id: secondary-code-review
status: active
related_prs: [2999, 3000, 3044]
last_updated: 2026-12-15
tags: [babysit, reviews]
---

# Secondary code review (Babysit+)

## Summary / scope

- **Owns:** Optional second automated review (Codex → Claude) evaluated at `babysit_pr_reviews.js gate` before merge on Babysit+ family paths.
- **Does not own:** Primary Copilot/Cursor review policy, CI, issue stages, execute-plan v2 tick gate.
- **Depends on:** `autonomous-pr-policy.md` §Automatic reviews, `pr-review-cost-efficiency.md` §Agent-authored PRs.

## Requirements

| ID | Rule | Status |
|----|------|--------|
| SECONDARY-CODE-REVIEW-R-001 | Committed `mode` defaults to `off`; repo variable `SECONDARY_REVIEW_MODE` may only narrow, never widen | Live |
| SECONDARY-CODE-REVIEW-R-002 | Gate exit `4` means secondary does not cover head; exit `5` means blocked (budget, providers) | Live |
| SECONDARY-CODE-REVIEW-R-003 | Coverage requires exact full 40-hex head SHA (no patch-id equivalent in initial rollout) | Live |
| SECONDARY-CODE-REVIEW-R-004 | Execute-plan v2 programme PRs evaluate secondary as `not-required` (snapshot-bound, not branch-name alone) | Live |
| SECONDARY-CODE-REVIEW-R-005 | Waivers use automation-inaccessible approval (environment-protected dispatch), not owner-PAT comments | Planned |
| SECONDARY-CODE-REVIEW-R-006 | Claude fallback coverage requires a structured `pawpet-claude` review at the exact head **and** a `github-actions[bot]` attestation for that PR and head whose `claude_run_id` is a successful `secondary-review-claude.yml` `workflow_dispatch` run on `main`; a marker-only review does not cover | Live |

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| Given `mode: off` When `gate` runs Then primary review rules unchanged and secondary is `not-required` | SECONDARY-CODE-REVIEW-R-001 | test: scripts/secondary_review_eval.test.js |
| Given secondary required and head uncovered When `gate` runs Then exit `4` | SECONDARY-CODE-REVIEW-R-002 | test: scripts/secondary_review_eval.test.js |
| Given execute-plan v2 programme PR When secondary evaluated Then `not-required: execute-plan-v2` | SECONDARY-CODE-REVIEW-R-004 | test: scripts/secondary_review_eval.test.js |
| Given a forged `pawpet-claude` marker review at head with no attestation When `gate` runs with Claude fallback Then exit `4` (not covered) | SECONDARY-CODE-REVIEW-R-006 | test: scripts/lib/secondary_review_claude_lib.test.js |
| Given attestation from a non-`github-actions[bot]` author, a failed or non-`main` run, or a different PR or head When coverage is assessed Then not covered | SECONDARY-CODE-REVIEW-R-006 | test: scripts/lib/secondary_review_claude_lib.test.js |

## Decision log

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
| SECONDARY-CODE-REVIEW-D-015 | Phase 5 Claude attestation (#3058): the Claude workflow posts `secondary-review-claude-attest:v1` as `github-actions[bot]` after a structured review exists at head; gate verifies the run by path, conclusion, event and branch (same trust model as waivers, D-004/D-010). Attestation is additive — `pawpet-claude` stays the review author | Live |

## Evidence

See `docs/agent-efficiency/changes/secondary-code-review-programme.md` §Phase 0 evidence and `scripts/fixtures/secondary_review/`.

## Still open

- Bot vs owner Codex trigger matrix (Phase 0 validation runbook).
- Whether Codex auto-review fires on bot-authored PR open beyond account-connect errors.
- Claude subscription billing ceiling under owner account (confirm outside repo).
- Interim Claude-only deployment after Phase 3 verification and explicit owner approval.