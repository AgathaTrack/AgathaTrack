---
title: Agatha Track
owner: Documentation Team
audience: human
status: active
last_updated: 2026-12-30
tags: [overview,getting-started]
---
# Agatha Track

A modular Flutter web application for comprehensive pet management, built with clean architecture principles and feature-driven design. Backed by a Postgres database and a Node.js API server.

> The historical project name was **PetProfileApp**; the product is now **Agatha Track**. Some legacy paths and class names still use the old name.

## Modular Structure (2024 Refactor)

This codebase is now fully modularized for maintainability, testability, and scalability. Key principles:

- **UI is split into small, reusable widgets** (see `lib/features/.../widgets/`)
- **Business logic is extracted into controllers/services** (see `lib/features/.../controllers/` and `lib/features/.../services/`)
- **Screens are thin, composed of widgets and controllers** (see `lib/features/.../screens/`)
- **Tests cover domain logic, data models, providers/controllers, and key widgets**, with integration flows for critical paths (see `test/features/.../`). Coverage varies by feature and is strongest at the data/domain and provider layers.

### Example Structure

```
lib/
    features/
        my_details/
            controllers/
                my_details_controller.dart
            screens/
                my_details_screen.dart
            widgets/
                profile_header_card.dart
                change_password_form.dart
                account_actions_section.dart
        shared_pet/
            controllers/
                shared_pet_controller.dart
            screens/
                shared_pet_screen.dart
            widgets/
                shared_pet_profile_card.dart
                shared_pet_accept_section.dart
                shared_pet_owner_card.dart
                shared_pet_vet_card.dart
                shared_pet_health_entry_card.dart
        health_dashboard/
            controllers/
                health_dashboard_controller.dart
            screens/
                health_dashboard_screen.dart
            widgets/
                health_dashboard_actions.dart
    core/
        ...
```

### Testing Structure

```
test/
    features/
        my_details/
            widgets/
                profile_header_card_test.dart
                change_password_form_test.dart
                account_actions_section_test.dart
            screens/
                my_details_screen_test.dart
        shared_pet/
            widgets/
                shared_pet_profile_card_test.dart
                shared_pet_accept_section_test.dart
                shared_pet_owner_card_test.dart
                shared_pet_vet_card_test.dart
                shared_pet_health_entry_card_test.dart
            screens/
                shared_pet_screen_test.dart
        health_dashboard/
            widgets/
                health_dashboard_actions_test.dart
            screens/
                health_dashboard_screen_test.dart
```

Tests span domain, data, provider/controller, and widget layers, with integration flows for critical paths; coverage depth varies by feature. Run `flutter test` to validate.


## Architecture

```
┌──────────────────────────────────────────────────────┐
│                    PetProfileApp                     │
├──────────────────────────────────────────────────────┤
│                                                      │
│  ┌─────────── core/ ───────────┐                     │
│  │  theme/     - Material 3     │                    │
│  │  router/    - GoRouter       │                    │
│  │  utils/     - Constants      │                    │
│  └──────────────────────────────┘                    │
│                                                      │
│  ┌─────── features/pet_profile/ ───────────────────┐ │
│  │                                                  │ │
│  │  ┌── presentation/ ──┐  (UI Layer)              │ │
│  │  │  screens/          │  PetListScreen           │ │
│  │  │  widgets/          │  PetFormScreen           │ │
│  │  │  providers/        │  Riverpod notifiers      │ │
│  │  └───────────────────-┘                          │ │
│  │          │ depends on                            │ │
│  │          ▼                                       │ │
│  │  ┌── domain/ ────────┐  (Business Logic)        │ │
│  │  │  entities/         │  Pet                     │ │
│  │  │  usecases/         │  AddPet, GetAllPets...   │ │
│  │  │  repositories/     │  PetRepository (iface)   │ │
│  │  └───────────────────-┘                          │ │
│  │          │ depends on                            │ │
│  │          ▼                                       │ │
│  │  ┌── data/ ──────────┐  (Data Layer)            │ │
│  │  │  models/           │  PetModel (JSON)         │ │
│  │  │  datasources/      │  SharedPreferences       │ │
│  │  │  repositories/     │  PetRepositoryImpl       │ │
│  │  └───────────────────-┘                          │ │
│  │                                                  │ │
│  └──────────────────────────────────────────────────┘ │
│                                                      │
└──────────────────────────────────────────────────────┘
```

## Documentation

- [`docs/architecture/api-reference.md`](docs/architecture/api-reference.md) — REST endpoint reference (authoritative section at the top)
- [`docs/architecture/calendar-dates.md`](docs/architecture/calendar-dates.md) — calendar-date wire format (`YYYY-MM-DD`)
- [`docs/engineering/frozen-domains/README.md`](docs/engineering/frozen-domains/README.md) — Shelter/Fostering **product code removed (2026-11)**; archival domain docs retained
- [`docs/debt/debt.md`](docs/debt/debt.md) — open debt register

## Tech Stack

| Category           | Library                                  |
|--------------------|------------------------------------------|
| State Management   | flutter_riverpod                         |
| Navigation         | go_router                                |
| Local Storage      | shared_preferences                       |
| HTTP Client        | http                                     |
| Image Picking      | image_picker                             |
| Charts             | fl_chart                                 |
| PDF                | pdf, printing                            |
| Payments / Subs    | purchases_flutter, purchases_ui_flutter  |
| Localization       | intl (EN / FR)                           |
| Testing            | flutter_test, mockito                    |
| Design System      | Material 3 (deep purple / violet theme)  |
| Backend            | Node.js, express, pg, jsonwebtoken, bcrypt |
| Database           | PostgreSQL 14+                           |

## Getting Started

> **Repository layout.** The canonical Flutter app lives in **`flutter_app/`** and
> the backend in **`server/`**. Run all Flutter commands from `flutter_app/` and
> all backend commands from `server/`.

### Prerequisites

- Flutter SDK 3.12+ / Dart 3.12+ (CI pins Flutter 3.44.0)
- Node.js **22+** (backend; matches CI `NODE_VERSION`, `AGENTS.md` toolchain, and `helmet@9` dependency `engines.node >=22` in `server/package-lock.json`)
- PostgreSQL 14+ (**16** recommended for local development, Cursor Cloud, and E2E — see `AGENTS.md`)
- **Replit:** `.replit` may still list `nodejs-20` until the `nodejs-22` module and `node --version` are verified on Replit; do not change the selector without that check ([#3342](https://github.com/AgathaTrack/AgathaTrack/issues/3342))

### Frontend (Flutter web)

```bash
cd flutter_app

# Install dependencies
flutter pub get

# Generate mock files for tests (required before analyze/test)
dart run build_runner build --delete-conflicting-outputs

# Analyze, test, build
flutter analyze
flutter test
flutter build web --release --no-tree-shake-icons

# Run the app against the backend (see below). On web the app calls the API at
# `/backend` on the same origin, so for an end-to-end run serve the built web
# bundle from the backend rather than the Flutter dev server.
```

### Backend (Node.js API + PostgreSQL)

```bash
cd server
npm ci

# Configure the database (see server/.env.example and DEPLOYMENT_DB.md):
#   PGUSER / PGPASSWORD / PGHOST / PGPORT / PGDATABASE  and/or DATABASE_URL
#   JWT_SECRET  — required in production; a dev fallback is used otherwise
# Align PG* and DATABASE_URL to the SAME database before bootstrap or migrate.
# Classify state first (DEPLOYMENT_DB.md): verified empty → bootstrap; existing
# users/schema → `node scripts/migrate.js up` only. Conflicting PG* vs URL →
# scripts refuse before writes (D-DB-2 / #3323); fix env, then retry.
APP_ENV=development ../e2e/scripts/bootstrap-db.sh  # non-prod, verified empty DB
# Later: only when DEPLOYMENT_DB.md classifies the DB as existing valid (bootstrap-db.sh
# branches on public.users only — partial/unknown → stop and escalate, do not migrate).
node bin/start.js               # note: `npm start` only exports the app; use bin/start.js
```

Backend tests (from `server/`): `npm run test:unit` (no DB) or `npm test` (active suite, requires PostgreSQL). See `CONTRIBUTING.md` and `AGENTS.md`.


## Legacy Structure

The previous structure (see below) has been replaced by the modular approach above. For legacy code, see the `pet_profile` feature as an example of the old organization.

```
lib/
    features/
        pet_profile/
            data/
            domain/
            presentation/
```

## Features

- Pet profile CRUD with dynamic age, color assignment, and photo support
- JWT-based authentication, password reset, profile editing
- Health tracking: medications, preventives, vet visits, and ongoing health issues
- Per-pet weight history with line charts
- Veterinarian contact management
- In-app notifications with per-pet mute
- Pet sharing across users (guardian / shared roles, share links, hidden pets)
- Customer support contact hub, intake form, and staff ticket queue (see [`docs/domains/customer_support/README.md`](docs/domains/customer_support/README.md))
- Customizable per-pet PDF reports
- Full English / French localization with locale persistence
- GDPR data rights: account deletion, JSON export, consent management
- Observability: tiered audit logging, structured API logs, consent-gated PostHog analytics (see `docs/ops/observability.md`)
- Material 3 design with deep purple / violet theme
- Clean architecture with clear layer separation
- Comprehensive test coverage (Flutter widget/model tests, 380+ backend Jest tests)

## Backend & Database

The backend lives in `server/`. Node.js / Express serves the API and the Flutter web build.

A new (empty) database is created with `APP_ENV=development e2e/scripts/bootstrap-db.sh` (canonical snapshot + migration ledger; it refuses when `APP_ENV` is production). After
that, and on UAT/production, the schema is upgraded by `server/scripts/migrate.js`:

```bash
cd server
node scripts/migrate.js status          # show applied / pending
node scripts/migrate.js up              # apply pending NNN_*.sql migrations
```

Rollbacks are not supported by the migration runner (`up` and `status` only). Revert schema changes via a new forward migration.

See `DEPLOYMENT_DB.md` for the full database deployment guide and `DEPLOYMENT_CPANEL_NODEJS.md` for cPanel-specific instructions.

## CI/CD

Canonical triggers and proof inputs: [docs/pipelines/promotion-contract.md](docs/pipelines/promotion-contract.md).

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| `ci.yml` | PR → `main` (+ manual dispatch) | Lint, unit/widget tests, backend Jest, web build |
| `codeql.yml` | PR → `main` (+ weekly schedule) | Static security analysis (JavaScript/TypeScript) |
| `pre-uat-e2e.yml` | `push` → `main`; manual | Nine-shard localhost Playwright post-merge (async; gates promotion) |
| `promote-uat.yml` | after green **Pre-UAT E2E** (`workflow_run`); manual | Create `uat-YYMMDD-PR#` tag |
| `deploy-uat.yml` | after **Promote UAT** (`workflow_run`); manual `deploy_ref` | UAT deploy + blocking HTTP smoke → **Prod ready** |
| `e2e.yml` | weekly cron; manual | Nine-shard localhost signal only (non-blocking) |
| `deploy-prod.yml` | `workflow_dispatch` from UAT after green Prod ready; manual | Prod stub tag or live deploy (no `release` trigger) |

See `replit.md` § CI/CD and `e2e/README.md` for operator detail.

## License

This project is private and not published to pub.dev.
