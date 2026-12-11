---
name: pre-push-verify
description: Run the correct pre-push verification before git push — changed-files subset during iteration, full suite before merge to main. Use when ready to push, before creating PR, or when CI failed locally.
---

# Pre-push verify

## Which script?

| Situation | Command |
|-----------|---------|
| **During agent iteration** (most pushes) | `./scripts/pre-push-changed.sh` |
| **E2E remedial shard replay** (`/e2e-debug`) | `./scripts/pre-push-changed.sh --e2e-shards 3,8` (stack must be up) |
| **Cloud agent merge gate** (Claude Code / Cursor Cloud) | `./scripts/pre-push-changed.sh` locally, then **green CI on the final head SHA** |
| **Human or integration release PR** (no cloud agent), or CI cannot run | `./scripts/pre-push.sh` (foreground, see §Full script) |
| **Unsure / touched many domains** | `./scripts/pre-push-changed.sh`; run `./scripts/pre-push.sh` only if a human asks |

## Before any push

```bash
git fetch origin main
git rebase origin/main   # or rebase onto integration parent
```

## UI-touching changes (automatic reminder)

When `./scripts/pre-push-changed.sh` detects edits under `flutter_app/lib/features/*/presentation/**`, theme, or router files, it prints a **UI touch reminder**. Complete **`.cursor/agent-kernel/protocols/accessibility.md` §Quick pass** before opening or updating the PR. Escalate to **`/ui-design-deep`** for theme, landing/auth, or multi-screen work.

## Changed-files script logic

`pre-push-changed.sh` diffs vs `origin/main` and runs:

| Changed paths | Runs |
|---------------|------|
| `server/routes/**`, `server/test/**` | Targeted or full Jest |
| `server/lib/**` | Jest |
| `flutter_app/lib/features/<x>/**` | analyze + `test/features/<x>/` (domain-scoped) |
| `e2e/**` | BDD coverage + file size gates (+ cheap gates via `scripts/ci/governance-blocking-steps.mjs`) |
| `scripts/**`, `.github/**` | Governance gates |

**E2E remedial:** `/e2e-debug` uses `./scripts/pre-push-changed.sh --e2e-shards <list>` after `./scripts/babysit_uat_bootstrap_stack.sh`. This is **not** part of normal iteration pushes.

**Local vs PR CI:** `pre-push-changed.sh` targets **feature domains** touched in the diff. PR CI currently runs **all Flutter test shards** whenever the Flutter stack runs — Phase F2 of `ci-test-depth-abc9` will align PR shards with changed domains.

**Cheap CI parity:** When Flutter/governance/docs scope applies, the script runs the same commands as CI for format, BDD priority tags and strict docs validation (registry: `scripts/ci/governance-blocking-steps.mjs`). On success it prints `parity: n/n cheap CI gates run for <sha>` — paste into the PR body. Playwright repro on streak 2: `./scripts/pre-push-changed.sh --e2e-specs <spec.ts …>` (stack on `localhost:3000`).

## Full script includes

Why cloud agents do not run it before merge: a full run is about 30+ minutes of serial work, cloud sandboxes can be suspended between turns, and a run killed mid-stage prints no exit line. CI runs the same gates on the same commit, so the merge gate for cloud agents is the changed-files run plus green CI on the final head.

- Gates from `scripts/ci/governance-blocking-steps.mjs` (full-only coverage jobs stay in CI)
- `node scripts/npm_audit_gate.js --package server` + full Jest
- `build_runner`, `flutter analyze`, full `flutter test`

## CI is authoritative

Local changed-files run saves time; CI on PR to `main` runs the full reusable test workflow. Cloud agents treat green CI on the final head SHA as the full-suite evidence and record it in the PR body. Humans and integration release PRs still run `./scripts/pre-push.sh` before merge.

## Concurrency (agents and parallel shells)

`pre-push.sh` and `pre-push-changed.sh` (including `--full`) share an **exclusive flock** via `scripts/lib/prepush-lock.sh` under `.git/prepush.lock.d`. A second invocation exits `2` with the other PID — **do not retry in a new shell until the first finishes**.

- When `./scripts/pre-push.sh` is run, run it **in the foreground** (no `| tail` / no background) so logs stream and the shell exit code matches the script. Never leave it as a background job across turns.
- **`/dependabot-batch`**: see that skill’s **Local verification ladder** — push with `pre-push-changed`, trust PR CI for Flutter shards, run preventive Playwright once, then a single `pre-push.sh` before merge. Manifest-only bumps skip the redundant full `flutter test` inside `pre-push-changed` (analyze still runs; merge gate is `pre-push.sh` + CI).

## Tool tip

When copying strings for edits, use the `read` tool — grep output may scramble tokens (see `.agents/memory/tool-output-token-scrambling.md`).
