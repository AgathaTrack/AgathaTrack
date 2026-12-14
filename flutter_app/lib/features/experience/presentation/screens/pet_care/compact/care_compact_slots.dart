/// Compact Care composition seams (#2976, 02A P1; umbrella #2973).
///
/// The compact Care list publishes four mount points. Each slice registers its
/// builder through an independent slot provider; [careCompactSlotsProvider]
/// assembles them for [CareCompactList]:
///
/// | Slot provider | Position | Owner |
/// |---------------|----------|-------|
/// | [careCompactSelectorSlotProvider] | Top of the scrolling list | 02B (#2978) |
/// | [careCompactContextualSlotProvider] | Today/Upcoming boundary | 02F (#2983) |
/// | [careCompactDockSlotProvider] | Below the list (replaces Add footer) | 02D (#2979) |
/// | [careCompactOnAddPetSlotProvider] | No-pets **Add a pet** only | 02C (#2975) |
library;

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';

import 'care_actions_dock.dart';
import 'care_compact_contextual_section.dart';
import 'care_compact_seam.dart';
import 'care_compact_selector.dart';

export 'care_compact_seam.dart';

void _openFirstPetFromCompactCare(BuildContext context) {
  final returnTo = currentShellLocation(context);
  context.push(
    Uri(
      path: '/add',
      queryParameters: {'returnTo': encodeShellReturnTo(returnTo)},
    ).toString(),
  );
}

/// Override point for the pet selector slot (02B).
final careCompactSelectorSlotProvider = Provider<CareCompactSeamBuilder?>((
  ref,
) {
  if (!ref.watch(careFirstCompactEnabledProvider)) return null;
  return (context, seam) => CareCompactSelector(seam: seam);
});

/// Override point for the contextual slot (02F registers when the flag is on).
final careCompactContextualSlotProvider = Provider<CareCompactSeamBuilder?>((
  ref,
) {
  if (!ref.watch(careFirstCompactEnabledProvider)) return null;
  return (context, seam) => CareCompactContextualSection(seam: seam);
});

/// Override point for the care actions dock (02D).
final careCompactDockSlotProvider = Provider<CareCompactDockBuilder?>((ref) {
  if (!ref.watch(careFirstCompactEnabledProvider)) return null;
  return (context, dock) => CareActionsDock(dock: dock);
});

/// Override point for the no-pets **Add a pet** action (02C).
final careCompactOnAddPetSlotProvider =
    Provider<void Function(BuildContext context)?>((ref) {
      if (!ref.watch(careFirstCompactEnabledProvider)) return null;
      return _openFirstPetFromCompactCare;
    });

/// Production registry assembled from the per-slot providers.
final careCompactSlotsProvider = Provider<CareCompactSlots>((ref) {
  return CareCompactSlots(
    selector: ref.watch(careCompactSelectorSlotProvider),
    contextual: ref.watch(careCompactContextualSlotProvider),
    dock: ref.watch(careCompactDockSlotProvider),
    onAddPet: ref.watch(careCompactOnAddPetSlotProvider),
  );
});
