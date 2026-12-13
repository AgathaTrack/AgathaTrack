/// Compact Care profile return capture and restore (#2975, 02C).
///
/// Push-first navigation keeps scope and list filters on [context.pop]. When
/// Back falls back to `returnTo` with [handleShellBack], this snapshot restores
/// the Care-origin state without reseeding a cleared linked filter.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pet_profile_app/core/config/care_first_compact_flag.dart';
import 'package:pet_profile_app/core/layout/pet_care_viewport.dart';
import 'package:pet_profile_app/core/router/shell_return_navigation.dart';

import '../../pet_profile/screens/widgets/pet_care_global_events_filters.dart';
import 'care_list/global_events_pet_query.dart';
import 'compact/care_compact_filters.dart';
import 'contracts/care_scope_state.dart';

/// Snapshot taken before opening a pet profile from compact Care.
class CareCompactProfileReturnSnapshot {
  const CareCompactProfileReturnSnapshot({
    required this.careReturn,
    required this.listFilters,
    required this.linkParam,
  });

  final CareReturnState careReturn;
  final PetCareGlobalEventsFilters listFilters;

  /// Raw `?pet=` value on `/pc/events` when the profile opened (`''` when absent).
  final String linkParam;
}

class CareCompactProfileReturnHold
    extends Notifier<CareCompactProfileReturnSnapshot?> {
  @override
  CareCompactProfileReturnSnapshot? build() => null;

  void capture(CareCompactProfileReturnSnapshot value) => state = value;

  void clear() => state = null;
}

final careCompactProfileReturnHoldProvider =
    NotifierProvider<
      CareCompactProfileReturnHold,
      CareCompactProfileReturnSnapshot?
    >(CareCompactProfileReturnHold.new);

/// After a `returnTo` navigation to `/pc/events`, primes link consumption so
/// the list does not re-resolve `?pet=` over the restored scope.
class CareCompactProfileReturnLinkPrime extends Notifier<String?> {
  @override
  String? build() => null;

  void prime(String linkParam) => state = linkParam;

  void clearPrime() => state = null;
}

final careCompactProfileReturnLinkPrimeProvider =
    NotifierProvider<CareCompactProfileReturnLinkPrime, String?>(
      CareCompactProfileReturnLinkPrime.new,
    );

bool isCompactCareEventsRoute(BuildContext context) {
  final width = MediaQuery.sizeOf(context).width;
  if (!PetCareViewport.isCompact(width)) return false;
  if (GoRouterState.of(context).uri.path != '/pc/events') return false;
  final container = ProviderScope.containerOf(context, listen: false);
  return container.read(careFirstCompactEnabledProvider);
}

/// Captures compact Care scope and list filters before opening a profile.
void maybeCaptureCompactCareProfileReturn(BuildContext context) {
  if (!isCompactCareEventsRoute(context)) return;
  final container = ProviderScope.containerOf(context, listen: false);
  final careReturn = container
      .read(careScopeControllerProvider.notifier)
      .captureReturn();
  if (careReturn == null) return;
  final uri = GoRouterState.of(context).uri;
  final linkParam = uri.queryParameters[GlobalEventsPetQuery.queryParam] ?? '';
  container
      .read(careCompactProfileReturnHoldProvider.notifier)
      .capture(
        CareCompactProfileReturnSnapshot(
          careReturn: careReturn,
          listFilters: container.read(careCompactListFiltersProvider),
          linkParam: linkParam,
        ),
      );
}

/// Restores a captured snapshot when [targetLocation] is compact Care.
void maybeRestoreCompactCareProfileReturn(
  BuildContext context,
  String targetLocation,
) {
  final path = Uri.parse(targetLocation).path;
  if (path != '/pc/events') return;
  final container = ProviderScope.containerOf(context, listen: false);
  final held = container.read(careCompactProfileReturnHoldProvider);
  if (held == null) return;

  final restored = container
      .read(careScopeControllerProvider.notifier)
      .restoreReturn(held.careReturn);
  container.read(careCompactProfileReturnHoldProvider.notifier).clear();
  if (!restored) return;

  container.read(careCompactListFiltersProvider.notifier).set(held.listFilters);
  container
      .read(careCompactProfileReturnLinkPrimeProvider.notifier)
      .prime(held.linkParam);
}

/// Wires compact Care profile capture/restore into shell navigation hooks.
List<Override> careFirstCompactNavigationOverrides() => [
  beforeOpenPetDetailProvider.overrideWith(
    (ref) => maybeCaptureCompactCareProfileReturn,
  ),
  beforeShellGoFallbackProvider.overrideWith(
    (ref) => maybeRestoreCompactCareProfileReturn,
  ),
];
