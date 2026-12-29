---
title: Engineering personal-data inventory matrix
owner: Privacy / Engineering
audience: both
status: active
last_updated: 2026-12-29
tags: [privacy, inventory, gdpr, engineering]
---

# Engineering personal-data inventory matrix

Authoritative **engineering** inventory for Wave 1 audit findings 7–8 (issue [#3275](https://github.com/AgathaTrack/AgathaTrack/issues/3275)). Regulatory publication is **PRIV-B** ([#3283](https://github.com/AgathaTrack/AgathaTrack/issues/3283)). Do not treat this file as a legal notice.

**Evidence sources:** `db/schema/canonical.sql`, [`erasure-data-map.json`](./erasure-data-map.json), [`erasure-data-map.md`](./erasure-data-map.md), `server/lib/account/accountErasureService.js`, support retention/outbox modules, Flutter analytics/subscription clients. **`regulatory/DATA_MAP.md` and EN/FR privacy notices** were realigned with this matrix in PRIV-B ([#3283](https://github.com/AgathaTrack/AgathaTrack/issues/3283), effective **2026-12-29**).

## 1. Architecture and identifiers

| Layer | Runtime | Identifier style | Evidence |
|-------|---------|------------------|----------|
| API server | Node.js (Express), entry `server/bin/server.js`; production serve `server/bin/start.js` | UUID `users.id`, UUID FKs across `public` schema | `canonical.sql` users table (~1080+) |
| Database | PostgreSQL 16, schema `public` | UUID primary keys for users, pets (`uuid` / varchar legacy pet ids), support tickets | migrations + `canonical.sql` |
| Mobile/web client | Flutter 3.44 | Same API; local cache SharedPreferences | `flutter_app/` |

## 2. Machine-checkable erasure bindings (direct user links)

The JSON map lists **direct** bindings: FKs to `users(id)`, heuristic columns (`user_id`, `*_user_id`, `email`, `invitee_email`), plus `erasure_action` per row. Discovery is enforced by `server/test/db/erasureDataMap.test.js` using `erasureDataMapDiscovery.js` (live `information_schema` vs JSON).

**Synchronous scope:** all `bindings` rows execute inside the account erasure acceptance transaction ([`erasure-data-map.md`](./erasure-data-map.md) §Synchronous database scope).

**Asynchronous scope:** file deletes and `posthog_person_delete` jobs via `cleanup_jobs` — not held in the DB transaction.

### 2.1 Audit domains requested in audit 7

| Domain | Direct binding in JSON? | Erasure / retention treatment (engineering) |
|--------|-------------------------|---------------------------------------------|
| `audit_events` | Yes — `actor_user_id` | **Retained** row; actor anonymised (`actor_user_id` NULL, PII stripped) in transaction |
| `household_members`, `household_invites`, `household_pets` | Yes — user-linked columns | CASCADE / explicit invite email purge per JSON |
| `households` | **No direct `users` column** | **Indirect:** household exists via `household_members.user_id`; erasure uses membership departure primitives (`erasure-data-map.md` §Shared pets and households). Not a missing binding — no user FK on `households.id` |
| `people_contacts`, `people_directories`, notes tables | Yes — owner/member/user columns | CASCADE / SET NULL per JSON |
| `planned_absences`, `planned_absence_*` | Yes — `user_id`, carer/grantee columns | CASCADE / SET NULL per JSON |
| `support_tickets` | Yes — `user_id` | **CASCADE** from users; erasure also matches `reporter_email_normalised` (`erasureForUser.js`) |
| `support_attachments` | **No `user_id`** | **Indirect:** child of `support_tickets` via `ticket_id`; deleted when ticket purged (`purgeTickets.js`) |
| `support_outbox` | **No `user_id`** | **Indirect:** `ticket_id` for receipt/github_issue rows; pending rows deleted on ticket purge; `github_issue_delete` rows keyed by issue number |

**Rule:** Do not add JSON bindings for indirect-only tables unless a demonstrably incorrect direct user column is discovered.

## 3. Support processing and GitHub outbox

| Step | Behaviour | Processor / recipient |
|------|-----------|------------------------|
| Intake | `POST /api/support/tickets` → Postgres `support_tickets` + optional `support_attachments` | Agatha Track (controller) |
| Receipt email | Outbox `receipt` → SMTP | User inbox via `support@` |
| GitHub issue | Outbox `github_issue` when `SUPPORT_GITHUB_REPO` set and repo **private** | GitHub (Microsoft), private repo (e.g. AgathaTrackPrivate) |
| Disabled | No repo env → rows `disabled` | None |
| Blocked | Public repo or catalog/field failure → `blocked` | None |
| Issue body | Untrusted ticket text + allowlisted context | GitHub issue content (`issueContent.js`) |

### 3.1 Retention (implemented rules vs operational proof)

| Data | Implemented rule (code) | Operational proof |
|------|-------------------------|-------------------|
| Support tickets | Delete when `created_at` older than **12 months** (`SUPPORT_TICKET_RETENTION_SQL`) | Daily job `support_retention` in `scheduler_daily_runs` — **not verified in production** in PRIV-A |
| Screenshots | Purge attachments older than **90 days** (`SUPPORT_SCREENSHOT_RETENTION_SQL`) | Same scheduler — **not verified in production** in PRIV-A |

### 3.2 Erasure vs redaction vs deletion (GitHub)

| Action | Mechanism | Who |
|--------|-----------|-----|
| Ticket purge (retention or account erasure) | DB delete; enqueue `github_issue_delete` outbox row | Server |
| GitHub redaction | Worker sets title/body `[removed]`, label `redacted` (`redactGithubSupportIssue`) | Server API token (no delete permission) |
| Issue delete | Manual within **7 days** for `label:redacted` | Org/repo owner (INTAKE runbook — reference only) |
| Pending create/receipt outbox | Deleted with ticket | Server |

Account erasure calls `purgeSupportTicketsForAccountErasure` **before** user row delete (`erasureForUser.js`).

## 4. Analytics (PostHog)

| Layer | Configured when | Consent gate |
|-------|-----------------|--------------|
| Flutter SDK | `POSTHOG_API_KEY` dart-define non-empty (`AnalyticsConfig.isConfigured`) | `AnalyticsService.applyConsent` — capture only if `hasResponded && analyticsConsent`; `initialize(enabled: true)` only on first opt-in |
| Web snippet | `POSTHOG_API_KEY` at build (`inject_posthog_web.sh`) | `opt_out_capturing_by_default: true` in snippet; **snippet and `array.js` still injected** when key set |
| Session replay | `POSTHOG_SESSION_REPLAY` define | Honoured in `PosthogAnalyticsClient`; masked when enabled |
| Erasure | `posthog_person_delete` cleanup job | Async; tested in `posthogPersonDelete.test.js` |

See **§8 PostHog verification log** — web loads SDK stub before in-app consent when build key is set.

## 5. Subscriptions

| Vendor | Engineering evidence | Public notice drift |
|--------|----------------------|-------------------|
| **RevenueCat** | `purchases_flutter` in `pubspec.yaml`; in-app FAQ/l10n names RevenueCat | Aligned in app copy |
| **Qonversion** | Not named in engineering code paths reviewed for PRIV-A | **Unresolved** — may appear in legacy contracts; public notices name **RevenueCat** after PRIV-B |

## 6. Field-to-recipient summary (selected categories)

| Category | Storage | Primary recipients | Purpose |
|----------|---------|-------------------|---------|
| Account credentials | Postgres `users` | Agatha Track | Auth |
| Pet / health / care data | Postgres + `/uploads` | Agatha Track; shared users via `pet_access` | Service delivery |
| Audit trail | Postgres `audit_events` | Agatha Track (tiered retention job) | Security / compliance |
| Support intake | Postgres + optional GitHub | Agatha Track; GitHub processor when enabled | Support workflow |
| Analytics events | PostHog EU (if consented) | PostHog | Product analytics |
| Subscriptions | RevenueCat + app store | RevenueCat | Entitlements |

## 7. Unknowns and owner evidence

| # | Question | Status (PRIV-A delivery) |
|---|----------|--------------------------|
| 1 | `SUPPORT_GITHUB_REPO` enabled in UAT/production? | **Unresolved** — no env inspection |
| 2 | Qonversion vs RevenueCat in contracts | **Unresolved** — product/legal |
| 3 | Web PostHog network before consent | **See §8** — snippet loads; capture opted out until consent |
| 4 | Scheduler `support_retention` running in prod | **Unresolved** — ops attestation |

## 8. Disclosure evidence annex (PRIV-A P2)

### 8.1 Regulatory source vs bundled legal assets

`node scripts/sync_legal_documents.js` copies **from** `regulatory/legal/**` **to** `flutter_app/assets/legal/**` (eight pairs). CI: `_reusable-flutter-prep.yml` and `_reusable-flutter-analyze.yml` run sync before analyze; `_reusable-build-web.yml` → `build-flutter-web.sh` consumes **already-synced** `flutter_app/assets/**` (legal not re-synced in the build script unless prep ran).

**Post-PRIV-B (2026-12-29):** Regulatory sources and bundled assets were updated together via `sync_legal_documents.js --date=2026-12-29`. EN and FR privacy notices in both trees disclose **PostHog**, **GitHub** (support processor), and **RevenueCat**; §6 covers non-EU subprocessors. Pre-PRIV-B grep deltas are retained in issue #3283 for audit history only.

| Locale | `regulatory/legal` | `flutter_app/assets/legal` (after sync) |
|--------|-------------------|----------------------------------------|
| EN privacy | PostHog + GitHub + RevenueCat | Same substantive text (generated) |
| FR privacy | PostHog + GitHub + RevenueCat | Same substantive text (generated) |

### 8.2 PostHog verification log (synthetic, local)

Environment: `POSTHOG_API_KEY=phc_synthetic_test_key` + `inject_posthog_web.sh` (restored clean `index.html` after check). No production keys.

| Scenario | Web snippet | Flutter `AnalyticsService` | Network expectation |
|----------|-------------|----------------------------|---------------------|
| First visit, before consent | `posthog.init` present; `opt_out_capturing_by_default: true` | No `initialize` until consent | `array.js` request may occur from snippet loader; capture should not fire without opt-in |
| Refuse consent | Snippet loaded | `setEnabled(false)`, `reset` | No identified capture |
| Accept consent | Snippet loaded | `initialize(enabled: true)`, `enable` | Capture allowed per SDK |
| Withdraw consent | Snippet remains | `disable`, `reset` | Stops capture; snippet not removed |
| Reload after refuse | Same as first visit | Consent prefs from storage | Re-test recommended in browser with DevTools throttle |

**Legal wording (post-PRIV-B):** EN/FR §8 states a minimal web PostHog loader may be present while **event capture does not run** until in-app consent. Engineering observation unchanged: snippet loads when `POSTHOG_API_KEY` is set; capture remains opt-out by default until consent.

### 8.3 SUPPORT-TICKETING-R-022

Engineering evidence supports GitHub processor flow. **PRIV-B** published GitHub/retention wording in EN/FR notices (2026-12-29). Canonical requirement **SUPPORT-TICKETING-R-022** remains **Planned** in product docs until support owners promote Live (separate from this regulatory publication track).

## 9. Verification commands

```bash
cd server && npm run test:unit -- --runTestsByPath \
  test/support/outbox.test.js \
  test/support/retentionErasure.test.js \
  test/account/posthogPersonDelete.test.js

# Prepared disposable PostgreSQL (see AGENTS.md):
cd server && npm test -- --runTestsByPath test/db/erasureDataMap.test.js

git grep -niE 'github|posthog' -- regulatory/legal flutter_app/assets/legal
```