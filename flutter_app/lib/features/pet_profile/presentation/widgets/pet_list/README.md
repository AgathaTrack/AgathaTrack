# Pet list widgets

Extracted from `pet_list_screen.dart` to keep the screen under the modularity
size target (~300 lines). Each file owns one list-dashboard section.

| Widget | File |
|--------|------|
| `PetListSectionHeader` | `pet_list_section_header.dart` |
| `PetListStaleBanner` | `pet_list_stale_banner.dart` |
| `PendingFosterPlacementsSection` | `pending_foster_placements_section.dart` (legacy/frozen UI hooks) |
| `PendingAdoptionPlacementsSection` | `pending_adoption_placements_section.dart` (legacy/frozen UI hooks) |
| `PendingCustodyTransfersSection` | `pending_custody_transfers_section.dart` (legacy/frozen UI hooks) |

Tests: `flutter_app/test/features/pet_profile/presentation/widgets/pet_list/`