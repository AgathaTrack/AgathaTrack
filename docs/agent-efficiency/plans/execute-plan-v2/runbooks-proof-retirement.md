---
title: Execute-plan v2 — owner runbooks, proof run, retirement
owner: Kanopee
audience: both
status: active
last_updated: 2026-12-02
tags: [agent, execute-plan, autonomy, runbook]
---
# Execute-plan v2 — owner runbooks, proof run, retirement

Part of [execute-plan-v2.md](../execute-plan-v2.md). §7 is done by the owner; §8 (WP9) and §9
(WP10) by an executor, with the owner steps marked.

## 7. Owner runbooks

### 7.1 Identity (prerequisite for the driver — B1, B6)

**Status (2026-10-15):** done with Path A — bot `pawpet-bot` is a collaborator and the repo secret
`EXECUTE_PLAN_BOT_TOKEN` is set; step 5 is pending until WP8.

**Path A — machine user with a classic PAT (default).** Fine-grained PATs cannot target a repo
owned by another personal account (`owner.type = User`, live read), so this is the available path.
1. Create a second GitHub account for the bot (GitHub permits one machine account per person).
   Its login goes into `.github/execute-plan.config.json` → `bot_login` (WP7a PR).
2. Repo → Settings → Collaborators → Add people → the bot login; accept from the bot account. A
   repo owned by a personal account has no role picker: collaborators get push (write) access.
3. Bot account → Settings → Developer settings → Personal access tokens (classic) → scopes:
   **`repo` only** (no `workflow`, no `admin:*`); expiry 90 days; put the renewal date in a calendar.
4. Repo → Settings → Secrets and variables → Actions → secret `EXECUTE_PLAN_BOT_TOKEN` = that token.
5. **Cursor Cloud identity (post–#1941):** invite `pawpet-bot` as Write on every repository Cursor touches
   and add it to the owner's GitHub Project. Dashboard secrets:
   - **`GH_TOKEN`** = `pawpet-bot` classic PAT (`repo` only) — **default** for Cloud Agents.
   - **`OWNER_GH_TOKEN`** = owner PAT — only when the user invokes **`/runasme`** (skill:
     `.cursor/skills/run-as-me/SKILL.md`). Classic PAT (fine-grained PATs are not an option here):
     scope **`repo` only** — no `workflow`, no `admin:*`, no `delete_repo` — and an expiry of 90 days
     at most. Approvals and resumes are typed by the owner in the GitHub web interface, never posted
     by an agent. **Accepted risk:** a session in owner mode holds the full owner token for that
     session; the owner opts in per message and supervises it.
   - **`BOT_GH_TOKEN`** optional legacy alias of the bot PAT; prefer a single bot value in `GH_TOKEN`.
   Plan workers and Actions-dispatched agents receive the bot token from **`EXECUTE_PLAN_BOT_TOKEN`**
   via launch `envVars` (`GH_TOKEN`, `EXECUTE_PLAN_TOKEN`, with **`OWNER_GH_TOKEN`** and **`BOT_GH_TOKEN`**
   blanked). Keep `cursor_api_key` in the `automation`
   environment once environment secrets are configured.
6. Verify from any shell with the token in `T`:
   - `curl -s -H "Authorization: Bearer $T" https://api.github.com/user | jq -r .login` → the bot login.
   - Pushing a branch that edits `.github/workflows/actionlint.yml` with this token is rejected
     ("refusing to allow a Personal Access Token to create or update workflow"). Delete the branch.
   - After WP7b: a PR merged by the bot token starts **Pre-UAT E2E** (Actions tab).

**Path B — GitHub App (driver only; workers still need Path A).** Permissions Contents RW, Pull
requests RW, Issues RW, Metadata R, Workflows **none**; install on `AgathaTrack`; secrets
`EXECUTE_PLAN_APP_ID` + `EXECUTE_PLAN_APP_PRIVATE_KEY`; the workflows mint a token with
`actions/create-github-app-token@v2` and export it as `EXECUTE_PLAN_BOT_TOKEN`; `bot_login` =
`<app-slug>[bot]`. Only worth it if PAT renewal becomes a burden.

### 7.2 Rulesets

**Guard-rail review (`.github/**`):** create ruleset **Guard-rail review** on `main` with
`require_code_owner_review` (`.github/CODEOWNERS` → `@KanopeeKa`), **no bypass actors**, enforcement
**Disabled** while actively editing workflows; switch **Active** when not touching `.github/**` and leave
Active from WP10 onward. Probe once while Active (0 required approvals still blocks without owner review).

**Execute-plan integration:** after WP8, drop the `deletion` rule from this ruleset and delete branch
`cursor/scope-probe-0000-integration-0000`. Until then, `delete_branch_on_merge` may remove
integration and phase branches after their PRs merge; the v2 driver still finds those PRs by head
ref and tolerates missing branches (see state-machine P2 and observe §4.0).

Every required context is **pinned to GitHub Actions** (`integration_id: 15368`, the id the live
`main` ruleset already uses). Without the pin, the bot's PAT could post a commit status with the
same name and satisfy the check.

**Integration branches — create** (`gh api -X POST repos/AgathaTrack/AgathaTrack/rulesets --input integration-ruleset.json`):
```json
{
  "name": "Execute-plan integration",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/cursor/*-integration-*"], "exclude": [] } },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false, "require_last_push_approval": false,
        "required_review_thread_resolution": true,
        "allowed_merge_methods": ["squash", "merge"] } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false, "do_not_enforce_on_create": true,
        "required_status_checks": [
          { "context": "ci-gate / CI passed", "integration_id": 15368 },
          { "context": "execute-plan-scope", "integration_id": 15368 } ] } }
  ]
}
```
`bypass_actors` is empty like `main`'s ruleset (live read); as repo admin you can still edit or
disable the ruleset. If the API rejects `allowed_merge_methods`, drop that key (the repo already
allows squash and merge commits). `do_not_enforce_on_create` lets the approve workflow create the branch.

**`main` — edit ruleset 18979034 "Main protection":**
`gh api repos/AgathaTrack/AgathaTrack/rulesets/18979034 > main-ruleset.json`; in the
`required_status_checks` rule add `{ "context": "execute-plan-scope", "integration_id": 15368 }`;
keep `strict_required_status_checks_policy: false` (a clean behind PR may merge; light-plan does not catch integration up to `main`). The execute-plan driver still runs `update-branch` when it observes `behind`. Reviews 0 and
`copilot_code_review`; set `required_review_thread_resolution: true` in the `pull_request` rule so
review threads must be resolved before auto-merge. `require_extra_approval_for_unattributed_changes`
is currently `true`: keep it unless WP8 step 2 shows it blocks bot PRs, then set it to `false`.
Apply with `gh api -X PUT repos/AgathaTrack/AgathaTrack/rulesets/18979034 --input main-ruleset.json`.
Verify: `gh api repos/AgathaTrack/AgathaTrack/rules/branches/main --jq '.[] | select(.type=="required_status_checks") | .parameters.required_status_checks'`
lists three contexts, each with `integration_id: 15368`. Do this only after WP8 step 1 passed.

### 7.3 Repository settings

`gh api -X PATCH repos/AgathaTrack/AgathaTrack -F allow_auto_merge=true` (currently `false`). Keep
`allow_squash_merge` and `allow_merge_commit` true (sync PRs use merge commits) and
`delete_branch_on_merge` true (snapshots are read at `init_sha`; merged PRs remain queryable by
head ref even when GitHub deletes the branch — the driver does not depend on branch refs surviving).

### 7.4 Secrets and variables

| Name | Location | Notes |
|------|----------|-------|
| `EXECUTE_PLAN_BOT_TOKEN` | `automation` env | §7.1; rotate when moving from repository scope |
| `cursor_api_key` / `CURSOR_API_KEY` | `automation` env | Cursor User API key for Actions |
| `GH_PROJECTS_PAT` | `automation` env | classic PAT (`project`, `repo`) — fine-grained PATs cannot reach user-owned Projects |
| `GH_PROJECT_ID`, `GH_STATUS_FIELD_ID` | `automation` env | from `discover-project-ids.js` |
| `E2E_BYPASS_TOKEN` | `UAT` env | pre-UAT / E2E bypass paths |
| `UAT_*` / `PROD_*` deploy secrets | `UAT` / `PROD` envs | deployment branches `main` only |
| `POSTHOG_API_KEY`, `POSTHOG_PROJECT_ID` | repository | PR CI builds; public key by design |
| `EXECUTE_PLAN_DRIVER` | repository variable | `on` \| `dry-run` \| `off` (unknown/unset → `off` fail-safe). See **Driver suspension** below. |

Keep repository-level copies of moved secrets until the #1941 PR is merged and verified; then delete repo copies (owner checklist on the PR).

#### Driver suspension (operational controls)

Pausing execute-plan automation uses **two independent controls**. Use them in this order:

| Control | Where | When to use |
|---------|-------|-------------|
| Repository variable **`EXECUTE_PLAN_DRIVER`** | Settings → Secrets and variables → Actions → Variables | **Routine** operational suspension (investigation, GitHub incident, soak without launches). |
| **Disable workflow** on [`execute-plan-driver.yml`](../../../../.github/workflows/execute-plan-driver.yml) | Actions → workflows → Execute-plan driver → … → Disable workflow | **Emergency** when the workflow must not be startable at all (for example suspected compromised runner script on `main`). |

**Do not** disable the driver workflow for day-to-day pauses. While it is disabled in the UI:

- `gh workflow run execute-plan-driver.yml` and relay dispatches from [`pull-request-relay.yml`](../../../../.github/workflows/pull-request-relay.yml) return **HTTP 422** (`Cannot trigger a 'workflow_dispatch' on a disabled workflow`), which marks relay runs failed even when review, babysit, and merge relays would otherwise succeed.
- The scheduled driver (every 30 minutes) and `workflow_run` / issue-label wakes do not enqueue new driver jobs.
- [`execute-plan-approve.yml`](../../../../.github/workflows/execute-plan-approve.yml) may still run for owner comments; after handling, it dispatches the driver workflow — that dispatch fails with the same **422** when the driver workflow is UI-disabled.

Neither control is a **cancellation** mechanism:

- The kill switch prevents **new** driver and approve handlers from performing automation work once they start and read the current variable value. It does not cancel already running workflow jobs, revoke existing authorizations, or terminate previously launched agents (Cursor cloud runs, Claude pipeline jobs, open PR workers). Inspect and stop in-flight activity separately when required.
- UI disabling prevents **new** driver workflow executions from starting; it does not cancel jobs already on the runner queue or in progress.

With the workflow **enabled** and **`EXECUTE_PLAN_DRIVER=off`** (kill switch):

- Every driver entry point (`schedule`, `workflow_dispatch`, `workflow_run`, issues) **starts** the job; `.github/scripts/execute-plan-driver.js` exits immediately with a job summary (`Kill switch is off: nothing done.`).
- The approve handler (`.github/scripts/execute-plan-approve.js`) applies the same kill switch before writes and before dispatching a driver pass.
- The **PR driver relay job** in [`pull-request-relay.yml`](../../../../.github/workflows/pull-request-relay.yml) is **skipped** when the variable is `off` or unset (same fail-safe as `normalizeKillSwitch`); it does not attempt dispatch.

With **`EXECUTE_PLAN_DRIVER` `on` or `dry-run`** and the workflow **enabled**:

- The relay runs trusted code from `main` (`.github/scripts/dispatch-execute-plan-driver-relay.js`): dispatches `execute-plan-driver.yml` with `head_ref` / `base_ref`, or exits **success** with a job summary when the workflow is **UI-disabled** (no HTTP 422 on the relay run). Unexpected API failures (permissions, auth, non-disabled 422) still **fail** the relay job.

| `EXECUTE_PLAN_DRIVER` | Driver / approve behaviour |
|-----------------------|----------------------------|
| `on` | Normal autonomous passes (subject to plan state, budgets, and STOP rules). |
| `dry-run` | Observe and log; no launches and no destructive writes (use before re-enabling after an incident). |
| `off` | Kill switch: trusted handlers exit cleanly with no automation work. |

**Expected operator outcomes** (workflow **enabled** unless noted):

| Scenario | Expected outcome |
|----------|------------------|
| Routine pause | Set `EXECUTE_PLAN_DRIVER=off`; verify the next scheduled driver run summary says kill switch off. |
| Dry-run soak | `dry-run`; confirm job summaries without launches before setting `on`. |
| Driver UI-disabled | No new driver jobs; relay **succeeds** with a controlled skip summary when variable is `on`/`dry-run`; approve dispatches may still **422** until addressed separately — follow **Reactivation after UI disable** below; prefer `off` for pause while enabled. |
| Resume after pause (workflow already enabled) | Set `dry-run`, confirm job summaries without launches; then `on`. Watch one relay + one scheduled run before relying on automation. |

**Reactivation after UI disable** (order matters — set the kill switch **before** re-enabling the workflow):

1. Set repository variable **`EXECUTE_PLAN_DRIVER=off`** (or confirm it is already `off`).
2. **Verify** the saved value in Settings → Actions → Variables (or `gh variable get EXECUTE_PLAN_DRIVER --repo AgathaTrack/AgathaTrack`).
3. **Re-enable** the Execute-plan driver workflow in the GitHub UI.
4. Wait for the next scheduled or manual driver run; confirm the job summary includes **`Kill switch is off: nothing done.`**
5. Set **`dry-run`**; confirm observe-only behaviour in job summaries without launches.
6. Set **`on`** when ready for live automation; watch one relay dispatch and one scheduled driver pass.

Skipping step 1–2 before step 3 can allow a scheduled or event-triggered driver run to perform **live** work while the variable is still `on`.

Owner: repository administrator (variable); workflow enable/disable is the same.

### 7.5 Day-to-day: approve, resume, revoke

- **Approve** a new plan: paste the exact line printed by `init` as a comment on its control issue.
  Wait for the acknowledgement comment from `github-actions[bot]`
  (`execute-plan: authorization accepted — comment … — run …`) before the plan is considered
  authorized. If a "not accepted" note appears, post the same approve/resume line again once the
  worker has finished.
- **When a run stops** (label `needs-owner`, reason in the status comment): fix the cause if needed
  (for example merge a fix to **`main`** and sync integration), then comment
  `resume-autonomous <plan_id> sha256:<same hash> until <ISO date ≤ 14 days ahead>`.
  The approve workflow removes `needs-owner` and `autonomous-revoked` when the resume is valid.
  Resume only applies to a **stopped** plan; a resume posted while a worker is still running is
  ignored with a note when the plan is already stopped, or stops the plan with `needs-owner` otherwise.
  You may still remove `needs-owner` manually if a label was re-applied before the workflow ran.
  Before resuming after a **worker-blocked** stop, remove the `execute-plan-blocked` label and the
  `<!-- execute-plan-blocked: … -->` marker from the open phase PR (the ladder still treats them
  as a stop signal until cleared).
  Scope stays the same; time and budgets restart from that comment. Changing the plan's **goal** means a new plan.
- **Out-of-scope fix the plan needs** (scope stop or `ci-budget` naming scope violations):
  - **Preferred (integration):** branch `cursor/<plan_id>-support-<phase>-<n>` → integration, body line
    `Unblocks: plan <plan_id> phase <n>` (enforced). At most one open support PR per phase; merged count
    bounded by `support_merges_per_phase` in the plan snapshot (default 3).
  - **Legacy (main):** ordinary PR **into `main`**, same `Unblocks:` line for audit only; merge, sync integration.
    Use when the fix must land on `main` first or until the integration route is retired after proof use.
  Release PRs treat paths identical to `main` as no-ops (contracts §3.3a). Until merged, hold the phase PR with
  `execute-plan-hold` if a worker would otherwise relaunch.
- **Revoke**: add label `autonomous-revoked` or comment `revoke-autonomous <plan_id>`. Auto-merge
  is disabled and the scope check turns red on every open plan PR within one driver pass.
- **Kill switch**: set `EXECUTE_PLAN_DRIVER=off` — driver and approve handlers stop acting (no launches, no destructive writes). Prefer this over disabling the driver workflow in the GitHub UI; see **Driver suspension** above.
- Maintenance: PAT renewal every 90 days.

## 8. Proof run (WP9) — the first v2 plan

**Plan id:** `proof-build-label-7f3a`. **Precondition:** WP1–WP8 done, `EXECUTE_PLAN_DRIVER=on`,
`main` quiet (no other programme merging that day). **Recommended executor for the init step:**
Cursor (it acts as the bot, which is the real path).

Facts already checked: `/backend/health` is defined inline at `server/bin/server.js:158`
(`createApp` is exported); route tests use `supertest` + `createApp(mockPool())` as in
`server/test/publicAccess.test.js`.

**Plan file `.agents/plans/proof-build-label-7f3a.md`** (exact content; replace `<date>` with the run date):
````markdown
# Proof run: UAT build label

## Goal
Prove execute-plan v2 end to end: two phases on an integration branch, one release PR to main,
Pre-UAT E2E, promotion and Deploy UAT, with no owner message after the approval comment.

## Phases

### Phase 1 — Server build label
```json
{ "allowed_paths": ["server/bin/server.js", "server/test/healthProofLabel.test.js"],
  "forbidden_paths": [], "allowed_exceptions": ["tests"], "companions": [],
  "exit_checklist": ["health proof-label test green", "pre-push-changed green"] }
```
Scope: in the `GET /backend/health` handler, add the JSON field `proof_label` with the constant
value `execute-plan-v2-proof` (keep `status: 'OK'`); add `server/test/healthProofLabel.test.js`
asserting both fields with `supertest` and `createApp(mockPool())`.
Out of scope: `/health`, any other route, any Flutter file.

### Phase 2 — Docs note
```json
{ "allowed_paths": ["docs/e2e/uat-deploy-tiers.md"],
  "forbidden_paths": [], "allowed_exceptions": ["docs"], "companions": [],
  "exit_checklist": ["docs gates green"] }
```
Scope: add one line under the section "Execute-plan v2 observes this chain":
`Proof run: proof-build-label-7f3a (<date>)`.
Out of scope: everything else.

## Proof on UAT
`curl -s https://uat.agathatrack.com/backend/health | jq -r .proof_label` prints `execute-plan-v2-proof`.
````

**Procedure**
1. Executor: create branch `cursor/proof-build-label-7f3a-init` from `main`, add the plan file, run
   `node scripts/execute_plan_runtime.js init proof-build-label-7f3a --window-days 3`. The session ends.
2. Owner: paste the printed approval line on the control issue. **From here the only human actions
   are the two drill actions.**
3. **Drill 1 — injected phase-CI failure:** add label **`execute-plan-hold`** on phase 1's PR when it is ready (or before marking ready). Push one commit to the phase-1 branch that changes the expected value in the new test. Remove **`execute-plan-hold`** when fixed. Expected: red `ci-gate` → `fix-ci` → worker launched → fixed → green → auto-merge.
4. **Drill 2 — forced turn end:** add **`execute-plan-hold`** on phase 2's PR while the draft PR exists. Cancel the Cursor agent from the dashboard. Remove the label after verifying relaunch. Expected: within 30 min the heartbeat sees a dead lease and relaunches with the handoff; phase 2 completes.
5. Expected log on the control issue: `phase:pending … phase:merged` (×2) → `sync` (only if `main`
   moved) → `release:open` → `awaiting-preuat` → `awaiting-promote` (only if the throttle skipped)
   → `awaiting-deploy` → `complete`; the issue is closed by the driver.

**Record** (final status comment + `docs/agent-efficiency/plans/execute-plan-v2/proof-run-results.md`):
launches per phase (expected p1 = 2, p2 = 2, release = 0), wall time, Pre-UAT / Deploy UAT run
URLs, tag, Cursor cost, number of human actions (expected: approval + 2 drills), every `wait` reason seen.

**Pass:** issue closed by the driver with the four evidence links; the curl prints the label; no
STOP; launches within budget. **Fail:** any STOP, any extra human action, or the window expires.
On fail: fix the cause in a normal PR, then either `resume-autonomous` (same scope) or rerun with a
new plan id (`proof-build-label-7f3b`) if the plan itself was wrong.

**UAT failure drill (separate, owner opt-in).** Default: the WP5 scenarios already cover red,
cancelled, throttle-skipped and no-op runs. Live option on a quiet day: plan `proof-uat-drill-<4>`
whose single phase makes one Playwright assertion under `e2e/` fail deterministically (`tests`
exception). Expected: release merges → Pre-UAT red, app-caused (baseline green) → `remedial` →
worker fixes the assertion on `cursor/<id>-remedial-1` → merge → green → tag → deploy →
`complete`. It blocks UAT promotion for one to two hours.

## 9. Retirement PR (WP10) — only after §8 passes

**Recommended executor:** Claude Code · **Precondition:** no open v1 plan (open `execute-plan`
issues all have a v2 snapshot).

**Code**
- Remove v1 paths: `set-phase`, `sync-runtime`, `--labels` on `gate`, `--fix-hash`, v1 schema
  routing, `checkAutonomyGate` label handling (`scripts/lib/execute_plan_artifacts.js:315`),
  `formatAgentNextStep` (`:297`); keep `gate` as an alias of `tick`.
- Delete `.agents/plans/_example.snapshot.json` (v1); pre-push validates only the v2 example.
- `scripts/babysit_uat_watch_preuat.sh` → thin wrapper around `watch-preuat`, or delete it when
  `rg -n "watch_preuat" scripts .cursor docs` finds no caller.
- `scripts/lib/execute_plan_project.js` → use the WP1 client; no `gh` left in `scripts/lib/execute_plan_*`.
- One safety gate: extend `execute-plan-scope` to all agent PRs and delete `agent-pr-safety-gate.yml`,
  or keep both and document why (owner decision recorded in the PR).
- Remove `proof_label` from the health handler (or keep it renamed `deployed_marker` on purpose).

**Docs**
- Both execute-plan skills: delete the v1 sections; the skill is the v2 loop only.
- `docs/agent-efficiency/execute-plan-instruction-stack.md`: delete the platform-override table
  and § Cloud turn mechanics; keep § v2 loop.
- `docs/agent-efficiency/autonomous-pr-policy.md`: delete the turn-boundary rows of §Execute-plan
  overrides (lines 45–51 today).
- `AGENTS.md` §Execute-plan: v2 paragraph only.
- `.agents/memory/execute-plan-autonomy.md`: delete; `MEMORY.md` keeps the v2 line.
- `docs/agent-efficiency/execute-plan-memory-1470.md`: append "2026-10: superseded — liveness and
  integrity are mechanisms (execute-plan v2); see `docs/agent-efficiency/plans/execute-plan-v2.md`."
- `docs/agent-efficiency/plans/execute-plan-v2.md`: add `Shipped: <date>` and link `proof-run-results.md`.
- Update other v1 command mentions: `rg -n "set-phase|sync-runtime|fix-hash" docs .cursor AGENTS.md`.

**Acceptance:** `./scripts/pre-push.sh` green; `rg -n "set-phase|sync-runtime|--fix-hash" --glob '!docs/agent-efficiency/plans/**' .` returns nothing; `bash scripts/validate_docs.sh` green.

**Rollback:** revert the retirement PR; v1 returns intact (it was not modified before this PR).
