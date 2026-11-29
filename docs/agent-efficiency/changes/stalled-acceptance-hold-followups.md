---
title: Stalled acceptance hold: optional follow-ups
owner: Agent efficiency
audience: owner
status: proposed
status_since: 2026-11-29
folds_into: docs/domains/cross-domain/features/github-issue-workflow.md
last_updated: 2026-11-29
tags: [agent, pipeline, acceptance, aat, holds]
---

# Stalled acceptance hold: optional follow-ups

**Status:** Proposal. Nothing in this document is implemented.
**Related:** #2573 (bootstrap marker race), #2694 (shared-guard regression), #2720 (fix, merged).

**#2720 does not depend on this document.** #2720 merged on 29 Nov 2026 at 00:13 UTC and is already closed. This document is an optional follow-up. Nothing here needs to land for #2720 to stay closed.

## What happened

Events on #2573 and its follow-up, newest first. All times UTC.

| Date and time | Event | Where |
| --- | --- | --- |
| 29 Nov 01:35 | Engine sets `Blocked: stalled` (`aat.implementation-quiet`) on #2573. The hold was judged on merge `3d69250f`. | Issue comment |
| 29 Nov 01:33 | #2694 closed as completed | #2694 |
| 29 Nov 00:13 | #2720 (`f3bce6d`) merged, with `Refs #2573` and `Refs #2694` in the body | PR #2720 |
| 27 Nov 23:04 | AAT verdict FAIL, `reason=implementation`. Follow-up #2694 filed. | Issue comment |
| 27 Nov 23:00 | Acceptance launched for `3d69250f` | Issue comment |
| 27 Nov 22:44 | #2682 merged (`3d69250f`), DoD ticked | PR #2682 |

The AAT verdict found that the shared guard in `commitStateMutation` dropped legitimate clears of a live ledger. The bootstrap change itself was correct. The DoD box "fails on main" was ticked, but the PR body held no pre-fix failure evidence.

The hold fits the quiet timer. `stalledInactivityHours` is 24 in `.github/pipeline-agents.json`. The fail was 26 hours old when the hold was posted, and #2694's closure had already removed the open follow-up.

Why #2720 did not release the hold is not yet known. See Open questions.

## Proposals

### Delivery

1. Require pre-fix failure evidence for any regression test. The PR body links a run of the new test on the parent commit, showing it fail. Enforce this in the delivery skill and the steward checklist. A PR-body lint is optional.
2. Tick a DoD box only when it has linked evidence.
3. When a PR changes a shared helper such as `commitStateMutation`, list each caller and its expected behaviour in the PR body, with one test per caller.

### Engine

4. Add `merge=<sha>` to `v2:hold` markers. Today `buildHold` writes `reason` and `row`, plus an optional `missing=` attribute on some stalled holds, so nobody can tell which merge a hold applies to. Launch, reset, waive and relaunch markers already carry `merge=`.
5. Add a test for the stale-SHA case: a second linked merge found after a hold is set must release the hold on the next tick. The engine already re-runs holds every tick (PIPE-V2-D-HOLD-001), so the gap is in linking, not in re-evaluation.
6. Confirm how #2720 was discovered. The search fallback in `scripts/lib/list_linked_prs.js` runs only while no merge into `main` has been found, and #2682 had already merged. Check the timeline, comment and `v2:delivered` sources in engine logs for 00:13 to 01:35 UTC.
7. `scripts/issue_busy_watchdog.js` queries open issues labelled `busy`, and `set-blocked` removes that label. Engine holds therefore fall outside its query, so scheduling it or shortening its threshold would not reach them. Any change must widen the query to cover `Blocked` issues. No workflow runs the watchdog today.
8. Consider a separate quiet limit for acceptance holds, not a shorter shared timer. A shorter shared timer could stall slow follow-up fixes. Soak it before changing the limit.
9. Consider resetting a stale Acceptance fail field when `lastMergeSha` changes, instead of relying on a human to clear it.

### Spec and Definition of Ready

10. Name the exact files a fix may touch. Forbid changes outside them unless the spec names them. The bootstrap spec allowed a change to the shared helper, which is how a bootstrap fix became a generic writer change.
11. At Definition of Ready, check that every test title cited in the docs exists in the test file.

## Open questions

- Which discovery source found #2720 before 01:35 UTC on 29 Nov? Is it in engine logs?
- Should the engine reset the stale acceptance-fail field itself when the merge changes?
- Are #2696, #2727, #2764 or #2768 part of the cause? They are open engine issues about assignees and holders. Their owner should confirm.

## Docs

Proposal only, under `docs/agent-efficiency/changes/`. No canonical doc changes. No behaviour change.
