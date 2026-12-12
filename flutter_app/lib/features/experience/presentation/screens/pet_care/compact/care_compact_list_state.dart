/// Compact Care list-state classification (#2976, 02A P2). Pure Dart.
///
/// Load and retry are handled before this runs, and the no-pets state once the
/// eligible pet set resolves empty. This decides between the remaining states
/// from authoritative, scoped data.
library;

import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

import '../care_list/global_events_entry_partitions.dart';
import '../contracts/care_attention_contract.dart';

/// What the list body shows above the contextual slot.
enum CareCompactBodyKind {
  /// Care rows: Today, then Upcoming, Paused and Closed.
  rows,

  /// Filters hide rows that would otherwise be shown.
  filteredEmpty,

  /// Paused care exists and no active plan does.
  pausedOnly,

  /// No active or paused plan. Closed or recorded history alone is not a plan.
  noActivePlan,
}

class CareCompactListModel {
  const CareCompactListModel({
    required this.kind,
    required this.parts,
    required this.allClear,
    required this.hasUpcoming,
  });

  final CareCompactBodyKind kind;

  /// Visible rows after list filters.
  final GlobalEventsEntryPartitions parts;

  /// Nothing needs attention in the unfiltered scope, by individual pet status.
  /// A muted pet with overdue care keeps this false.
  final bool allClear;

  /// The visible list has future-day planned care, so the all-clear line may
  /// point to Upcoming. Filters can hide it even when the scope has some.
  final bool hasUpcoming;
}

/// Splits [entries] into planned (agenda), paused and closed.
GlobalEventsEntryPartitions careCompactPartitions(List<HealthEntry> entries) {
  final agendaIds = buildCareAgenda<HealthEntry>(
    entries,
    (e) => e.schedule,
  ).rows.map((r) => r.item.id).toSet();
  return GlobalEventsEntryPartitions.fromVisible(
    entries,
    agendaEntryIds: agendaIds,
  );
}

/// Classifies the compact list.
///
/// - [scopeEntries]: every entry of the pets in scope, unfiltered. Per-pet
///   status reads these, so list filters and mute never change it.
/// - [unfilteredVisible]: scope entries under the default list filters.
/// - [visible]: scope entries under the active list filters.
CareCompactListModel classifyCareCompactList({
  required Iterable<String> scopePetIds,
  required List<HealthEntry> scopeEntries,
  required List<HealthEntry> unfilteredVisible,
  required List<HealthEntry> visible,
  required bool filtersActive,
  Duration elapsed = Duration.zero,
}) {
  final parts = careCompactPartitions(visible);
  final unfilteredParts = careCompactPartitions(unfilteredVisible);

  final statuses = [
    for (final petId in scopePetIds)
      carePetStatusFor<HealthEntry>(
        scopeEntries.where((e) => e.petId == petId),
        (e) => e.schedule,
        elapsed: elapsed,
      ),
  ];
  final needsAttention = statuses.any(
    (s) => s == CarePetStatus.overdue || s == CarePetStatus.dueToday,
  );
  final hasActivePlan =
      needsAttention || statuses.contains(CarePetStatus.upToDate);
  final hasPaused = statuses.contains(CarePetStatus.pausedOnly);

  final hasUpcoming = partitionCareList(
    parts.planned,
    (e) => e.schedule,
    elapsed: elapsed,
  ).upcoming.isNotEmpty;

  final CareCompactBodyKind kind;
  if (filtersActive && parts.isEmpty && !unfilteredParts.isEmpty) {
    kind = CareCompactBodyKind.filteredEmpty;
  } else if (!hasActivePlan) {
    kind = hasPaused
        ? CareCompactBodyKind.pausedOnly
        : CareCompactBodyKind.noActivePlan;
  } else {
    kind = CareCompactBodyKind.rows;
  }

  return CareCompactListModel(
    kind: kind,
    parts: parts,
    allClear: kind == CareCompactBodyKind.rows && !needsAttention,
    hasUpcoming: hasUpcoming,
  );
}
