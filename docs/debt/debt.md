---
title: Open debt register
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-16
tags: [debt, deferred, tech-debt]
---

# Open debt register

**OPEN items only.** When work ships, remove the row — decisions belong in domain `features/` or architecture docs; history lives in PRs and [/docs/debt/refactoring-log.md](./refactoring-log.md).

**How to file:** add a row here (or open a GitHub issue for schedulable work). Domain agents may reference this table from `changes/deferred.md` pointers.

| Domain | PR | Type | Priority | Description |
|--------|-----|------|----------|-------------|
| architecture | #1545 | tech debt | P3 | DEBT-ARCH-CYCLE (residual): 35 baselined feature edges and 3 R4 exceptions into the `care_item` leaf remain; barrel exports cannot be removed without R1/R5/R6 violations (P1 decision table in `docs/architecture/care-item-cross-feature-imports.md`). Structural split deferred to ARCH-G |
| pet_care | #1823 | tech debt | P3 | Deduplicate **Change date** / **Skip** / Mark done controls in `care_item_dates_section.dart` vs Needs attention rows — leaf screen is canonical (D-CIE-037) |
| pet_care | — | tech debt | P2 | `publicError(err, msg)` returns a string — add `sendPublicError(res, err, msg)` wrapper or ESLint ban on `publicError(res` (D-AWAY-013; AW-EMERGENCY fixed the two `careContext` call sites) |
| pet_care | — | tech debt | P3 | `timestampToIso()` helper in `calendarDate.js` — adopt repo-wide (17 call sites across 10 files); AW-0 scopes to `plannedAbsence.js` only |
| pet_care | — | bug | P2 | Caller-attributed writes on GET: `GET /api/pets/:id/care-safeguards` (`syncPetSafeguards`, `safeguardsService.js`), `GET /care-recommendations` (`syncPendingRecommendations`, `syncPetRecommendationsToInbox`) and `GET /welfare-suggestions` (`syncPetWelfareSuggestions`) write rows as the caller. R-038 (#3024) allows only system-actor reconciliation through `ensureFresh` within a time budget. Fix under #3024; #3030 is the later read-time retirement follow-up |
| pet_care | — | tech debt | P2 | Day-sheet Done on the care calendar (CARE-CALENDAR-R-022) has no Gherkin scenario or Playwright journey: `care_calendar.feature` covers the dashboard tab, open-date and absence-overlay paths only. Add `@bdd` coverage for complete-from-day-sheet |
| platform | — | tech debt | P1 | PostHog authorized URLs for prod (`https://prod.agathatrack.com`) |
| platform | — | tech debt | P2 | PostHog authorized URLs for UAT — confirm `https://uat.agathatrack.com` listed |
| platform | — | tech debt | P2 | Server PostHog person deletion on account erase (needs cPanel env vars) |
| platform | — | tech debt | P2 | Extend `audit_events` to org/sharing/foster routes (auth, pets, health partial) |
| platform | — | tech debt | P2 | Cron: `audit-retention.js` on prod/UAT — schedule daily |
| platform | — | tech debt | P2 | Uptime monitoring on `/health` (e.g. Uptime Kuma) |
| platform | #48 | tech debt | P2 | Mirror PostHog / audit retention in FR privacy notice (EN done) |
| platform | — | tech debt | P2 | Automated retention jobs (notifications, tokens) — documented, not coded |
| platform | — | tech debt | P2 | Complete `INTERNAL_GDPR.md` placeholders (DPO, DPAs, incident response) |
| platform | — | tech debt | P2 | Document PostHog env vars in deploy runbook (`docs/ops/observability.md`) |
| platform | — | tech debt | P3 | `$pageleave` events in web PostHog snippet (optional) |
| platform | — | tech debt | P3 | PostHog reverse proxy `/ingest` — defer on cPanel until infra allows |
| platform | — | tech debt | P3 | Session replay opt-in sub-toggle with strong masking |
| platform | — | tech debt | P3 | PostHog group analytics for organizations |
| platform | — | tech debt | P3 | Support query UI for audit lookup (internal admin route) |
| platform | — | tech debt | P3 | Consent preferences server-side record (client-only banner today) |
| platform | — | tech debt | P3 | Playwright E2E — consent + PostHog smoke |
| platform | — | tech debt | P4 | BDD scenarios for observability (optional Gherkin) |
| platform | — | refactor | P3 | Navigation v2 shell migration backlog (execute-plan `ui-navigation-v2-14ee`) |
| platform | — | tech debt | P4 | Remove legacy `npm run test:mocha` when no local scripts depend on it |
| platform | — | tech debt | P4 | Executable Cucumber BDD runner (Gherkin exists; Playwright is executor) |
| shelter | — | tech debt | P2 | Extend `audit_events` to org admin routes and file uploads |
| shelter | — | deferred decision | P3 | Org pet timeline — remove-event + ending notifications (Sprint 6.3 defer) |
| shelter | — | tech debt | P3 | Help FAQ copy still references legacy nav chrome — update after shell migration |
| fostering | — | tech debt | P2 | Extend `audit_events` to foster placement routes |
| sharing | — | tech debt | P2 | Extend `audit_events` to share-link routes |
| notifications | — | tech debt | P2 | Automated notification row retention (90-day policy documented, not coded) — v2 PR1 implements archive; hard-delete blocked on `audit_events` coverage (N5) |
| notifications | v2 PR8 | blocked | P2 | Subscription notices A7–A11 need a server entitlement source; blocked on billing-provider decision |
| subscription | — | deferred decision | P2 | `subscriptions.feature` Playwright E2E — billing provider TBD (not RevenueCat) |
| subscription | — | tech debt | P3 | RevenueCat UAT sandbox wiring — blocked on billing provider decision |
| pet_profile | — | tech debt | P4 | Rename `pet_profile_app` package (large cosmetic rename) |
| pet_profile | — | tech debt | P4 | `family_events_controller.dart` stub not wired — use foster placements |
| health_tracking | — | refactor | P4 | Optional frequency/recurrence widget extract from health entry form |
| vet | — | tech debt | P3 | Dedicated Playwright `vet.*.spec.ts` if CI scope needs explicit journey |
| help_about | — | tech debt | P3 | FAQ navigation copy update when shell migration completes |
| weight_tracking | — | tech debt | P3 | Playwright weight form stability (Flutter web fill timing) |
| weight_tracking | weight-unify | tech debt | P3 | **UAT demo data:** add a pet with a weigh-in due today, a user whose `weight_unit` is `lb`, and a weight that already counted as a weigh-in, so reviewers can exercise "Counts as" without API setup (`docs/e2e/uat-demo-data.md` + seed scenario). E2E specs seed through the API and are unaffected |
| weight_tracking | weight-unify | tech debt | P3 | **Terminology:** add *weigh-in* / *pesée prévue* / *routine de pesée* (and the Record weight vocabulary) to `docs/design/terminology.md` |
| weight_tracking | weight-unify | tech debt | P4 | **Unit preference carry-over:** the old per-device `pet_<id>_weightUnit` setting (`lb`) is not copied to the user's `weight_unit` — those users see kg once and must switch again. Low impact while there are no installed users; do a one-time copy then delete the local keys if that changes |
| weight_tracking | weight-unify | tech debt | P4 | **Analytics:** no event when a weight that counted as a weigh-in is undone (`weight_save_fulfilled` / `weight_save_not_counted` / `weight_fulfil_check_timed_out` / `weigh_in_skipped` exist) — needed to see whether the default "Counts as" is being reverted |
| platform | ARCH #1446 | tech debt | P2 | **I1 / D20:** entrypoint README↔export checker; narrow public feature barrels (`health_tracking`, `people`, `pet_profile` wide re-exports vs README surfaces) — audit `active-codebase-completion-e41f.audit.md` §5 I1 |
| platform | ARCH #1446 | tech debt | P2 | **Batch K residuals:** 10/20 K-extracted widgets without dedicated tests; route/build size overruns (`registerFamilyEventsRoutes`, weight router, `manage_events_filter_dimensions.dart`, long `build` methods) — see K `metrics-headline.md` |
| platform | #1706 | tech debt | P2 | Trunk Playwright shard failures on post-K `main` (e.g. guardian dashboard care preview) — product CI; **not** ARCH programme exit 9 (evidence: pre-UAT run 653 on K merge `58427e42`) |

## Type legend

| Type | Meaning |
|------|---------|
| **tech debt** | Known gap; fix when scheduled |
| **deferred decision** | Product choice parked — implement when decision locks |
| **refactor** | Modularization or cleanup without user-visible feature |
| **other** | Ops, docs, or tooling (use sparingly) |

## Changelog

| Date | Change |
|------|--------|
| 2026-10-07 | ARCH spirit-aligned closeout — Tier 3 + residual Batch K tracked as debt (#1446 audit Path A-lite) |
| 2026-08-23 | Wave 5 phase 4 — consolidated open rows from `deferred.md`, `refactoring-debt.md`, and domain `changes/deferred.md` |
