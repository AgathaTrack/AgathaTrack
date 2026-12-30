---
title: AGENTS.md
owner: Documentation Team
audience: agent
status: active
last_updated: 2026-10-13
tags: [agent,workflow]
---
# AGENTS.md

Shared rulebook for **every** coding agent on this repo (Cursor, Claude Code, Copilot, Replit, others). Agent files
(`CLAUDE.md`, `.github/copilot-instructions.md`, `replit.md`, `.cursor/rules/*`) add only agent-specific mechanics and
link here. Before changing any instruction file: `docs/agent-efficiency/agent-instructions.md`.

**Agatha Track:** Flutter web (`flutter_app/`) + Node.js API (`server/`) + PostgreSQL. Map: `docs/architecture/index.md`.

## Operating rules (all agents)

### Precedence

When written instructions conflict, the higher one wins; then fix the losing text (a doc conflict is a PR, not a question).

1. The user's explicit instruction in the current conversation
2. Safety gates — sensitive paths (`.github/scripts/agent-safety-lib.js`), §Escalation in `docs/agent-efficiency/autonomous-pr-policy.md`
3. Active execute-plan v2 worker or driver session — §Execute-plan below
4. This file
5. Path-scoped rules (`.cursor/rules/*.mdc`)
6. Skills and procedures
7. Reference docs (`docs/agent-efficiency/`, `docs/architecture/`, `.cursor/agent-kernel/`)
8. Memory (`.agents/memory/`) — lessons only

Your product's default instructions apply except where this section narrows them.

### When to ask — critical only

Stop and ask the user **only** when one of these is true:

- An item on the §Escalation list in `docs/agent-efficiency/autonomous-pr-policy.md` (security/crypto, breaking API,
  production data migration, CI gate change, product or legal decision the canonical doc does not answer), or a
  sensitive-path change the task did not ask for.
- An action is destructive or irreversible beyond the task (data loss, production data migration, force-push to a shared branch, deleting others' work).
- The goal itself is unclear — you cannot state the outcome in one sentence.

Everything else — low confidence on in-scope work, review triage, follow-ups, minor wording conflicts between docs —
you decide, proceed, and record (PR body, issue or debt issue). Ask one question at a time, with your recommendation.

### Autonomy and merging

- Work you were asked to do includes opening the PR, pushing fixes and driving CI to green.
- **Merge** (squash, when `autonomous-pr-policy.md` §Merge gates pass) only when: the user asked you to merge or babysit that PR (invoking `/babysit`, `/babysit-plus` or `/babysit-uat` on it counts); the user invoked **`/delivery-issue`** or **`/ship-issue`** on the tracking issue (PIPE-V2-D-DELIVER-005, PIPE-V2-D-SHIP-003) — babysit and merge only PRs the run opened whose author is a pipeline login or listed in the issue's merged `prAuthors` set; an active execute-plan v2 worker/driver session requires it; or `/light-plan`, `/e2e-debug`, `/dependabot-batch`, an **issue-pipeline delivery** (`Method: PR` in Ready 2, engine-dispatched), or a **sprint integration** PR you coordinate under `/spawn-sprint-agents` is in an **active session**, and then only for PRs that programme owns per `autonomous-pr-policy.md` §Driver routing (`/e2e-debug` and dependabot-batch: merge via `/babysit-uat` when the skill says so; light-plan, pipeline, and most sprint PRs: `/babysit-plus`); or a PR of the current authorized implementation task (the user asked for the change), or one a handoff mechanism assigns to you (`autonomous-pr-policy.md` row 15). Otherwise the user merges.
- **Deliver vs babysit scope:** a PR of the current authorized task (the user asked for the change) or one a handoff mechanism assigns to you runs **`/babysit-plus`** through squash merge by default, with no extra merge instruction, when gates pass (`autonomous-pr-policy.md` row 15). Agent authorship alone is not authority. Execute-plan, pipeline, programme and Stage rules keep their own drivers and guards. The merge runs the claim, gate, recheck and SHA-pinned squash of `merge_coordinated` (`scripts/universal_babysit.sh`), all bound to one head SHA captured first. The default covers standalone and issue-linked PRs (see [driver routing](docs/agent-efficiency/autonomous-pr-policy.md#driver-routing)). Recoverable results are WAIT or REMEDIATE. A guard refusal or a step that cannot run is BLOCKED, never reported as merge-ready. These gates bind babysit-family routes only; execute-plan v2 and the other specialized drivers keep their own gates. Plain **`/babysit`** stops at merge-ready per `.cursor/skills/babysit/SKILL.md`. Do not hand off with "merge when you are ready". Cloud CI or review subscriptions while babysit+ is in scope are **continue signals**, not session end. The [Actions wait pilot](docs/agent-efficiency/pr-review-cost-efficiency.md#actions-wait-pilot) may park an engine delivery turn after GitHub confirms the handoff for its current PR head.
- One validated push per logical fix (`./scripts/pre-push-changed.sh` first) — every push costs full CI minutes. No push for comment/label-only changes.
- An active `/light-plan` continues through squash-merge of its release PR, `finish-work --pr <merged release PR>` on the tracking issue, and DoD ticks. Pending CI is not a final message. Next action: `.cursor/skills/light-plan/SKILL.md` §Release.

### Reporting

- Evidence goes in the PR body (and the control issue for plans), not only in chat.
- Final message: outcome, verification run, docs updated (or why not), blockers. Do not end with an optional offer or a question unless it meets *When to ask*.

### Execute-plan (v2)

v2 plans: `env -u OWNER_GH_TOKEN -u BOT_GH_TOKEN node scripts/execute_plan_runtime.js tick <plan_id> --json --actor agent` decides; workers do
one agent action per launch and end the turn when the decision `actor` is `driver` or `stop` is set.
`gate` is an alias of `tick`. Spec: `docs/agent-efficiency/plans/execute-plan-v2.md` (shipped 2026-11-01).

### Cursor model (cost)

**Never use `composer-2.5-fast` or any Composer 2.5 “fast” SKU** on this repo — implementation, babysit, execute-plan, pipeline, or manual Cloud Agent sessions. Use **`composer-2.5`** only unless the user explicitly requests a different non-fast model for a one-off task.

- Do not pick “Composer 2.5 fast” in the Cursor UI when starting agents.
- Do not pass `composer-2.5-fast` on Task subagents or API launches.
- Automated launches enforce this via `scripts/lib/cursor_implementation_model.js` and post-launch `assertCursorLaunchServedNotFast` in `launch-cursor-agent.js` / `execute-plan-launch.js` (polls GET metadata, then fails closed on fast or when the served SKU cannot be verified). Repo config is gated by `scripts/check_cursor_fast_model_ban.js`.
- Full policy: [`docs/agent-efficiency/pr-review-cost-efficiency.md`](docs/agent-efficiency/pr-review-cost-efficiency.md) §Cloud Agent model policy.

## Toolchain

- Flutter 3.44.0 (`/opt/flutter/bin` on Cursor Cloud), Node 22, PostgreSQL 16 (`psql`)
- Cursor Cloud image, rebuild steps and version gate: `docs/engineering/cursor-cloud-environment.md`

### PostgreSQL (start each session)

```bash
sudo pg_ctlcluster 16 main start
```

Dev DB defaults (no `.env` needed): `agatha_db`, user `user` / password `password`, `localhost:5432`. The role and
database must exist first (cloud images and the Claude Code `agathatrack` environment create them).

**Schema:** empty database → `APP_ENV=development ./e2e/scripts/bootstrap-db.sh` (canonical snapshot + migration ledger; it refuses unless `APP_ENV` is non-production; never `migrate.js up`
on an empty DB). Existing database → `cd server && node scripts/migrate.js up`. Do not use `gen_random_uuid()` in SQL —
generate UUIDs in code.

### Running the backend (single-origin E2E)

```bash
cd server && PGUSER=user PGPASSWORD=password PGHOST=localhost PGPORT=5432 PGDATABASE=agatha_db node bin/start.js
```

Use `bin/start.js` (not `npm start`). Serves Flutter web build at `http://localhost:3000/` with API at `/backend`.

### Pre-push

| When | Command |
|------|---------|
| During iteration | `./scripts/pre-push-changed.sh` |
| Before merge (any PR) | **CI green on the PR head SHA** with `ci-gate / CI passed` present (`docs/agent-efficiency/autonomous-pr-policy.md` §Merge gates). Run `./scripts/pre-push-changed.sh` before push when practical — advisory, not a merge substitute. |
| Before merge of an integration/release PR or a merge-gate tooling change | CI `ci-full` on the head SHA plus applicable checks green; run `./scripts/pre-push.sh` locally when touching full-scope paths (recommended; merge still requires CI). |

Full human checklist: `CONTRIBUTING.md`.

### Flutter

```bash
cd flutter_app && dart run build_runner build --delete-conflicting-outputs   # when mocks change
cd flutter_app && flutter analyze --no-fatal-warnings --no-fatal-infos
cd flutter_app && flutter test --concurrency=4 --exclude-tags=integration
```

Web build: `flutter build web --release --no-tree-shake-icons`

### Backend tests

From `server/`:

- `npm run test:unit` — active suites **without** `server/test/db/` (no live PostgreSQL)
- `npm test` — full **active** suite including DB integration tests (PostgreSQL must be up; align `PG*` and `DATABASE_URL`)
- `npm run test:frozen` — **manual** frozen-domain subset only (`jest.config.frozen.cjs`), not every ignored frozen test

### Calendar dates

User-facing dates are calendar days (`YYYY-MM-DD` on the wire). See `docs/architecture/calendar-dates.md`.

### Cursor Cloud GitHub identity

On **Cursor Cloud**, default `gh`/API identity is **`pawpet-bot`** (dashboard **`GH_TOKEN`** = bot classic PAT, **`repo` only**); git pushes and Cursor-created PRs always go through the Cursor GitHub App. GitHub Actions agent launches pass the bot token via **`EXECUTE_PLAN_BOT_TOKEN`** → Cursor `envVars`.

- **Owner mode:** user must opt in with **`/runasme`** — follow `.cursor/skills/run-as-me/SKILL.md` and use **`OWNER_GH_TOKEN`**.
- **Policy and secret layout:** `.cursor/skills/cloud-github-identity/SKILL.md` · `docs/engineering/cursor-cloud-environment.md`.

## GitHub issues

Agents comment, edit issue bodies, set `busy` and write `Blocked` (when giving up or escalating). On
**AgathaTrack/AgathaTrack**, the org field `Stage` is pipeline state: once `ISSUE_PIPELINE_V2=on`, the **engine** and
**humans** own almost all `Stage` transitions; until then (bootstrap) an agent may move `Stage` for a transition it has
satisfied, citing the table row and evidence in a comment. Under `on` the **engine** makes every `Stage` transition, including the **`/analyse-issue`** intake (Backlog → To do
under `mission=analyse`; PIPE-V2-D-ANALYSE-003, revised 2026-11-26). Spec, review, and delivery lane agents never write
`Stage`; In analysis → Ready and all delivery/release stages stay
engine-only. On **AgathaTrackPrivate** support issues (Support Bug / Support Question), set **`Support Stage`**
(not `Stage`). Agents cannot write the Project `Status` field (no Projects write on agent tokens). Agents never write org **`Stage`** on v2-owned issues (including `/runasme`). Say **Stage observed = X** unless a matching engine `pipeline_v2_applied` transition is recorded. Delivery mutations on v2-owned issues go through `scripts/pipeline_delivery_guard.js` at supported CLI gates; orchestrators supervise only (PIPE-V2-D-CLOSE-003). In every PR for an
issue, write `Refs #n`, never `Closes`. Exception: non-blocking acceptance nit PRs name the parent in prose only (PIPE-AAT-D-021).

**PRs into `main` with `Refs #n`:** put exactly one delivered issue in the PR **title** as `(#n)` (the squash subject on `main`). Other references in the title or body are contextual only. If the PR does not complete that issue, add a body line exactly `Delivery: partial`. Dependabot and PRs into integration branches are exempt. Enforced by `scripts/check_pr_delivery_title.js` and the babysit merge gate; see GITHUB-ISSUE-WORKFLOW-R-008.

```bash
node scripts/github_issue_workflow.js start-work --issue <n> --body "Work started …"
node scripts/github_issue_workflow.js comment --issue <n> --body "…"
```

Full lifecycle: `docs/agent-efficiency/github-issue-workflow.md`.

## Policy index

| Topic | Home |
|-------|------|
| Execute-plan v2 (`tick`, driver, babysit+ / babysit-uat) | `.cursor/skills/execute-plan/SKILL.md` · `docs/agent-efficiency/plans/execute-plan-v2.md` |
| Pre-PR self-review, review triage (only Copilot and Codex are needed on any PR; Bugbot retired) | `.cursor/rules/pr-hygiene.mdc` · `docs/agent-efficiency/pr-review-cost-efficiency.md` |
| One outcome per PR, snag ladder, zero untracked debt | `docs/agent-efficiency/atomic-pr-policy.md` |
| Canonical docs (product spec) | `docs/domains/documentation/standards.md` · canonical-docs skill |
| Branch targets (single-agent → `main`; sprints and execute-plan → integration `base_branch`) | `.cursor/rules/merge-policy.mdc` |
| Halt, escalation, merge gates, debt issues | `docs/agent-efficiency/autonomous-pr-policy.md` |
| CI cost (batch pushes, integration programmes) | `docs/agent-efficiency/pr-review-cost-efficiency.md` § GitHub Actions minutes |
| File size ≤500 lines · BDD gate | `node scripts/check_file_size.js` · `node e2e/scripts/check_bdd_coverage.js --report-only` |
| Single backend (Node.js only, no Dart in `server/`) | `.cursor/rules/single-backend.mdc` |
| UAT pipeline (pre-UAT E2E gates promotion) | `docs/e2e/uat-deploy-tiers.md` |
| Memory (lessons only) · sprint log | `.agents/memory/MEMORY.md` · `docs/debt/refactoring-log.md` |
