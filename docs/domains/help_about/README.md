---
title: Help & about domain
owner: Documentation Team
audience: both
status: active
last_updated: 2026-10-08
tags: [domain,help_about]
---

# Help & about

FAQ, help content, and about screens. **Product support tickets and the contact hub** are owned by [customer_support](/docs/domains/customer_support/README.md) (not this domain).

Part of the AgathaTrack domain-first documentation tree. Cross-cutting architecture: [/docs/architecture/index.md](/docs/architecture/index.md).

## Canonical capability

| Document | Contents |
|----------|----------|
| [specs.md](features/specs.md) | Requirements, journeys, FAQ, about, legal |

## In-flight

| Document | Role |
|----------|------|
| [plans.md](changes/plans.md) | Plans index |
| [deferred.md](changes/deferred.md) | Deferred work |

## Code map

| Layer | Path |
|-------|------|
| Flutter | `flutter_app/lib/features/help/, about/` |
| Node routes | `—` |
| Jest | `—` |
| BDD | `help_faq.feature` |
| Playwright E2E | `e2e/playwright/tests/help.faq.spec.ts` |
