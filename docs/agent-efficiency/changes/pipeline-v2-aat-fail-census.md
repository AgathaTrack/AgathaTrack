---
title: Pipeline v2 AAT fail-marker census
owner: Agent efficiency
audience: owner
status: proposed
last_updated: 2026-11-30
tags: [agent, pipeline, acceptance, aat]
---

# AAT fail-marker census (P3 gate)

Hard gate for enabling `aat.autoSkip.enabled` in production config: this census records how often acceptance failed before merge, split by changed-path class. `aat.autoSkip.enabled` stays **`false`** in `.github/pipeline-agents.json`. Enabling it is out of scope here (see #2702).

## Method

1. Search GitHub issue comments for `<!-- v2:aat` markers with `verdict=fail` and a known `reason=` (`scope`, `implementation`, or `quality`). Markers are checked in the comment body, not only in search hits.
2. Search issues labelled `AAT-failed`.
3. For each matched issue, take each `merge=<sha>` on its fail markers as the merged PR under test, read that commit's changed files, and bucket them:
   - **low-risk** (matches default `aat.autoSkip.globs`: `docs/**`, `scripts/pipeline_runners/**`, `.cursor/skills/**`),
   - **app/API** (`server/**`, `flutter_app/**`, `db/**`, `infra/**`),
   - **workflow** (`.github/**`, `.cursor/agent-kernel/**`, `scripts/issue_pipeline_v2*`),
   - **mixed** (more than one bucket).
4. Paths matching none of the four globs are reported as **unclassified** and are treated as **not low-risk** (fail closed, per the #2665 product answer).
5. Org field transitions to `Acceptance=Failed` are **not enumerated**. Agent tokens cannot read Projects field history. See §Gaps.

Method notes:

- A PR bucket is per merge commit. An issue bucket is per issue (all of its merges combined). An issue is low-risk only if every merge is low-risk.
- Auto-skip eligibility is per merge: a merge is skippable only if every changed file is low-risk.

## Queries and run

Run date: **2026-11-30** (UTC). Run with `gh api -X GET search/issues`. Repository scope `repo:AgathaTrack/AgathaTrack`.

| # | Query | Hits | Verified |
|---|-------|------|----------|
| Q1 | `repo:AgathaTrack/AgathaTrack is:issue "v2:aat" "verdict=fail" in:comments` | 39 issues | 22 issues have a real `<!-- v2:aat … verdict=fail … -->` marker in a comment. The other 17 mention the marker in prose. All 22 markers were posted by the `pawpet-bot` / `pawpet-claude` accounts. |
| Q2 | `repo:AgathaTrack/AgathaTrack is:issue label:AAT-failed` | 2 issues (#2342, #2363) | Both are already in the Q1 set. |

The regex used to verify markers is `<!-- v2:aat[^>]*verdict=fail[^>]*-->`. A marker that contains a literal `merge=…` placeholder (a template quote, in #2271) is excluded.

The GitHub search index is not guaranteed to be exhaustive. Treat the totals as a lower bound of what was indexed on 2026-11-30.

## Result

### Summary counts

| Bucket | Issues (all 22) | Merge commits (all 24) | Issues with known `reason=` (12) | Merges with known `reason=` (12) |
|--------|-----------------|------------------------|-----------------------------------|----------------------------------|
| low-risk | 0 | 1 (`2148c411`, #1653) | 0 | 0 |
| app/API | 0 | 1 (`f487683d`, #1653) | 0 | 1 (`f487683d`, #1653) |
| workflow | 0 | 0 | 0 | 0 |
| mixed | 22 | 22 | 12 | 11 |

- **Auto-skip impact:** under the current globs, **1** historical merge (`2148c411`, #1653) would have been eligible for auto-skip. Its AAT verdict was `fail`, and it carries no `reason=`. That merge changes only `docs/domains/people/**`. Its verdict text says the run was a re-run of programme context from #1653. It is a single data point, and the owner should review it before any flip.
- **Unclassified paths:** 17 of the 22 issues contain at least one merge with unclassified paths (for example `scripts/lib/**`, `scripts/test/**`, `e2e/**`, `replit.md`). These are counted as not low-risk.

### Per-issue table

Fail reason is taken from the verdict markers (`—` = marker has no `reason=`). Merges are short SHAs. Bucket is per merge; the issue bucket is the combination (`mixed` when more than one merge or more than one class).

| Issue | Fail reason | Merge(s) | Merge bucket(s) | Issue bucket |
|-------|-------------|----------|-----------------|--------------|
| #1653 | `scope` (on `f487683d`), `—` (on `2148c411`) | `2148c411`, `f487683d` | low-risk; app/API | mixed |
| #1980 | — | `fb6f3129` | mixed | mixed |
| #2116 | — | `8f1dbb0e` | mixed | mixed |
| #2188 | — | `0269c63f` | mixed | mixed |
| #2271 | `quality` | `9436662e` | mixed | mixed |
| #2301 | `quality` | `efef18f3` | mixed | mixed |
| #2342 (label `AAT-failed`) | — | `fdd51f6c` | mixed | mixed |
| #2345 | — | `c8431e4e` | mixed | mixed |
| #2363 (label `AAT-failed`) | — | `bebe74fe` | mixed | mixed |
| #2385 | — | `879c7c4d`, `f82a2604` | mixed; mixed | mixed |
| #2394 | — | `3256139f` | mixed | mixed |
| #2405 | — | `a6f10c69` | mixed | mixed |
| #2418 | `quality` | `4ac724b8` | mixed | mixed |
| #2428 | — | `469c56c1` | mixed | mixed |
| #2448 | `scope` | `078b8208` | mixed | mixed |
| #2472 | `quality` | `3f02fa69` | mixed | mixed |
| #2491 | `quality` | `79b28fb2` | mixed | mixed |
| #2573 | `implementation` | `3d69250f` | mixed | mixed |
| #2696 | `implementation` | `b7339713` | mixed | mixed |
| #2697 | `quality` | `6f133fa5` | mixed | mixed |
| #2721 | `quality` | `c249c518` | mixed | mixed |
| #2744 | `implementation` | `4ec61487` | mixed | mixed |

Known-`reason=` issues (the method's qualifying set, 12): #1653, #2271, #2301, #2418, #2448, #2472, #2491, #2573, #2696, #2697, #2721, #2744.

Issues with fail markers but no `reason=` (10, reported for completeness and not in the method's qualifying set): #1980, #2116, #2188, #2342, #2345, #2363, #2385, #2394, #2405, #2428.

## Gaps

- **`Acceptance=Failed` org-field transitions: not enumerated.** Agent tokens cannot read Projects field history, so this census cannot list which issues were moved to `Acceptance=Failed`.
- **Input the flip decision still needs:** the owner's Projects `Acceptance` field export (dated), attached to #2702. Until then the census is a lower bound.
- **Marker attribution:** the `merge=` value on an AAT marker is the commit that run tested. For #1653 the `2148c411` verdict was posted against a docs-only commit that was the latest `main` merge at the time. The owner should confirm whether that verdict belongs to the docs-only diff or to the wider programme. This affects the auto-skip count above.
- **Later pass on the same merge:** #1653 also has `verdict=pass` on `f487683d` (2026-11-25T16:53Z), posted after its `scope` fail on the same merge (2026-11-25T15:48Z). The per-issue table lists fail markers only, so this pass is not shown. The owner should read it alongside the `scope` fail when reviewing #1653.
- **Search completeness:** GitHub search results can omit items. A repo-wide re-run before the flip decision is recommended.

## Date

- Census run: 2026-11-30 (queries above).
- P3 implementation PR (#2703): opened 2026-11-28, merged 2026-11-28 (placeholder replaced by this census).

## Recommendation

Keep `aat.autoSkip.enabled` **`false`**. The census shows:

- No historical issue would have been skipped in full. Only one merge (`2148c411`, #1653) would be eligible under the current globs, and that merge has an AAT fail marker with no reason.
- The auto-skip decision still needs the owner's Projects `Acceptance=Failed` export and a review of `2148c411`.

The enablement PR (owner, with sign-off) is a separate CI gate change under AGENTS.md §Escalation.
