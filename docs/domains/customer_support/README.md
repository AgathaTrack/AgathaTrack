---
title: Customer support domain
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [domain, customer_support, support]
---

# Customer support

Native **help, support, and (future) automated bug resolution** for AgathaTrack pet parents. This domain is **not** the [People](/docs/domains/people/README.md) **directory contact** model (`/api/people/contacts`).

Part of the AgathaTrack domain-first documentation tree. Cross-cutting architecture: [/docs/architecture/index.md](/docs/architecture/index.md).

## Programme

| Document | Role |
|----------|------|
| [support-roadmap.md](changes/support-roadmap.md) | **Proposed** phased delivery (Phases 1–5), architecture, vendors, security rules |
| [plans.md](changes/plans.md) | GitHub phase issues and execute-plan handoff index |

## Canonical capabilities (requirements)

| Phase | Capability | Document | Status |
|-------|------------|----------|--------|
| 1 | Contact hub and ticketing | [support-ticketing.md](features/support-ticketing.md) | **Live** on `main` (Phase 1); requirement table rows stay **In delivery** until R-T5 acceptance links are updated |
| 2 | Observability for support evidence | [support-observability.md](features/support-observability.md) | Planned |
| 3 | Temporary diagnostic sessions | [support-diagnostics.md](features/support-diagnostics.md) | Planned |
| 4 | AI triage and GitHub linkage | [support-triage.md](features/support-triage.md) | Planned |
| 5 | Agent investigation and release feedback | [support-automation.md](features/support-automation.md) | Planned |

## Related domains

| Domain | Relationship |
|--------|----------------|
| [Help & about](/docs/domains/help_about/README.md) | FAQ and about; support **hub** and tickets live here |
| [People](/docs/domains/people/README.md) | Directory **contacts** (vets, sitters) — separate product concept |
| [Auth](/docs/domains/auth/README.md) | Ticket access control; erasure/export boundaries |
| [Notifications](/docs/domains/notifications/README.md) | In-app feed distinct from transactional support email |
| Platform | [Observability](/docs/ops/observability.md), PostHog, mail transport |

## Code map (Phase 1)

| Layer | Path | Notes |
|-------|------|-------|
| Flutter | `flutter_app/lib/features/support/` | Contact hub (`hub/`), intake form (`form/`), screenshots (`screenshots/`), read-only staff queue (`staff/`) |
| Node routes | `server/routes/support/` | Ticket submit, attachments, staff read API |
| Node services | `server/lib/support/` | Submit, outbox, retention, screenshots, staff |
| Migrations | `db/migrations/106_support_intake_tables.sql` | `support_*` tables |
| Jest | `server/test/support/`, `server/test/db/support/` | |
| Flutter tests | `flutter_app/test/features/help/` | Hub, form, screenshots; API contract: `support_tickets_api_test.dart` |
| BDD | None yet | |
| Playwright E2E | None yet | |

**Product surfaces (Phase 1):** Account → Contact and the landing footer open the contact hub at `/contact`; Help & Support opens the intake form at `/contact/support` (signed-in users may attach screenshots per [support-ticketing.md](features/support-ticketing.md)). **Staff** use `/staff/support` (deep URL only, no menu entry): read-only list and detail; `users.is_support_staff` enforced on staff APIs; attachments via `GET /api/support/attachments/:id` (staff-only).

**Operations (not product UI):** GitHub outbox worker, environment tokens, and delivery evidence — [/docs/ops/support-intake-runbook.md](/docs/ops/support-intake-runbook.md). **Later roadmap** (observability, diagnostics, triage, automation): [support-roadmap.md](changes/support-roadmap.md).

## Tests and documentation

Phase 1 has Jest and Flutter tests; it has no BDD or E2E coverage yet. Acceptance criteria without a test cite `none — #<phase-issue>` (see [plans.md](changes/plans.md)).
