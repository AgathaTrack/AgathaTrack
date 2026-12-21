---
title: GitHub issue workflow
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-21
tags: [documentation, github-issues, automation]
---
# GitHub issue workflow

This document describes how issues are filed, triaged, and moved through delivery for Agatha Track.

**Issue pipeline v2** (`ISSUE_PIPELINE_V2`): the org issue field **`Stage`** is the engine’s authoritative state; an engine moves issues through eight stages. The Pawpet project **Status** column is separate (humans drag cards; release jobs may still update **Status**). There is no automatic two-way sync between **Status** and **`Stage`** ([#2345](https://github.com/AgathaTrack/AgathaTrack/issues/2345)). Behaviour, wire contract, and operations are split under [§Pipeline v2](#pipeline-v2-the-stage-machine). Plan of record: [#2385](https://github.com/AgathaTrack/AgathaTrack/issues/2385). Legacy label-flow workflows (`agent-dispatch`, `agent-monitor`, `triage-human-reviewed`) and the v1 dispatcher were removed in run D ([#2411](https://github.com/AgathaTrack/AgathaTrack/issues/2411)); superseded plan docs were deleted from the tree (git history retains them).

## Issue forms

Issue intake uses GitHub Issue Forms in [`.github/ISSUE_TEMPLATE/`](/.github/ISSUE_TEMPLATE/). Blank issues are disabled; contributors must choose a form.

| Form | File | Purpose |
|------|------|---------|
| Bug | `bug.yml` | Report incorrect or broken behavior with reproduction steps and environment details. |
| Feature | `feature.yml` | Request a new capability or enhancement with problem statement and acceptance criteria. |
| Task | `task.yml` | Track internal engineering or maintenance work with scope and definition of done. |

New issues from these forms receive type labels (`bug`, `feature`, or `task`) and `needs-triage`.

**Legacy issues:** Issues created before these forms were introduced are not automatically normalized. They may need manual enrichment to match the fields expected by triage and future automation.

## Pipeline v2: the Stage machine

An issue moves through eight stages by agent work alone, except where a human is needed. The only state is stored on the
issue; everything else (votes, linked PRs, Definition of Done progress, run liveness, deployments) is read from GitHub on
every tick. Plan of record: [#2385](https://github.com/AgathaTrack/AgathaTrack/issues/2385). Code: `scripts/issue_pipeline_v2*.js`
(a pure `decide(facts, config)` plus thin readers and one action executor). Runner-cap **`queued`** retries use the same
`ring-doorbell` path for spec, review, intent review, and blocked wake (pickup clock and `busy` rules: PIPE-V2-D-TICK-004 in
[wire contract](./github-issue-workflow-wire.md#decision-log)).

### Pipeline v2 split (read by purpose)

| Document | Purpose |
|----------|---------|
| [github-issue-workflow-behaviour.md](./github-issue-workflow-behaviour.md) | **Behaviour** — stored state, who writes what (under `on` only the engine writes `Stage`, including the `/analyse-issue` Backlog → To do intake), transitions, holds, delivery contract, launch and intent review, blocked reasons, labels, agent acceptance, prod guard |
| [github-issue-workflow-wire.md](./github-issue-workflow-wire.md) | **Wire contract** — review rounds, markers (`v2:*`), hashes, nonces, attempts, decision log (PIPE-* IDs, soak4 outcomes) |
| [github-issue-workflow-operations.md](./github-issue-workflow-operations.md) | **Operations** — switch reference (#2560), dry-run/preview, migration, soak playbook, board setup, and the **`/analyse-issue` mission** (`mission=analyse`, engine intake, §Analyse mission; folded from the former `changes/analyse-issue-skill.md`) |

The [issue review with organization fields](./changes/issue-review-org-fields.md) proposal covers the pilot for reducing comments during spec review.

### Delivery contract

Delivery agents (`PR`, `light-plan`, `execute-plan`) must follow the rules in [§Delivery contract](./github-issue-workflow-behaviour.md#delivery-contract) (`busy`, `Refs #n`, Definition of Done ticks, `finish-work` / `Blocked`). Claim `start-work` and the duplicate open-PR guard are in [§Labels (v2)](./github-issue-workflow-behaviour.md#labels-v2). Light-plan and pipeline **Stage** ownership are spelled out in the delivery contract.

### Decision log

Authoritative **PIPE-*** and **PIPE-V2-*** rows (Accepted soak outcomes through soak4, REV3, holds, analyse-issue, #2560) live in [§Decision log](./github-issue-workflow-wire.md#decision-log). Change proposals under `changes/` fold accepted rows into that table.

Run D removed legacy dispatch workflows and retired superseded plan docs ([#2411](https://github.com/AgathaTrack/AgathaTrack/issues/2411)); **PIPE-V2-D-DISPATCH-001** is updated in the wire decision log.


## Cursor agent execution layer

GitHub remains the source of truth. The v2 engine (`issue-pipeline-v2.yml`) decides when to ring doorbells and launch Cursor or Claude workers; there is no label-driven `agent-dispatch` workflow after run D ([#2411](https://github.com/AgathaTrack/AgathaTrack/issues/2411)). Release automation (merge → UAT → prod) still uses the handlers below for issues the engine does not own.

### Components

| File | Purpose |
|------|---------|
| [`.github/workflows/issue-pipeline-v2.yml`](/.github/workflows/issue-pipeline-v2.yml) | Scheduled and manual pipeline v2 tick |
| [`.github/workflows/issue-agent-pr-merge.yml`](/.github/workflows/issue-agent-pr-merge.yml) | On merged PR to `main` (`pull-request-relay.yml` → `workflow_dispatch`); re-fetches PR via API → **In Main**, record expected UAT tag |
| [`.github/workflows/promote-uat.yml`](/.github/workflows/promote-uat.yml) | On push to `main` → create `uat-YYMMDD-PR#` tag |
| [`.github/workflows/deploy-uat.yml`](/.github/workflows/deploy-uat.yml) | UAT deploy + **Notify linked agent issue** job → **In UAT** or escalate |
| `execute-plan-scope.yml` (forbidden paths on all PRs to `main`; `pull_request` + `pull_request_review`; trusted `main` checkout only) | Required commit status; owner **APPROVING** review on the head clears forbidden hits without a new push ([#1980](https://github.com/AgathaTrack/AgathaTrack/issues/1980)). Fork PRs cannot receive the status (read-only token) — merge stays blocked. Guard-rail owner review on `.github/` ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478) Phase 3) backs same-repo trust now that the workflow runs on `pull_request`. |
| [`.github/scripts/agent-payload-lib.js`](/.github/scripts/agent-payload-lib.js) | Sanitized task payload + prompt |
| [`.github/scripts/agent-safety-lib.js`](/.github/scripts/agent-safety-lib.js) | Preflight + forbidden path rules (`agent-approved` / `human-reviewed` checks for launches) |
| [`.github/scripts/launch-cursor-agent.js`](/.github/scripts/launch-cursor-agent.js) | Calls Cursor Cloud Agents API v1 | <!-- pragma: allowlist secret -->
| [`.github/scripts/issue-agent-handlers.js`](/.github/scripts/issue-agent-handlers.js) | Merge + UAT / prod **Stage** transitions |

### Delivery launches (v2)

Ready issues with capacity receive a `v2:launch` doorbell from the engine. `launch-cursor-agent.js` runs the preflight in `agent-safety-lib.js`, builds a payload with `agent-payload-lib.js`, and records run metadata on the issue. Agents must run `./scripts/pre-push-changed.sh` and open a PR with `Refs #<n>` (**not** `Fixes`/`Closes`) on success.


### Safety boundaries

Encoded in the sanitized prompt **and** enforced in CI:

**Forbidden paths** (agent PR safety gate fails the PR):

- `db/migrations/**`
- `server/config/security.js`
- `infra/**`
- Any path matching `/auth/`, `/billing/`, or `/secrets?/` (e.g. `server/routes/auth/`)

**Allowed for agent PRs** (with gate hygiene): `.github/workflows/**` — update `docs/pipelines/ci-cd-gates.md` and `scripts/ci/assert-*-gate.sh` in the same PR when adding or renaming blocking jobs.

**Forbidden actions** (documented in prompt):

- Push directly to `main`
- Bypass PRs
- Access or log secrets
- Modify auth, billing, or permissions code
- Weaken CI gates to pass

Issues with `manual-only` are not auto-launched; the engine respects the same blocking labels at decision time.

### Branch and PR conventions

- Agent branches: `cursor/issue-<n>-<slug>-7a9a` (Cursor may auto-generate `cursor/...`; prompt requests this pattern)
- PRs: against `main`, body must include `Refs #<n>` (keeps the issue open; merge handler reopens if GitHub auto-closed it)

### Merge → UAT and deploy

Merge handlers, UAT tags, FTP/SSH deploy, cPanel `node_modules`, and prod promotion: **[uat-deploy-operations.md](../pipelines/uat-deploy-operations.md)**.

### Required secrets

| Secret | Purpose |
|--------|---------|
| `cursor_api_key` | Cursor User API Key (**github-actions-pawpet-automation** in Cursor dashboard) |
| `GH_PROJECTS_PAT` | Project GraphQL updates (UAT deploy is tag-triggered; no `workflow_dispatch` needed) |
| `GH_PROJECT_ID` | GitHub Project v2 node ID |
| `GH_STATUS_FIELD_ID` | Status field node ID |

Optional:

| Variable / secret | Default |
|-------------------|---------|
| `CURSOR_AGENT_MODEL` | Optional override for legacy launch workflows; when unset, launch scripts use the implementation model id from [pr-review-cost-efficiency.md §Cloud Agent model policy](./pr-review-cost-efficiency.md#cloud-agent-model-policy) (never the dashboard default) |
| `AGENT_ASSIGNEE` | `KanopeeKa` |

#### Cursor API key setup

This repository uses a **dedicated User API Key** (non-Enterprise plans do not expose separate service accounts):

1. Cursor dashboard → **API** → create key named `github-actions-pawpet-automation`.
2. GitHub → repo → **Settings → Secrets and variables → Actions** → repository secret `cursor_api_key`.
3. Verify repo access: `curl -H "Authorization: Bearer $KEY" https://api.cursor.com/v1/repositories`

#### Project IDs (org Project Pawpet)

```bash
GH_PROJECTS_PAT=ghp_... node .github/scripts/discover-project-ids.js --org AgathaTrack
```

Pick the **Pawpet** project from the script output (not **ATSupport**). Legacy user-owned boards used `--user <login>`.

### Monitoring and debugging

- **Weekly dependabot batch:** Actions → **Dependabot batch dispatch** (Tuesday cron; `workflow_dispatch` with `dry_run` for payload-only). Agent URL is written to the workflow job summary. Dispatched agents receive **`/run-as-me`** in the launch prompt (owner `gh` for merge and cleanup).
- **Pipeline v2 tick:** Actions → **Issue pipeline v2**; each run logs one summary line per tick (`scripts/issue_pipeline_v2.js`).
- **Issue comment markers:** `v2:launch` doorbells and `<!-- cursor-agent-run: {...} -->` on legacy paths store run ids
- **Cursor UI:** follow the agent URL on the doorbell comment
- **Dry run:** set `ISSUE_PIPELINE_V2=dry-run` or use workflow `workflow_dispatch` dry-run inputs

## Execute-plan v2 driver

Owner-run multi-phase programmes: [execute-plan-runtime.md](./execute-plan-runtime.md) (CLI, `tick`, tokens, workflows, secrets). **Pipeline delivery** of `Method: execute-plan` is suspended until PIPE-V2-D-CLOSE-005 phase 2 ([#2747](https://github.com/AgathaTrack/AgathaTrack/issues/2747)); use `/execute-plan` on a control issue instead.

## Smoke-test log

| Date | Issue | Note |
|------|-------|------|
| 2026-07-09 | #122 | UAT delivery path smoke test — documentation-only change validating triage → Cursor agent → PR → merge to `main` → `uat-YYMMDD-PR#` tag → UAT deploy (legacy path used `release/uat-*` branches). |
