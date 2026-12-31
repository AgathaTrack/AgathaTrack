---
title: Care item feature
owner: Pet Care team
status: active
component_id: flutter.feature.care_item
last_updated: 2026-12-31
last_reviewed: 2026-12-31
---

# Purpose

Care occurrences: completion flows, scheduling hooks, and controllers other features use to mark care done or edit items. **Non-goals:** taxonomy CRUD (`care_taxonomy`), pet shell routing (`experience`), or health chart surfaces (`health_tracking`).

## Public entrypoint

`package:pet_profile_app/features/care_item/care_item.dart`

Other features import **only** this barrel (`scripts/check_care_item_boundary.sh`, `scripts/check_feature_imports.js`).

## Public surface

| Symbol | Kind | Reason |
|--------|------|--------|
| `CareCompletionService`, `CareCompletionRequest` | application | Shared completion command path |
| `CareItemsController`, `careItemProviders` | application | List/mutation orchestration |
| `CareItemEditService` | application | Edit flows |
| `CareOccurrence`, `DoneDecision`, `OccurrenceStatus` | domain | Shared occurrence model |
| `CareCompletionFlow`, completion/postpone sheets | presentation | Embeddable UX |

Full export list: `care_item.dart` (barrel).

## Dependencies

| Allowed | Forbidden |
|---------|-----------|
| Public entrypoints of `care_taxonomy`, `pet_profile`, `experience`, etc. | Direct `data/` imports from other features |

## Side effects & freshness

Mutates care occurrences via API; invalidates care agenda providers on success.

## Permissions

Per `CareItemPermissions` and server care routes.

## Tests

`flutter_app/test/features/care_item/`