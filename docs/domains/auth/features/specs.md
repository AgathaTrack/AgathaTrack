---
title: Authentication specs
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [domain,auth,specs]
domain: auth
feature_id: authentication
---

# Authentication

Sign-up, login, session refresh, password reset, and guardian profile settings (`authentication.feature`, `auth.*.spec.ts`).

## Requirements

| ID | Requirement | Status |
|----|-------------|--------|
| **AUTH-1** | Pet carers register with email and password (minimum six characters) with validation for format, mismatch, duplicate email, and password rules. | delivered |
| **AUTH-2** | Email/password login with clear errors for unknown email and incorrect password; password visibility toggle on login. | delivered |
| **AUTH-3** | Log out ends the session; subsequent API calls require re-authentication. | delivered |
| **AUTH-4** | Profile view and update from the account/profile screens. | delivered |
| **AUTH-5** | Unauthenticated shell links login ↔ sign-up. | delivered |
| AUTHENTICATION-R-001 | The role-neutral landing keeps Sign in and Create account simultaneously discoverable. At 200% text scale, localized mode labels wrap and grow without clipping; when two lines cannot fit, the modes stack instead of shrinking, truncating, or scrolling. | Live |
| AUTHENTICATION-R-002 | The web sign-in form (native HTML `#agatha-native-login` hosted in the Flutter landing card) follows browser text sizing: label, input, reset-link, validation and submit font sizes are root-relative. At 200% on a 390px viewport in English and French nothing clips, overlaps or scrolls horizontally; the Flutter platform-view slot follows the form's rendered height (`ResizeObserver`, disconnected on disposal), including when a validation error appears or clears, and all controls stay reachable through the existing vertical scroll. | Live |
| AUTHENTICATION-R-004 | Account erasure (`DELETE /api/auth/me`) accepts after the database transaction commits and enqueues async cleanup for uploads, PostHog person delete, and RevenueCat customer delete (AgathaTrack account UUID). RevenueCat deletion does not cancel Apple/Google store subscriptions. Status polling reports `steps.subscription` alongside `steps.analytics` (see ADR 0001). | Live |
| AUTHENTICATION-R-003 | Every refresh replaces the refresh token. The replaced token is accepted once more, within 10 seconds of being replaced and only while its replacement is unused, so a page load whose reply is lost does not sign the person out; the unused replacement is revoked. Any other use of a replaced token ends that session and notifies the person. A session ended by sign-out or a password change is never revived, and one being refreshed or signed in with the old password at that moment ends too. | Live |

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| Given a 390px landing viewport in English, when text is scaled to 200%, then both authentication mode labels are fully painted and remain selectable. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth mode labels wrap at 390px and 200% in English |
| Given a 390px landing viewport in French, when text is scaled to 200%, then both authentication mode labels are fully painted and remain selectable. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth mode labels wrap at 390px and 200% in French |
| Given a compact viewport where either localized mode label cannot fit in two lines, when the selector lays out, then both modes stack at full width without clipping. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth modes stack when labels cannot fit two lines |
| Given the landing mode selector, when a user changes mode with an interactive control, then the selected tab semantic state follows the active form. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth mode controls expose tab selection and switch forms |
| Given the mounted web sign-in form at 390px in English, when the root font size is 200%, then text grows, the slot contains the form before and after an empty submission shows the validation error, and the submit button is reachable. | AUTHENTICATION-R-002 | test: e2e/playwright/tests/auth.login.spec.ts#native form grows with root font size and stays inside the Flutter slot in English |
| Same as above in French. | AUTHENTICATION-R-002 | test: e2e/playwright/tests/auth.login.spec.ts#native form grows with root font size and stays inside the Flutter slot in French |
| Given a refresh whose reply never arrived, when the browser sends the replaced token again within 10 seconds, then the person stays signed in with one live session. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#accepts the previous token once when the reply was lost, leaving one live session |
| Given a replaced token, when it is used more than 10 seconds later, then the session ends. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#treats it as reuse after the window and ends the family |
| Given a replaced token already accepted once more, when it is used again, then the session ends. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#treats a second retry as reuse and ends the family |
| Given a replaced token whose replacement has been used, when it is used again, then the session ends. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#treats it as reuse once the newer token has been used |
| Given someone else retried a stolen token, when the real holder of the revoked replacement refreshes, then the session ends for both. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#catches a thief who retried: the real holder of the replaced token ends the family |
| Given a signed-out session, when its replaced token is used within 10 seconds, then it stays signed out. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#never revives a session after sign-out |
| Given a refresh in progress, when the person signs out or changes their password, then the session that refresh creates is ended too. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#ends the session a refresh is creating when sign-out lands at the same time |
| Same, when the refresh is a lost-reply retry. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#ends the session a lost-reply retry is creating when sign-out lands at the same time |
| Given another device refreshing, when the person secures their account, then that device's new session is ended too. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#ends another family a refresh is creating while the account is secured |
| Given someone securing their account, when the request succeeds, then the new password is saved and other sessions are ended together. | AUTHENTICATION-R-003 | test: server/test/account/secureAccount.test.js#saves the new password and then revokes other sessions in one transaction |
| Given a sign-in still being saved, when the password changes, then that session is ended too. | AUTHENTICATION-R-003 | test: server/test/db/refreshSessions.integration.test.js#ends a sign-in that is still being saved when the password changes |
| Given a password that changed after a sign-in checked it, when the session would be created, then it is refused. | AUTHENTICATION-R-003 | test: server/test/auth/session.test.js#refuses a sign-in when the password changes while it is being checked |
| Given account erasure is accepted, when cleanup jobs are listed for the operation, then a `revenuecat_customer_delete` job exists with payload `app_user_id` equal to the erased account id. | AUTHENTICATION-R-004 | test: server/test/db/accountErasure.integration.test.js |
| Given RevenueCat secret API key is unset, when the delete job runs, then it succeeds without an outbound call and status may report `not_configured` (same contract as PostHog). | AUTHENTICATION-R-004 | test: server/test/account/revenuecatCustomerDelete.test.js |

## User journeys

### Sign up

Pet carers register with email and password (minimum six characters). Validation covers mismatched passwords, missing email, invalid email format, duplicate email, and password rules.

### Log in

Email/password login with incorrect-password and unknown-email errors. Password visibility toggle on the login form.

### Log out

Session ends from the app; subsequent API calls require re-authentication.

### Profile

View account details and update profile fields from the profile screen.

### Navigation between auth screens

Login ↔ sign-up navigation links on the unauthenticated shell.

## Session and tokens

- Access tokens are short-lived; refresh handled centrally in `authHttpClientProvider` (see lesson: auth token refresh).
- Refresh tokens rotate on every use; the lost-reply retry is AUTHENTICATION-R-003 (`server/lib/refreshSessions.js`).
- JWT signing secret: `server/config/jwtSecret.js` — prod requires `JWT_SECRET` or `SESSION_SECRET`; non-prod uses load-bearing `default_secret` fallback for CI (see lesson: jwt-secret-dev-fallback).

## Node routes

Canonical auth API under `server/routes/auth/` (session, profile, password modules).

## Error handling

Session expiry surfaces as `SessionExpiredException` → login redirect with SnackBar — datasources must not bypass the shared HTTP client.

## Engineering rules

- All authenticated HTTP must use `authHttpClientProvider`; multipart uploads must use `client.send()` — see [.agents/memory/auth-token-refresh.md](/.agents/memory/auth-token-refresh.md).
- Non-prod `default_secret` JWT fallback is load-bearing for Jest/CI — do not throw unconditionally when unset — see [.agents/memory/jwt-secret-dev-fallback.md](/.agents/memory/jwt-secret-dev-fallback.md).

## Decision log

| ID | Decision | Rationale | Status | Date | PR |
|----|----------|-----------|--------|------|----|
| AUTHENTICATION-D-001 | Landing authentication modes use a naturally sized two-choice selector: labels wrap to two lines in equal-width tabs and stack only when two lines cannot fit. English `signIn` / `createAccount` ARB strings use sentence case and are shared by the mode selector, login/sign-up submit buttons, the forgot-password back link, the native-login bootstrap in `web/index.html`, and active BDD feature titles (aligned in the same change). | Preserves dynamic type and simultaneous discoverability without fixed-height Material tabs, text scale-down, clipping, or horizontal scrolling; one l10n source avoids tab vs button copy drift. | Live | 2026-12-01 | #2883 |
| AUTHENTICATION-D-002 | A replaced refresh token is accepted once more for 10 seconds while its replacement is unused, and the replacement is revoked. | A reload cut off after the server replaced the token signed people out. Reload to next refresh measured 0.8–1.3 s on desktop and 4.4–5.5 s on a simulated slow phone, plus the wait before the reload, so 5 s would miss slow connections. Revoking the unused replacement keeps theft detectable: whoever still holds it triggers reuse at their next refresh. A plain time window was rejected because reuse inside it would go unnoticed. | Live | 2026-12-29 | #3270 |
| AUTHENTICATION-D-004 | Account erasure enqueues `revenuecat_customer_delete` with the same account id as `Purchases.logIn`; store billing remains the user's responsibility. | GDPR Art. 17 processor cleanup without implying subscription cancellation. | Live | 2026-12-30 | #3362 |
| AUTHENTICATION-D-003 | Password sign-in, rotation and revocation of a person's refresh sessions all lock that person's `users` row first; sign-in re-checks the password hash under that lock, and every password change saves the new password and revokes in one transaction. | A revocation running during a rotation did not see the successor being inserted, so the session outlived sign-out or a password change. A sign-in that had already checked the old password could do the same. Known limit, accepted: if two requests retry the same token and the first reply arrives last, the next refresh signs the person out; returning one token to both would weaken the theft detection in AUTHENTICATION-D-002. | Live | 2026-12-29 | #3270 |
