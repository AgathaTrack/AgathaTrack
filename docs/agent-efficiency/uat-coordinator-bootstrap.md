---
title: UAT coordination issue setup
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-15
tags: [uat, governance, ci]
---

# UAT coordination issue setup

**Outcome:** PR-only UAT deploy results (merges with no linked product issue) post to a single pinned coordination issue. The machine-state deploy queue ledger was retired in #3099; CI owns promotion and deploy.

## When you need this

- New fork or org clone without the production coordination issue
- Replacing a lost issue (keep the old marker comments as history; do not delete them)

Production today uses issue **#313** and repo Actions variable `UAT_COORDINATION_ISSUE=313`.

## Steps

| Role | Action |
|------|--------|
| Repo admin | Create GitHub issue title `[uat-coordinator] UAT deploy queue` (or reuse #313) |
| Repo admin | Pin the issue; optional labels `uat-coordinator`, `governance` |
| Repo admin | `gh variable set UAT_COORDINATION_ISSUE --body "<issue_number>" --repo AgathaTrack/AgathaTrack` |

No bootstrap script or ledger marker is required. Only the **UAT result** handler (`deploy-uat.yml` **Notify linked agent issue**) reads `UAT_COORDINATION_ISSUE` to post PR-only success/failure markers. The merge handler does not use it after ledger retirement (#3099).

## PR-only UAT reporting

When a merged PR has no eligible linked issue, **Notify linked agent issue** in `deploy-uat.yml` upserts a marker comment on the coordination issue:

- `<!-- agent-uat-result:<uat-tag> -->` for success or failure
- Distinct from the retired `<!-- uat-queue-state:v1 -->` ledger (left on #313 as historical evidence)

## Verification

- Merge a PR with no `Refs #` → no ledger write; optional coordination comment only after UAT completes
- UAT success/failure for a PR-only merge → marker comment on the coordination issue

## Historical context

Ledger bootstrap, `scripts/uat_queue_runtime.js`, coordinator agent dispatch, and promote-hold against the ledger are removed. See [uat-coordinator-plan.md](./uat-coordinator-plan.md) (superseded) and #3099.