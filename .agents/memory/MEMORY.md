# Agent memory index

Institutional knowledge for cloud agents. Domain workflows live in **Skills** (`.cursor/skills/`).

**Lessons only.** Memory holds agent lessons (tooling, environment, test-harness and process traps). Product rules — behaviour, requirements, decisions, terminology — live in the canonical doc (`docs/domains/documentation/standards.md` rule 10). Do not add a product rule here; if you find one, move it with `/canonical-docs sync` (backlog: `scripts/docs-memory-backlog.json`).

## Skills (prefer these for workflows)

**Framework:** `docs/engineering/cursor-agent-framework.md` · Router: `.cursor/agent-kernel/ROUTER.md`

**Documentation duty (Cursor + Claude Code):** canonical doc = product spec; sync before verification on every behaviour change — see `CLAUDE.md` § Documentation duty (every turn) · `/canonical-docs`

### Tier 1 (normal use)

| Skill | Use for |
|-------|---------|
| `/execute-plan` | Multi-phase autonomy — `docs/agent-efficiency/plans/execute-plan-v2.md` |
| `/babysit-plus` | Bounded autonomous PR work |
| `/babysit-uat` | Final merge to `main` + pre-UAT E2E |
| `/e2e-debug` | Pre-UAT remedial loop |
| `/ui-design-deep` | Flow/theme/multi-screen design |

### Tier 2 (internal/advanced)

| Skill | Use for |
|-------|---------|
| `/split-flutter-screen` | Screen extraction |
| `/add-bdd-playwright-scenario` | Gherkin → Playwright |
| `/spawn-sprint-agents` | Parallel sprint coordination |
| `/pre-push-verify` | Which tests to run |
| `/dependabot-batch` | Weekly dependency batch |

### Tier 3 (Router protocols — do not invoke)

`ui-check` → `.cursor/agent-kernel/protocols/accessibility.md` · `single-backend-route-change` → `.cursor/agent-kernel/protocols/api-contract.md` · `security-error-audit` → `.cursor/agent-kernel/protocols/security.md`

## Design (UI/UX)

- Map: `docs/design/index.md` — tier 0 everyday rules, Router `accessibility` protocol, `/ui-design-deep`
- **UI rework plan:** `docs/design/plans/ui-rework-plan.md` (phases 0–7)
- True North: `docs/design/true-north.md`
- Copy tone: `docs/design/copy-tone.md`
- Terminology: `docs/design/terminology.md`
- **People (Contacts) shipped (2026-10-05):** typed `features/people` façade, boundary architecture tests, pet relationships as source of truth; legacy `features/vet` client removed; integration E2E in `people-integration.spec.ts`. Docs: `docs/domains/people/README.md`, labels in `docs/design/terminology.md` § People directory.
- Principles (visual, deep only): `docs/design/principles.md`
- Frozen domains removal (2026-11): [frozen-domains-removal-2026-11.md](frozen-domains-removal-2026-11.md)
- Theme: `flutter_app/lib/core/theme/app_theme.dart` → `docs/design/tokens.md` (Phase 0)

## Domain semantics (memories)

- **D-ACP-001:** Care-period projection now materialises pre-window open occurrences on the away plan (overdue / due before absence) instead of `indeterminate_pending` or silent omission — see [away-care-planning-decisions.md](/docs/domains/pet_care/changes/away-care-planning-decisions.md#d-acp-001--an-open-occurrence-with-a-known-date-is-always-visible-on-the-away-plan-amends-d-away-007-corpus-case-from-completion-overdue-before-window).
- [Auth token refresh + retry](auth-token-refresh.md) — authed API calls must use authHttpClientProvider (refresh+retry on 401); AuthService stays unwrapped; AppLocalizations.of(ctx) is nullable.
- [Local-first cache & remote sync](local-first-sync.md) — server is source of truth; never re-push local-only rows on read (resurrects deleted data); create rolls back + rethrows on remote failure.
- [Flutter web password-manager autofill](flutter-web-password-managers.md) — CanvasKit paints fields on canvas so extensions (Proton Pass) can't autofill; fix is a native HTML form in index.html bridged to Dart.
- [Tool-output token scrambling](tool-output-token-scrambling.md) — grep/bash can mangle source tokens in file content (e.g. weight→ln); read tool shows truth, edits use real tokens.
- [Care item completion semantics](health-entry-completion.md) — occurrences are the source of truth; every active planned item always has a real open occurrence (D-CSM-019); Fixed schedule vs After it's done; complete never asks (missing choices fall back to the remembered choice or keep); `next_due_date` is a read-only cache.
- [Care schedule status source (EX-11)](care-schedule-status-source.md) — production UI uses server `HealthEntry.schedule` (`CareItemSchedule` + `as_of`); device-clock `next_due_date` fallbacks are for tests and unsaved drafts only.
- **Gap-close remedial (2026-10-05):** Post-review plan `care-gap-close-remedial-50b4` landed in [#1650](https://github.com/KanopeeKa/AgathaCheck/pull/1650) — occurrence screen ⋯ menu for Postpone / Plan another date (v4 §18.6.4), care sheets pass `as_of` + default plan-another date, finished one-off planned edits preserve `completed_on`, BDD gate excludes header-only mappings. Open follow-up: #1476 (decideDone schedule context).
- [Pet Care mobile completion](guardian-mobile-completion.md) — compact dashboard completion keeps a reversible list-level preview while the server remains authoritative (legacy filename).
- [Care dose selection compatibility](care-dose-selection-compatibility.md) — pair single-date dashboard confirmation with same-day multi-dose selection when verifying legacy routing.
- [Canonical product name](canonical-product-name.md) — use AgathaTrack in current product UI and copy; AgathaCheck is the legacy name.
- [Shelter terminology and evolving design](shelter-terminology-and-evolving-design.md) — pointer to active vocabulary; Shelter workspace removed from product.
- [JWT secret dev/test fallback](jwt-secret-dev-fallback.md) — keep the prod-gated 'default_secret' fallback; CI/Jest sign tokens with it and workflows set no secret.
- [Error-leak redaction patterns](error-leak-redaction-patterns.md) — grep err.message + e.toString() + $e + details on the backend; one pattern misses sites. Also: `/security-error-audit` skill.
- [Localization & enum .label](localization-enum-labels.md) — "fully localize" must also map enum `.label` getters (dropdowns/displays) to ARB keys, not just inline literals.
- Replit operating rules now live in `replit.md` (Replit mechanics) + `AGENTS.md` (shared rules).
- [Flutter pub cache Matrix4 quirk](flutter-pubcache-matrix4.md) — `flutter test` failing inside the SDK's painting lib (Matrix4/Vector4 undefined) = stale cache; run `flutter pub get` first.
- [Accessibility nodes stale under a closing dialog](flutter-semantics-under-closing-dialog.md) — buttons on screen but missing from semantics after a picker closes; await the route's `completed` before resizing.
- [Replit Flutter preview compatibility](replit-flutter-preview-compatibility.md) — preview toolchain can lag the app’s Dart requirement; never treat an older CI bundle as current-source visual verification.
- [Cloud container bootstrap](cloud-container-bootstrap.md) — one-pass prerequisite check; `bootstrap-db.sh` for an empty DB; no destructive step inside a long run; report checks the container cannot run.
- [Replit test runtime](replit-test-runtime.md) — keep disposable PostgreSQL alive across shell calls; supply Nix libraries to the matching Playwright browser.
- [GitHub API publishing fallback](github-api-publish-fallback.md) — when shell Git auth is unavailable but GitHub OAuth works, publish a verified branch through guarded Git data API calls.
- [Mockup sandbox hygiene](mockup-sandbox-registration.md) — use managed sandboxes; keep nested installs artifact-scoped and prevent verification builds from dirtying tracked dist output.
- [Body-supplied organization_id validation](body-supplied-org-id-validation.md) — pet create/update must verify caller is in organization_users before persisting org_id; backend enforces 403 on non-member.
- [UAT live E2E & deploy triage](uat-live-e2e-triage.md) — migrations/ownership, auth bypass, **`E2E=1` required on UAT Node**, API seed-before-login, 500/401/429 symptom map; full runbook `docs/e2e/uat-live-operations-runbook.md`.
- [UAT deploy tiers (pre-E2E pipeline)](../../docs/e2e/uat-deploy-tiers.md) — pre-uat-e2e → promote → light deploy; nightly live WAF E2E advisory
- [UAT WAF + queue lessons (Jul 2026)](../../docs/e2e/uat-waf-queue-lessons.md) — WAF helpers for `uat-live-e2e.yml` only; **CI IP whitelist not available**
- [Frozen domains removal record](../../docs/engineering/frozen-domains/README.md) — Shelter/Fostering code removed Nov 2026; tag `pre-frozen-domains-removal-2026-11` for recovery; boundary script + `manifest.json` kept until owner CI PR

## Quick references

- **Active codebase programme gates (2026-10-06, Batch K):** Mandatory `withTransaction` for active server mutations (`server/test/architecture/transactionOwnership.test.js`); cross-feature imports enforced by `node scripts/check_feature_imports.js` rules **R1–R8** (acyclic graph — metrics SCC **0**); Flutter/server **coverage ratchets** and domain threshold in `docs/engineering/active-codebase-baseline/`; file size blocking includes `server/lib` + `server/services` with `scripts/file-size-allowlist.json`. Review closure: `docs/architecture/reviews/active-codebase-review.md` (`status: implemented`).
- **Experience program:** Pet Care is the only active workspace; “Organisation”, “Guardian”, and “Shelter” in code or docs are legacy naming — see [terminology.md](/docs/design/terminology.md) and [pet_care README](/docs/domains/pet_care/README.md).
- **Execute-plan v2** — liveness and integrity are mechanisms (`tick`, driver, scope check); spec and shipped proof run: [execute-plan-v2.md](../../docs/agent-efficiency/plans/execute-plan-v2.md) · [proof-run-results.md](../../docs/agent-efficiency/plans/execute-plan-v2/proof-run-results.md)
- **Execute-plan integration PR branch names** — PRs **into** `cursor/<plan>-integration-*` must be `cursor/<plan>-p<n>`, `main` (sync), or `cursor/<plan>-sync-<n>` (sync-resolve). Any other head (e.g. `cursor/unblock-pr-*`) is scope `unsupported` (#2029). To merge `main` plus an in-plan file fix while release is open, use **sync-resolve** (`#2084` skips files identical to `main`); do not open ad-hoc integration PRs.
- Domain map: `docs/architecture/index.md`
- Efficiency plan: `docs/agent-efficiency/plans/agent-efficiency-plan.md`
- Pre-push: `./scripts/pre-push-changed.sh` (iteration) · `./scripts/pre-push.sh` (optional full run) · merge gate is CI on the PR head
- PR hygiene: pre-PR self-review + Copilot review (Bugbot retired) — `docs/agent-efficiency/pr-review-cost-efficiency.md`
- PR reviews: fix valid Copilot/human feedback **in the same PR** before merge — no follow-up debt for locator/assertion hardening.
