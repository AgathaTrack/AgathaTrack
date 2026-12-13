/// Compact Care composition seams (#2976, 02A P1; umbrella #2973).
///
/// The compact Care list publishes four mount points. With
/// [careFirstCompactEnabledProvider] on, [careCompactSlotsProvider] mounts the
/// 02B selector; contextual, dock and onAddPet stay empty until those slices
/// ship. Tests can still override with `const CareCompactSlots()` for an empty
/// registry. Without the flag, every slot stays empty and the compact list uses
/// its own Filter trigger and the existing Add footer until a sibling overrides
/// [careCompactSlotsProvider]:
///
/// | Slot | Position | Owner |
/// |------|----------|-------|
/// | [CareCompactSlots.selector] | Top of the scrolling list, before the list | 02B (#2978) |
/// | [CareCompactSlots.contextual] | Between Today/attention and Upcoming, outside the Upcoming disclosure | 02F (#2983) |
/// | [CareCompactSlots.dock] | Below the scrolling list, outside it; replaces the Add footer | 02D (#2979) |
/// | [CareCompactSlots.onAddPet] | **Add a pet** in the no-pets state only | 02C (#2975) |
library;

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';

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

/// Slot registry for compact Care. The selector mounts when the Care-first
/// flag is on; [CareCompactList] only renders below 600 px (#2978).
/// [CareCompactSlots.onAddPet] is owned by 02C (#2975).
final careCompactSlotsProvider = Provider<CareCompactSlots>((ref) {
  final compactEnabled = ref.watch(careFirstCompactEnabledProvider);
  if (!compactEnabled) return const CareCompactSlots();
  return CareCompactSlots(
    selector: (context, seam) => CareCompactSelector(seam: seam),
    onAddPet: _openFirstPetFromCompactCare,
  );
});
