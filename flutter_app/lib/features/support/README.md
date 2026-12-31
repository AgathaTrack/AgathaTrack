---
title: Customer support feature
owner: Pet Care team
status: active
component_id: flutter.feature.support
last_updated: 2026-12-31
last_reviewed: 2026-12-31
---

# Purpose

Phase 1 customer support: contact hub, ticket intake form, and staff queue/detail (deep links only). **Non-goals:** in-app FAQ (`help`), push notifications, or backend worker implementation (see `docs/ops/support-intake-runbook.md`).

Canonical product spec: [/docs/domains/customer_support/README.md](/docs/domains/customer_support/README.md).

## Public entrypoint

`package:pet_profile_app/features/support/support.dart`

## Public surface

| Area | Entry | Symbols |
|------|-------|---------|
| Hub | `hub/hub.dart` | `ContactHubScreen`, `supportContactEmails` |
| Intake | `form/form.dart` | `SupportIntakeFormScreen`, form providers |
| Staff | `staff/staff.dart` | `SupportStaffQueueScreen`, `SupportStaffTicketDetailScreen` |

## Routes (GoRouter)

`/contact`, `/contact/support` (hub + form); `/staff/support` and `/:ticketId` (staff — **no drawer entry**).

## Dependencies

| Allowed | Forbidden |
|---------|-----------|
| `core/`, `l10n/`, shared widgets | Other feature `data/` trees |

## Side effects & freshness

Creates support tickets and attachments via `/api/support` (and `/backend/api/…` mirrors).

## Permissions

Signed-out visitors may submit intake with a valid email; signed-in users use account email for receipts. Screenshots require sign-in. Staff queue routes enforce `is_support_staff` on the server.

## Tests

`flutter_app/test/features/help/` (incl. `support_tickets_api_test.dart` and related support API coverage).