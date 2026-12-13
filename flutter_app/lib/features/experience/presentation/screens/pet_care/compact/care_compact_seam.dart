/// Seam context types for compact Care composition (#2976, 02A).
library;

import 'package:flutter/widgets.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../contracts/care_scope_contract.dart';

/// The list-filter interface 02A exposes to the selector (02B).
class CareCompactFilterHandle {
  const CareCompactFilterHandle({
    required this.activeCount,
    required this.activeLabels,
    required this.open,
    required this.clear,
  });

  final int activeCount;
  final List<String> activeLabels;
  final VoidCallback open;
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

  final CareScope scope;
  final List<Pet> eligiblePets;
  final CareCompactFilterHandle filter;
}

/// Inputs for the dock slot.
class CareCompactDockContext {
  const CareCompactDockContext({required this.scope, this.onAddEvent});

  final CareScope scope;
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

  final CareCompactSeamBuilder? selector;
  final CareCompactSeamBuilder? contextual;
  final CareCompactDockBuilder? dock;
  final void Function(BuildContext context)? onAddPet;
}
