---
title: Authentication specs
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-09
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

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| Given a 390px landing viewport in English, when text is scaled to 200%, then both authentication mode labels are fully painted and remain selectable. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth mode labels wrap at 390px and 200% in English |
| Given a 390px landing viewport in French, when text is scaled to 200%, then both authentication mode labels are fully painted and remain selectable. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth mode labels wrap at 390px and 200% in French |
| Given a compact viewport where either localized mode label cannot fit in two lines, when the selector lays out, then both modes stack at full width without clipping. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth modes stack when labels cannot fit two lines |
| Given the landing mode selector, when a user changes mode with an interactive control, then the selected tab semantic state follows the active form. | AUTHENTICATION-R-001 | test: flutter_app/test/core/branding/landing_auth_card_tabs_test.dart#auth mode controls expose tab selection and switch forms |
| Given the mounted web sign-in form at 390px in English, when the root font size is 200%, then text grows, the slot contains the form before and after an empty submission shows the validation error, and the submit button is reachable. | AUTHENTICATION-R-002 | test: e2e/playwright/tests/auth.login.spec.ts#native form grows with root font size and stays inside the Flutter slot in English |
| Same as above in French. | AUTHENTICATION-R-002 | test: e2e/playwright/tests/auth.login.spec.ts#native form grows with root font size and stays inside the Flutter slot in French |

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
