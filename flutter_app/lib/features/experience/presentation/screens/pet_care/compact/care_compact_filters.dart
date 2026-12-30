/// Compact Care list filters (#2976, 02A).
///
/// 02A owns list-filter state. The pet-list dimension (**Pets shown in list**)
/// is the All scope's `listFilter`, held by `careScopeControllerProvider`
/// (01A). The other dimensions live in [careCompactListFiltersProvider]. Both
/// are session local and reset on sign-out and account switch, so 02C can
/// capture and restore them for a profile return.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pet_profile_app/core/widgets/collection_filter/collection_filter.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import '../../../pet_profile/screens/widgets/manage_events_collection_filter.dart';
import '../../../pet_profile/screens/widgets/pet_care_global_events_filters.dart';
import '../contracts/care_scope_contract.dart';
import '../contracts/care_scope_state.dart';

/// Non-pet list filters for compact Care. `petIds` is always empty here: the
/// pet-list selection is the scope's `listFilter`.
class CareCompactListFilters extends Notifier<PetCareGlobalEventsFilters> {
  @override
  PetCareGlobalEventsFilters build() {
    ref.watch(careScopeAccountIdProvider);
    ref.watch(careScopeSessionEpochProvider);
    return const PetCareGlobalEventsFilters();
  }

  void set(PetCareGlobalEventsFilters next) {
    state = next.copyWith(petIds: const {});
  }

  void reset() => state = const PetCareGlobalEventsFilters();
}

final careCompactListFiltersProvider =
    NotifierProvider<CareCompactListFilters, PetCareGlobalEventsFilters>(
      CareCompactListFilters.new,
    );

/// The `?pet=` value compact Care resolved in each **route entry**.
///
/// A route entry is the Navigator route of the Care page: the `ModalRoute`
/// that `/pc/events` was opened into. It outlives the list widget, so a
/// remount inside it, for example a resize across 600 px, finds the value
/// already consumed and keeps the held scope, including later filter and
/// selector changes. Returning from a profile opened with `context.push`
/// (push-first rule, `shell_return_navigation.dart`) pops back to the same
/// route entry. Navigating away and opening a link again creates a new route
/// entry with nothing consumed, so even the same `?pet=` value resolves again.
/// Within a route entry, a different `?pet=` value is a new link.
///
/// Entries are held weakly, so a disposed route frees its record. The record
/// is rebuilt, and so cleared, on sign-out and account switch with the scope.
class CareCompactLinkEntries {
  final Expando<String> _consumed = Expando('careCompactConsumedLink');

  /// The `?pet=` value already resolved in [entry], or null when none was.
  String? consumedIn(Object entry) => _consumed[entry];

  /// Records [link] (`''` for no `?pet=`) as resolved in [entry]. Writing does
  /// not notify, so it is safe during build.
  void consume(Object entry, String link) => _consumed[entry] = link;
}

final careCompactLinkEntriesProvider = Provider<CareCompactLinkEntries>((ref) {
  ref.watch(careScopeAccountIdProvider);
  ref.watch(careScopeSessionEpochProvider);
  return CareCompactLinkEntries();
});

/// Whether the **Pets shown in list** dimension is offered. It applies on All
/// only, with more than one eligible pet or a seeded selection to remove.
bool careCompactShowsPetDimension(CareScope scope, List<Pet> eligiblePets) =>
    scope.kind == CareScopeKind.all &&
    (eligiblePets.length > 1 || scope.listFilter.isNotEmpty);

/// Filter dimensions that apply to [scope]. In selected-pet scope the pet-list
/// dimensions (pets shown, cohort) do not apply and are not offered.
List<CollectionFilterDimension> careCompactFilterDimensions({
  required AppLocalizations l,
  required CareScope scope,
  required List<Pet> eligiblePets,
}) {
  final base = buildGlobalEventsFilterDimensions(l: l, shellPets: eligiblePets);
  if (scope.kind == CareScopeKind.pet) {
    return base
        .where((d) => d.id != ManageEventsCollectionFilterIds.cohort)
        .toList();
  }
  return [
    if (careCompactShowsPetDimension(scope, eligiblePets))
      CollectionFilterDimension(
        id: ManageEventsCollectionFilterIds.pet,
        label: l.careCompactPetsShownInList,
        choices: [
          for (final pet in eligiblePets)
            CollectionFilterChoice(
              id: ManageEventsCollectionFilterIds.petChoice(pet.id),
              label: pet.name,
            ),
        ],
      ),
    ...base,
  ];
}

/// Selections shown in the filter UI for [scope].
CollectionFilterSelections careCompactSelections(
  PetCareGlobalEventsFilters listFilters,
  CareScope scope,
) {
  final selections = selectionsFromPetCareGlobalEventsFilters(
    listFilters.copyWith(
      petIds: scope.kind == CareScopeKind.all ? scope.listFilter : const {},
    ),
  );
  if (scope.kind == CareScopeKind.pet) {
    selections[ManageEventsCollectionFilterIds.cohort] = {};
  }
  return selections;
}

/// Active selections in the dimensions that apply, in dimension order.
List<ActiveFilterChipSpec> careCompactActiveChips({
  required List<CollectionFilterDimension> dimensions,
  required CollectionFilterSelections selections,
}) => CollectionFilterController.activeChips(
  dimensions: dimensions,
  selections: selections,
);

/// Removable chips below the list: every active dimension except **Pets shown
/// in list**, which the pet rail already communicates.
List<ActiveFilterChipSpec> careCompactRemovableChips({
  required List<CollectionFilterDimension> dimensions,
  required CollectionFilterSelections selections,
}) => careCompactActiveChips(dimensions: dimensions, selections: selections)
    .where((chip) => chip.dimensionId != ManageEventsCollectionFilterIds.pet)
    .toList();

/// Whether [scope] limits the list to a strict subset of [eligiblePets].
bool careCompactPetListNarrows(CareScope scope, List<Pet> eligiblePets) {
  if (scope.kind != CareScopeKind.all || scope.listFilter.isEmpty) {
    return false;
  }
  final eligibleIds = {for (final pet in eligiblePets) pet.id};
  return scope.listFilter.length != eligibleIds.length ||
      !eligibleIds.containsAll(scope.listFilter);
}

/// Whether list filters (pets subset or non-pet dimensions) can hide rows.
bool careCompactListFilteringActive({
  required List<CollectionFilterDimension> dimensions,
  required CollectionFilterSelections selections,
  required CareScope scope,
  required List<Pet> eligiblePets,
}) =>
    careCompactRemovableChips(
      dimensions: dimensions,
      selections: selections,
    ).isNotEmpty ||
    careCompactPetListNarrows(scope, eligiblePets);

/// Clears non-pet selections; keeps the pet-list dimension for the sheet.
CollectionFilterSelections careCompactClearNonPetSelections(
  CollectionFilterSelections selections,
) {
  final pet = selections[ManageEventsCollectionFilterIds.pet] ?? const {};
  final cleared = CollectionFilterController.clearAll(selections);
  if (pet.isNotEmpty) {
    cleared[ManageEventsCollectionFilterIds.pet] = Set<String>.from(pet);
  }
  return cleared;
}

/// Filters the list applies for [scope]: the selected pet only, or All with
/// the pet-list and cohort selections. The selected pet is never changed by a
/// list filter.
PetCareGlobalEventsFilters careCompactEffectiveFilters(
  PetCareGlobalEventsFilters listFilters,
  CareScope scope,
) {
  if (scope.kind == CareScopeKind.pet) {
    return listFilters.copyWith(cohorts: const {}, petIds: {scope.petId!});
  }
  return listFilters.copyWith(petIds: scope.listFilter);
}

/// Pets in [scope], ignoring list filters. Base for plan states, all-clear and
/// filtered-empty detection.
List<Pet> careCompactScopePets(CareScope scope, List<Pet> eligiblePets) {
  if (scope.kind == CareScopeKind.all) return eligiblePets;
  return eligiblePets.where((pet) => pet.id == scope.petId).toList();
}

/// Result of a filter UI change: the non-pet filters to store and, on All,
/// the pet-list selection for the scope controller.
class CareCompactFilterChange {
  const CareCompactFilterChange({required this.listFilters, this.petIds});

  final PetCareGlobalEventsFilters listFilters;

  /// Null in selected-pet scope, where the pet list does not apply.
  final Set<String>? petIds;
}

/// Maps a filter UI selection back to state. In selected-pet scope the hidden
/// cohort selection is kept, so it applies again on All.
CareCompactFilterChange careCompactFilterChange({
  required CollectionFilterSelections selections,
  required PetCareGlobalEventsFilters current,
  required CareScope scope,
}) {
  final parsed = guardianGlobalEventsFiltersFromSelections(selections);
  if (scope.kind == CareScopeKind.pet) {
    return CareCompactFilterChange(
      listFilters: parsed.copyWith(cohorts: current.cohorts, petIds: const {}),
    );
  }
  return CareCompactFilterChange(
    listFilters: parsed.copyWith(petIds: const {}),
    petIds: parsed.petIds,
  );
}
