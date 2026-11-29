---
title: Pipeline live soak catalog
owner: Documentation Team
audience: both
status: active
last_updated: 2026-11-26
tags: [e2e, pipeline, soak, regression]
related_prs: [2655]
---

# Pipeline live soak catalog

Soak runs are not a merge gate. Wanted runs are listed in the [Soak box issue](https://github.com/AgathaTrack/AgathaTrack/issues/2789) (no `Stage`, non-blocking). Scenarios below are run when that list is scheduled.

Authoritative **steps and pass criteria** for live pipeline v2 board soaks. Policy (DoD exclusion, soak box, deferral): [soak-testing.md](../agent-efficiency/soak-testing.md).

**Column legend**

| Column | Meaning |
|--------|---------|
| **Agent** | `yes` — agent runs without human steps; `no` — needs `soak-human` on fixture and operator preamble |
| **Batch** | Soak box issue tracking the deferred run (when known) |

---

## SOAK-REG-001 — In Main AAT gate (dual path + fail reasons)

| Field | Value |
|-------|-------|
| **Source** | [#2448](https://github.com/AgathaTrack/AgathaTrack/issues/2448) (gate on `main` via #2479) |
| **Agent** | **no** (operator must arm live ticks; see §Operator) |
| **Batch** | TBD — open next `soak-box` issue |
| **Status** | **Waived** 2026-11-26 — [owner risk acceptance on #2448](https://github.com/AgathaTrack/AgathaTrack/issues/2448#issuecomment-7191295003); owner confirmed deferral on PR #2655. Unit tests on `main` are the regression oracle until a future soak box run |

### Operator (human) — once per soak window

1. In GitHub **Settings → Secrets and variables → Actions**, set repository variables (names only; values per [operations doc](../agent-efficiency/github-issue-workflow-operations.md)):
   - `ISSUE_PIPELINE_V2=on`
   - `ISSUE_PIPELINE_V2_LABEL=pipeline-beta`
   - Optional: `WIP_LIMIT=off` for drain-only windows; remove when done.
2. Confirm org fields **Acceptance** and **Acceptance fail reason** exist on the Pawpet project.
3. Record variable state and window start time on the soak box issue.

Delivery agents **must not** perform step 1; escalation applies.

### Preconditions (fixtures)

- `aat.enabled: true` in `.github/pipeline-agents.json` on `main`
- One **fixture issue per scenario** (fresh titles; label `pipeline-beta` + `soak-human` until operator step above is done)
- Fixture body: `Method: PR`, minimal acceptance criteria, delivery DoD without live soak rows

### Scenario A — Pass + UAT

1. Open fixture issue `#F`; delivery merges a trivial `Refs #F` PR to `main`; note `mergeSha`.
2. Tick delivery DoD; `finish-work`; wait until `Stage` is **In Main** (engine may `launch-aat`).
3. As listed agent, run acceptance (skill) or post pass marker:
   ```bash
   node scripts/github_issue_workflow.js aat-pass --issue <F> --merge <mergeSha> --body-file <verdict.md>
   ```
4. Wait for green `deploy-uat.yml` whose commit contains `mergeSha` (see `uatContainsLatestMerge` in tests).
5. **Pass:** org field `Stage=In UAT`; evidence: deploy run URL + issue timeline on soak box issue.

### Scenario B — `quality` fail

1. Reach **In Main** as in A.1–A.2.
2. Post fail marker:
   ```bash
   node scripts/github_issue_workflow.js aat-fail --issue <F> --merge <mergeSha> --reason quality --body-file <verdict.md>
   ```
3. **Pass:** `Stage` stays **In Main**; `Acceptance fail reason=quality`; the engine relaunches delivery once for that merge (`v2:aat-relaunch reason=quality`) and files no follow-up issue; no move to In UAT until a newer `Refs #F` merge lands on `main`.

### Scenario C — `scope` fail

1. Reach **In Main**; post `aat-fail --reason scope` as in B.2.
2. **Pass:** `Stage=In progress`; on ticks with same `lastMergeSha`, `progress.finished` does **not** return to In Main (see `issue_pipeline_v2_acceptance.test.js` “each fail reason”).
3. After engine `aat-relaunch` once, expect delivery continuation comment with `v2:aat-relaunch`.

### Scenario D — `implementation` fail

1. Reach **In Main** as in A.1–A.2. No follow-up issue is filed.
2. On parent **#F** at In Main, post `aat-fail --reason implementation`.
3. **Pass:** parent rewinds to **In progress**; the engine relaunches delivery once for that merge (`v2:aat-relaunch reason=implementation`) and files no follow-up issue. While the fix PR (`Refs #F`) is open the engine does not set `Blocked=stalled` (`aat.implementation-waiting`). Its merge into `main` ends the hold, and acceptance runs again on that merge.

### Regression trigger

Changes to `scripts/issue_pipeline_v2_acceptance.js`, `issue_pipeline_v2_decide.js`, `issue_pipeline_v2_apply.js`, `issue_pipeline_v2_release.js` (`dodComplete`), `.github/pipeline-agents.json` `aat`, or deploy-uat promotion.

---

## SOAK-REG-002 — `/delivery-issue` and `mission=deliver` (per delivery method)

| Field | Value |
|-------|-------|
| **Source** | [delivery-issue change doc](../agent-efficiency/changes/delivery-issue-skill.md) step 6; shipped engine in PR #2662 |
| **Agent** | **partial** — unit/dry-run yes; live board **no** until operator arms soak window |
| **Batch** | TBD — next `soak-box` issue |
| **Status** | **Deferred** 2026-11-26 — automated regression on `main`; live runs batched in soak box (owner D6) |

### Automated regression (no board)

Run on every CI / pre-push when pipeline scripts change:

- `node --test scripts/issue_pipeline_v2_mission.test.js` — `mission=deliver` guards and `ready.launch`
- `node --test scripts/issue_pipeline_v2_launch.test.js` — `METHOD_PROMPTS.PR`, programme mismatch
- `node scripts/check_delivery_issue_skill.js`

Evidence: [delivery-issue-soak-evidence.md](../agent-efficiency/changes/delivery-issue-soak-evidence.md).

### Live board (operator — three fixtures, one per `Method:`)

Preconditions match SOAK-REG-001 operator block (`ISSUE_PIPELINE_V2=on`, `ISSUE_PIPELINE_V2_LABEL=pipeline-beta`). Each fixture: **Ready**, converged spec, `## Delivery plan` with `Method: PR` | `light-plan` | `execute-plan`.

| Method | Pass (minimum) |
|--------|----------------|
| `PR` | Owner invokes `/delivery-issue`; remove `analyse-only` if present; `delivery-issue` label set; wake `mission=deliver`; engine `ready.launch`; delivery run opens `Refs` PR and reaches babysit driver gate (or handoff comment if timeout) |
| `light-plan` | Same intake; delegate follows light-plan skill through one phase PR babysat+ or documented handoff |
| `execute-plan` | Fixture names frozen `plan_id`; one worker `tick` completes without babysit+ on plan PRs |

**Pass:** evidence on soak box issue (issue timeline + PR URLs). Failures or manual steps stay on the soak box; they do not block delivery DoD.

### Regression trigger

Changes to `delivery-issue` skills, `issue_pipeline_mission.js`, `METHOD_PROMPTS`, or `deliveryMethodProgrammeMismatch`.