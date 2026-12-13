/// Compact Care composition seams (#2976, 02A P1; umbrella #2973).
///
/// The compact Care list publishes four mount points. Each is empty by
/// default, so the compact list renders with its own Filter trigger and the
/// existing Add footer until a sibling mounts its widget by overriding or
/// replacing [careCompactSlotsProvider]:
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
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../contracts/care_scope_contract.dart';

/// The list-filter interface 02A exposes to the selector (02B).
///
/// A mounted selector renders the single Filter trigger with [open], and may
/// show [activeCount] and [activeLabels]. The compact list then does not render
/// its own trigger, so there is never a duplicate Filter control. Removable
/// active selections and the reset stay under the selector, owned by 02A.
class CareCompactFilterHandle {
  const CareCompactFilterHandle({
    required this.activeCount,
    required this.activeLabels,
    required this.open,
    required this.clear,
  });

  /// Number of active, non-default selections in the dimensions that apply to
  /// the current scope.
  final int activeCount;

  /// Labels of the active selections, in dimension order.
  final List<String> activeLabels;

  /// Opens the filter options.
  final VoidCallback open;

  /// Clears every list filter. Keeps the scope; a linked pet-list selection is
  /// cleared and not reapplied.
  final VoidCallback clear;

  bool get isActive => activeCount > 0;
}

/// Inputs for the selector and contextual slots.
class CareCompactSeamContext {
  const CareCompactSeamContext({
    required this.scope,
    required this.eligiblePets,
    required this.filter,
  });

  /// Resolved Care scope (All or one pet). Read-only here: scope changes go
  /// through `careScopeControllerProvider`.
  final CareScope scope;

  /// Eligible pets in selector order (`orderedCareEligiblePets`).
  final List<Pet> eligiblePets;

  final CareCompactFilterHandle filter;
}

/// Inputs for the dock slot.
class CareCompactDockContext {
  const CareCompactDockContext({required this.scope, this.onAddEvent});

  final CareScope scope;

  /// The existing Add care action. Null until pets have loaded.
  final VoidCallback? onAddEvent;
}

typedef CareCompactSeamBuilder =
    Widget Function(BuildContext context, CareCompactSeamContext seam);

typedef CareCompactDockBuilder =
    Widget Function(BuildContext context, CareCompactDockContext dock);

/// Registered compact Care slot widgets. Every field is optional.
class CareCompactSlots {
  const CareCompactSlots({
    this.selector,
    this.contextual,
    this.dock,
    this.onAddPet,
  });

  /// Pet selector and household summary (02B). When set, it owns the Filter
  /// trigger through [CareCompactSeamContext.filter].
  final CareCompactSeamBuilder? selector;

  /// Contextual content (02F), mounted at the Today/Upcoming boundary.
  final CareCompactSeamBuilder? contextual;

  /// Care actions dock (02D). Replaces the compact Add footer and is wrapped in
  /// a bottom safe area outside the scrolling list.
  final CareCompactDockBuilder? dock;

  /// Opens the first-pet flow (02C). The no-pets state shows **Add a pet** only
  /// when this is set.
  final void Function(BuildContext context)? onAddPet;
}

void _openFirstPetFromCompactCare(BuildContext context) {
  final returnTo = currentShellLocation(context);
  context.push(
    Uri(
      path: '/add',
      queryParameters: {'returnTo': encodeShellReturnTo(returnTo)},
    ).toString(),
  );
}

/// Slot registry for compact Care. [CareCompactSlots.onAddPet] is owned by 02C.
final careCompactSlotsProvider = Provider<CareCompactSlots>(
  (ref) => CareCompactSlots(onAddPet: _openFirstPetFromCompactCare),
);
