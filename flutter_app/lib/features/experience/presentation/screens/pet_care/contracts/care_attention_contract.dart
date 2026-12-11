/// Care attention and per-pet status contract (#2974, 01A).
///
/// Pure Dart: no providers, no widgets. Every consumer (nav badge, All summary,
/// selected-pet summary, selector status, recommendations, action dock) reads
/// the same calculation so the numbers cannot disagree. The unit rules live in
/// `care_item/domain/care_attention_units.dart`, shared with the Today partition.
library;

import 'package:pet_profile_app/features/care_item/care_item.dart';

export 'package:pet_profile_app/features/care_item/care_item.dart'
    show CareAttentionUnits, careAttentionForItems, careAttentionForSchedule;

/// Household attention for the All summary and the Care nav badge.
class CareHouseholdAttention {
  const CareHouseholdAttention({
    required this.units,
    required this.mutedOmittedPetCount,
  });

  /// Attention from eligible, unmuted pets only.
  final CareAttentionUnits units;

  /// Distinct eligible muted pets whose nonzero attention was left out of
  /// [units]. A zero [units] total with a nonzero count is not all-clear.
  final int mutedOmittedPetCount;
}

/// Household aggregate over [items] for [eligiblePetIds] (shell eligibility,
/// including muted pets). Muted pets are excluded from the total and counted
/// once each when they carry nonzero attention.
CareHouseholdAttention careHouseholdAttention<T>({
  required Iterable<T> items,
  required CareItemSchedule? Function(T item) scheduleOf,
  required String Function(T item) petIdOf,
  required Set<String> eligiblePetIds,
  required Set<String> mutedPetIds,
  Duration elapsed = Duration.zero,
}) {
  final byPet = <String, List<T>>{};
  for (final item in items) {
    final petId = petIdOf(item);
    if (!eligiblePetIds.contains(petId)) continue;
    byPet.putIfAbsent(petId, () => <T>[]).add(item);
  }

  var units = CareAttentionUnits.none;
  var mutedOmitted = 0;
  for (final entry in byPet.entries) {
    final petUnits = careAttentionForItems(
      entry.value,
      scheduleOf,
      elapsed: elapsed,
    );
    if (mutedPetIds.contains(entry.key)) {
      if (!petUnits.isEmpty) mutedOmitted++;
    } else {
      units += petUnits;
    }
  }
  return CareHouseholdAttention(
    units: units,
    mutedOmittedPetCount: mutedOmitted,
  );
}

/// Per-pet status, from the authoritative care list. Independent of list
/// filters and mute: the same unfiltered input is used for the selector, the
/// selected-pet summary and muted pets.
enum CarePetStatus {
  /// Data is still loading. Never shown as clear or empty.
  loading,

  /// Data could not be read, or the pet is not known. Never shown as clear.
  unavailable,

  /// Open overdue or not recorded care, today or earlier.
  overdue,

  /// Open care due today, including later-today slots.
  dueToday,

  /// An active plan exists and nothing needs attention.
  upToDate,

  /// Paused care exists and no active plan does.
  pausedOnly,

  /// No active or paused plan. Completed or historical care alone does not
  /// establish a plan.
  noCarePlanned,
}

/// Status for one pet from its unfiltered care items, in a resolved read.
/// Precedence: overdue, due today, up to date (active plan), paused only,
/// no care planned.
CarePetStatus carePetStatusFor<T>(
  Iterable<T> petItems,
  CareItemSchedule? Function(T item) scheduleOf, {
  Duration elapsed = Duration.zero,
}) {
  final items = petItems.toList();
  final units = careAttentionForItems(items, scheduleOf, elapsed: elapsed);
  if (units.overdue > 0) return CarePetStatus.overdue;
  if (units.dueToday > 0) return CarePetStatus.dueToday;
  final schedules = items
      .map(scheduleOf)
      .whereType<CareItemSchedule>()
      .toList();
  if (schedules.any((s) => s.isActive)) return CarePetStatus.upToDate;
  if (schedules.any((s) => s.isPaused)) return CarePetStatus.pausedOnly;
  return CarePetStatus.noCarePlanned;
}
