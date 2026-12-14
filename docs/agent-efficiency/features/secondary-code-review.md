---
title: Secondary code review (Babysit+)
domain: agent-efficiency
feature_id: secondary-code-review
status: active
related_prs: [2999]
last_updated: 2026-12-14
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
| SECONDARY-CODE-REVIEW-R-001 | Committed `mode` defaults to `off`; repo variable `SECONDARY_REVIEW_MODE` may only narrow, never widen | In delivery |
| SECONDARY-CODE-REVIEW-R-002 | Gate exit `4` means secondary does not cover head; exit `5` means blocked (budget, providers, waiver) | In delivery |
| SECONDARY-CODE-REVIEW-R-003 | Coverage requires exact full 40-hex head SHA (no patch-id equivalent in initial rollout) | Planned |
| SECONDARY-CODE-REVIEW-R-004 | Execute-plan v2 PRs evaluate secondary as `not-required` | In delivery |
| SECONDARY-CODE-REVIEW-R-005 | Waivers use automation-inaccessible approval (environment-protected dispatch), not owner-PAT comments | Planned |

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| Given `mode: off` When `gate` runs Then primary review rules unchanged and secondary is `not-required` | SECONDARY-CODE-REVIEW-R-001 | none — #3000 |
| Given secondary required and head uncovered When `gate` runs Then exit `4` | SECONDARY-CODE-REVIEW-R-002 | none — #3000 |
| Given v2 integration PR When secondary evaluated Then `not-required: execute-plan-v2` | SECONDARY-CODE-REVIEW-R-004 | none — #3000 |

## Decision log

| ID | Decision | Status |
|----|----------|--------|
| SECONDARY-CODE-REVIEW-D-001 | Phase 0 fixtures sourced from PR #2994 API payloads; malformed 39-char sample SHA called out in programme (adapter tests land in #3000) | Live |
| SECONDARY-CODE-REVIEW-D-002 | Codex usage-limit strings classify as `provider-reported-limit`, not confirmed exhaustion | Live |
| SECONDARY-CODE-REVIEW-D-003 | Patch-id equivalent coverage deferred until rebase-cost evidence | Live |
| SECONDARY-CODE-REVIEW-D-004 | Waiver via protected workflow / admin-only store — not comment phrase signed by actuator PAT | Live |

## Evidence

See `docs/agent-efficiency/changes/secondary-code-review-programme.md` §Phase 0 evidence and `scripts/fixtures/secondary_review/pr-2994/`.

## Still open

- Bot vs owner Codex trigger matrix (Phase 0 owner runbook).
- Whether Codex auto-review fires on bot-authored PR open.
- Claude subscription billing ceiling under owner account (confirm outside repo).