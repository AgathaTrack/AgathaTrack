---
title: Engineering personal-data inventory matrix
owner: Privacy / Engineering
audience: both
status: active
last_updated: 2026-12-31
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
| Web snippet | `POSTHOG_API_KEY` at build (`inject_posthog_web.sh`) | `opt_out_capturing_by_default: true` in snippet; **snippet still injected** when key set. In the tested build the browser blocks the `array.js` loader under the server CSP (§8.2). |
| Session replay | `POSTHOG_SESSION_REPLAY` define | Honoured in `PosthogAnalyticsClient`; masked when enabled |
| Erasure | `posthog_person_delete` cleanup job | Async; tested in `posthogPersonDelete.test.js` |

See **§8.2 PostHog verification log**. When the build key is set, the web snippet's `init` runs before in-app consent. In the tested build the server CSP blocks the SDK loader, so no PostHog request is sent before or after consent.

## 5. Subscriptions

| Vendor | Engineering evidence | Public notice drift |
|--------|----------------------|-------------------|
| **RevenueCat** | `purchases_flutter` in `pubspec.yaml`; `Purchases.logIn` uses AgathaTrack account UUID; erasure enqueues `revenuecat_customer_delete` | **Disabled by default (2026-12-31)** — not provisioned; without a build-time `REVENUECAT_PUBLIC_API_KEY` the app makes no SDK calls. App copy and notices still name RevenueCat; production delete **unverified** |
| **Qonversion** | Not named in engineering code paths reviewed for PRIV-A | **Resolved (2026-12-30)** — AgathaTrack confirmed it never had a Qonversion account. EN/FR privacy notices named Qonversion from 2026-07-05 until PRIV-B replaced it with **RevenueCat** on 2026-12-29 |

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
| 2 | Qonversion vs RevenueCat in contracts | **Resolved (2026-12-30)** — no Qonversion account ever existed; RevenueCat is the subscription processor (§5) |
| 3 | Web PostHog network before consent | **Answered for the tested build (2026-12-29)** — zero PostHog requests before consent. App capture calls queue only after Accept All. The server CSP blocks the SDK loader, so nothing is sent. Production CSP not verified (§8.2). |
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

**Method.** Release build of `origin/main` at `f619d28`.
- Web build: `flutter_app/scripts/inject_posthog_web.sh` with `POSTHOG_API_KEY=phc_synthetic_test_key`, then `flutter build web --release --no-tree-shake-icons --no-web-resources-cdn --dart-define=POSTHOG_API_KEY=phc_synthetic_test_key`. The tracked `web/index.html` was restored afterwards.
- Server: `cd server && node bin/start.js` with `PGDATABASE` set to a disposable database (bootstrapped with `APP_ENV=development ./e2e/scripts/bootstrap-db.sh`). `E2E` and `NODE_ENV` were unset, so the CSP from `server/config/securityHeaders.js` was active. The browser logged the `array.js` CSP violation on every load, which confirms the block.
- Browser: Chromium via Playwright, 1280×900, PostHog hosts routed locally and answered with stub responses. No real PostHog host was reached.
- Synthetic account only. No production keys and no real customer data. The database was dropped afterwards. The scripts are not committed; the commands above are the reproduction.

**Observed.** "Queue" means calls the app made against the snippet's `window.posthog` stub. The SDK never loaded in this build, so no queued call was transmitted.

| Scenario | Queue (calls the app made) | Stored consent (`consent_*` keys; web localStorage `flutter.consent_*`) | PostHog network requests |
|----------|----------------------------|--------------------------------------|--------------------------|
| First visit, no choice | empty; snippet `init` ran once | none; banner shown | 0; `array.js` load blocked by CSP |
| Reject Optional | empty | analytics `false`, responded `true` | 0 |
| Reload after reject | empty; banner not shown | unchanged | 0 |
| Accept All | `opt_in_capturing` | analytics `true` | 0 |
| Reload after accept | `opt_in_capturing`, `capture` | analytics `true` | 0 |
| Withdraw: signed in, Privacy Preferences, Analytics off, saved | after sign-in: `opt_in_capturing`, `identify`, `capture`; after save: `opt_out_capturing`, `reset`, `reset` | analytics `false`; marketing unchanged `true` | 0 |
| Reload after withdraw | empty; banner not shown | analytics `false` | 0 |

**Findings.**
- The server CSP (`server/config/securityHeaders.js`) allows no PostHog host in `script-src` or `connect-src`. The browser refuses the `array.js` loader on every page load. RevenueCat's `e.revenue.cat` requests are refused under the same CSP. In this build, no analytics event reaches PostHog from the web, consented or not. Production CSP was not verified.
- The app calls `identify` after sign-in while analytics is on. The argument contents were not recorded.
- Not run: DevTools network throttling.

**Engineering observation for the legal review.** EN/FR §8 says event capture does not run until in-app consent. The table supports that for the tested build. It does not show that PostHog receives anything, because the CSP blocks the SDK. Re-run this table against the production CSP before relying on it.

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