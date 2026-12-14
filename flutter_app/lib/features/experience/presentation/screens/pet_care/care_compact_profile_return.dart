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

/// Normalizes a `/pc/events` location for binding comparisons (`returnTo` stripped).
String normalizeCompactCareEventsLocation(String location) {
  final uri = Uri.parse(location);
  if (uri.path != '/pc/events') return location;
  final params = Map<String, String>.from(uri.queryParameters);
  params.remove('returnTo');
  return Uri(
    path: uri.path,
    queryParameters: params.isEmpty ? null : params,
  ).toString();
}

/// Snapshot taken before opening a pet profile from compact Care.
class CareCompactProfileReturnSnapshot {
  const CareCompactProfileReturnSnapshot({
    required this.careReturn,
    required this.listFilters,
    required this.linkParam,
    required this.originLocation,
    required this.scrollOffset,
  });

  final CareReturnState careReturn;
  final PetCareGlobalEventsFilters listFilters;

  /// Raw `?pet=` value on `/pc/events` when the profile opened (`''` when absent).
  final String linkParam;

  /// Full in-app location (path + query) bound to this navigation.
  final String originLocation;

  /// Last known vertical offset of [Key('care_compact_scroll')].
  final double scrollOffset;
}

class CareCompactProfileReturnHold
    extends Notifier<CareCompactProfileReturnSnapshot?> {
  @override
  CareCompactProfileReturnSnapshot? build() {
    ref.watch(careScopeAccountIdProvider);
    ref.watch(careScopeSessionEpochProvider);
    return null;
  }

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
class CareCompactLinkPrime {
  const CareCompactLinkPrime({
    required this.destinationLocation,
    required this.linkParam,
  });

  final String destinationLocation;
  final String linkParam;
}

class CareCompactProfileReturnLinkPrime
    extends Notifier<CareCompactLinkPrime?> {
  @override
  CareCompactLinkPrime? build() => null;

  void prime(CareCompactLinkPrime value) => state = value;

  void clearPrime() => state = null;
}

final careCompactProfileReturnLinkPrimeProvider =
    NotifierProvider<CareCompactProfileReturnLinkPrime, CareCompactLinkPrime?>(
      CareCompactProfileReturnLinkPrime.new,
    );

/// Live scroll offset for compact Care list capture.
class CareCompactScrollOffsetLive extends Notifier<double> {
  @override
  double build() => 0;

  void update(double offset) => state = offset;
}

final careCompactScrollOffsetLiveProvider =
    NotifierProvider<CareCompactScrollOffsetLive, double>(
      CareCompactScrollOffsetLive.new,
    );

/// One-shot scroll offset applied after a profile-return `go`.
class CareCompactScrollRestorePrime extends Notifier<double?> {
  @override
  double? build() => null;

  void prime(double offset) => state = offset;

  void clear() => state = null;
}

final careCompactScrollRestorePrimeProvider =
    NotifierProvider<CareCompactScrollRestorePrime, double?>(
      CareCompactScrollRestorePrime.new,
    );

bool _compactCareRolloutOn(ProviderContainer container) {
  return container.read(careFirstCompactEnabledProvider);
}

bool isCompactCareEventsRoute(BuildContext context) {
  final width = MediaQuery.sizeOf(context).width;
  if (!PetCareViewport.isCompact(width)) return false;
  if (GoRouterState.of(context).uri.path != '/pc/events') return false;
  final container = ProviderScope.containerOf(context, listen: false);
  return _compactCareRolloutOn(container);
}

bool isCompactCareFallbackTarget(BuildContext context, String targetLocation) {
  final path = Uri.parse(targetLocation).path;
  if (path != '/pc/events') return false;
  final width = MediaQuery.sizeOf(context).width;
  if (!PetCareViewport.isCompact(width)) return false;
  final container = ProviderScope.containerOf(context, listen: false);
  return _compactCareRolloutOn(container);
}

void clearCompactCareProfileReturnState(ProviderContainer container) {
  container.read(careCompactProfileReturnHoldProvider.notifier).clear();
  container
      .read(careCompactProfileReturnLinkPrimeProvider.notifier)
      .clearPrime();
  container.read(careCompactScrollRestorePrimeProvider.notifier).clear();
}

/// Clears a pending snapshot when stack pop preserves Care state.
void maybeClearCompactCareProfileReturnOnPop(BuildContext context) {
  try {
    final container = ProviderScope.containerOf(context, listen: false);
    if (container.read(careCompactProfileReturnHoldProvider) == null) return;
    clearCompactCareProfileReturnState(container);
  } on Object {
    // Tests without ProviderScope skip compact Care cleanup.
  }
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
  final scrollOffset = container.read(careCompactScrollOffsetLiveProvider);
  container
      .read(careCompactProfileReturnHoldProvider.notifier)
      .capture(
        CareCompactProfileReturnSnapshot(
          careReturn: careReturn,
          listFilters: container.read(careCompactListFiltersProvider),
          linkParam: linkParam,
          originLocation: currentShellLocation(context),
          scrollOffset: scrollOffset,
        ),
      );
}

/// Restores a captured snapshot when [targetLocation] is compact Care.
void maybeRestoreCompactCareProfileReturn(
  BuildContext context,
  String targetLocation,
) {
  if (!isCompactCareFallbackTarget(context, targetLocation)) return;
  final container = ProviderScope.containerOf(context, listen: false);
  final held = container.read(careCompactProfileReturnHoldProvider);
  if (held == null) return;

  final targetNorm = normalizeCompactCareEventsLocation(targetLocation);
  final originNorm = normalizeCompactCareEventsLocation(held.originLocation);
  if (targetNorm != originNorm) {
    clearCompactCareProfileReturnState(container);
    return;
  }

  final restored = container
      .read(careScopeControllerProvider.notifier)
      .restoreReturn(held.careReturn);
  container.read(careCompactProfileReturnHoldProvider.notifier).clear();
  if (!restored) {
    container
        .read(careCompactProfileReturnLinkPrimeProvider.notifier)
        .clearPrime();
    return;
  }

  container.read(careCompactListFiltersProvider.notifier).set(held.listFilters);
  container
      .read(careCompactProfileReturnLinkPrimeProvider.notifier)
      .prime(
        CareCompactLinkPrime(
          destinationLocation: targetNorm,
          linkParam: held.linkParam,
        ),
      );
  if (held.scrollOffset > 0) {
    container
        .read(careCompactScrollRestorePrimeProvider.notifier)
        .prime(held.scrollOffset);
  }
}

/// Reads a destination-matching link prime without mutating providers (safe in build).
CareCompactLinkPrime? peekCompactCareLinkPrime(
  WidgetRef ref,
  BuildContext context,
) {
  if (!isCompactCareEventsRoute(context)) return null;
  final prime = ref.read(careCompactProfileReturnLinkPrimeProvider);
  if (prime == null) return null;

  final current = normalizeCompactCareEventsLocation(
    currentShellLocation(context),
  );
  if (prime.destinationLocation != current) return null;
  return prime;
}

/// Single-use link consumption after the frame (post-restore navigation).
void applyCompactCareLinkPrime(
  WidgetRef ref,
  Object entry,
  CareCompactLinkPrime prime,
) {
  ref.read(careCompactLinkEntriesProvider).consume(entry, prime.linkParam);
  ref.read(careCompactProfileReturnLinkPrimeProvider.notifier).clearPrime();
}

/// Clears a mismatched link prime after build when [peekCompactCareLinkPrime] returned null.
void scheduleClearStaleCompactCareLinkPrime(
  WidgetRef ref,
  BuildContext context,
) {
  if (!isCompactCareEventsRoute(context)) return;
  final prime = ref.read(careCompactProfileReturnLinkPrimeProvider);
  if (prime == null) return;
  final current = normalizeCompactCareEventsLocation(
    currentShellLocation(context),
  );
  if (prime.destinationLocation == current) return;
  WidgetsBinding.instance.addPostFrameCallback((_) {
    ref.read(careCompactProfileReturnLinkPrimeProvider.notifier).clearPrime();
  });
}

/// Wires compact Care profile capture/restore into shell navigation hooks.
List<Override> careFirstCompactNavigationOverrides() => [
  beforeOpenPetDetailProvider.overrideWith(
    (ref) => maybeCaptureCompactCareProfileReturn,
  ),
  beforeShellPopProvider.overrideWith(
    (ref) => maybeClearCompactCareProfileReturnOnPop,
  ),
  beforeShellGoFallbackProvider.overrideWith(
    (ref) => maybeRestoreCompactCareProfileReturn,
  ),
];
