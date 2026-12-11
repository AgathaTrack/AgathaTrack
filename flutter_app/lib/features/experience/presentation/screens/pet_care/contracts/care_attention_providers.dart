import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/notifications/notifications.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../pet_care_due_events_screen.dart';
import 'care_attention_clock.dart';
import 'care_attention_contract.dart';
import 'care_scope_contract.dart';

/// Care attention read model (#2974, 01A). One snapshot feeds the nav badge,
/// the All summary, the selected-pet summary and the selector status.
sealed class CareAttentionSnapshot {
  const CareAttentionSnapshot();
}

/// Inputs still loading. Consumers must not show this as clear or empty.
final class CareAttentionLoading extends CareAttentionSnapshot {
  const CareAttentionLoading();
}

/// Inputs failed to load. Consumers must not show this as clear or empty.
final class CareAttentionUnavailable extends CareAttentionSnapshot {
  const CareAttentionUnavailable();
}

/// A resolved read.
final class CareAttentionResolved extends CareAttentionSnapshot {
  const CareAttentionResolved({
    required this.eligiblePets,
    required this.household,
    required this.petStatus,
    required this.petAttention,
  });

  /// Selector order (see [orderedCareEligiblePets]). Excludes passed-away pets.
  final List<Pet> eligiblePets;

  /// All summary and nav badge. Muted pets are omitted.
  final CareHouseholdAttention household;

  /// Unfiltered per-pet status, keyed by pet ID. Mute and list filters do not
  /// change it.
  final Map<String, CarePetStatus> petStatus;

  /// Unfiltered per-pet attention, keyed by pet ID, for the selected-pet summary.
  final Map<String, CareAttentionUnits> petAttention;

  /// Unknown pet IDs read as unavailable, never as clear.
  CarePetStatus statusFor(String petId) =>
      petStatus[petId] ?? CarePetStatus.unavailable;

  CareAttentionUnits selectedPetAttention(String petId) =>
      petAttention[petId] ?? CareAttentionUnits.none;
}

/// Builds the attention snapshot from already-read inputs. Pure, so the
/// loading, error, mute and clock rules can be tested without providers.
///
/// [loading] and [failed] come from the inputs' async states. Either one
/// yields the explicit loading or unavailable snapshot, never a clear result.
/// [elapsed] is the time since the entries were read (see
/// `careAttentionReadAtProvider`), applied the same way as the Care list.
CareAttentionSnapshot buildCareAttentionSnapshot({
  required bool loading,
  required bool failed,
  required List<Pet> pets,
  required List<HealthEntry> entries,
  required Map<String, List<HealthHistoryEntry>> histories,
  required Set<String> mutedPetIds,
  Duration elapsed = Duration.zero,
}) {
  if (loading) return const CareAttentionLoading();
  if (failed) return const CareAttentionUnavailable();

  final shellPets = PetListController().guardianShellPets(pets);
  // Passed-away pets are excluded here, so their care never reaches the
  // household aggregate or the badge (#2974, Copilot review). The household
  // works from the same eligible set as the selector.
  final eligible = orderedCareEligiblePets(shellPets);
  final eligibleIds = eligible.map((pet) => pet.id).toSet();

  // Default list filters for the household view (same as the list's defaults).
  const defaultFilters = PetCareGlobalEventsFilters();
  final visible = filterPetCareGlobalEvents(
    entries,
    eligible,
    defaultFilters,
    histories,
  );

  final household = careHouseholdAttention<HealthEntry>(
    items: visible,
    scheduleOf: (e) => e.schedule,
    petIdOf: (e) => e.petId,
    eligiblePetIds: eligibleIds,
    mutedPetIds: mutedPetIds,
    elapsed: elapsed,
  );

  final petStatus = <String, CarePetStatus>{};
  final petAttention = <String, CareAttentionUnits>{};
  for (final pet in eligible) {
    final petEntries = entries.where((e) => e.petId == pet.id).toList();
    petStatus[pet.id] = carePetStatusFor<HealthEntry>(
      petEntries,
      (e) => e.schedule,
      elapsed: elapsed,
    );
    petAttention[pet.id] = careAttentionForItems<HealthEntry>(
      petEntries,
      (e) => e.schedule,
      elapsed: elapsed,
    );
  }

  return CareAttentionResolved(
    eligiblePets: eligible,
    household: household,
    petStatus: petStatus,
    petAttention: petAttention,
  );
}

/// Builds the attention snapshot from pets, care entries, histories and mute
/// preferences. Gating matches the Care nav badge it replaces. Watches the
/// attention clock and refetch rule, so it advances like the Care list.
final careAttentionSnapshotProvider =
    Provider.autoDispose<CareAttentionSnapshot>((ref) {
      ref.watch(careAttentionRefreshProvider);
      final now = ref.watch(careAttentionNowProvider);
      final readAt = ref.watch(careAttentionReadAtProvider);

      final petsAsync = ref.watch(petListProvider);
      final entriesAsync = ref.watch(healthEntriesNotifierProvider);
      final historiesAsync = ref.watch(guardianGlobalEventHistoriesProvider);
      final prefsAsync = ref.watch(notificationPreferencesProvider);

      // Mute preferences gate the read too: without them a muted pet could count
      // toward the household total. Loading with no value is never resolved.
      return buildCareAttentionSnapshot(
        loading:
            petsAsync.isLoading ||
            entriesAsync.isLoading ||
            historiesAsync.isLoading ||
            (prefsAsync.isLoading && !prefsAsync.hasValue),
        failed:
            petsAsync.hasError ||
            entriesAsync.hasError ||
            historiesAsync.hasError ||
            prefsAsync.hasError,
        pets: petsAsync.valueOrNull ?? const [],
        entries: entriesAsync.valueOrNull ?? const [],
        histories: historiesAsync.valueOrNull ?? const {},
        mutedPetIds: prefsAsync.valueOrNull?.mutedPetIds.toSet() ?? <String>{},
        elapsed: now.difference(readAt),
      );
    });
