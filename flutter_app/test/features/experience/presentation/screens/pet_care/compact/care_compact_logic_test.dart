// Pure compact Care list-state and filter helpers (#2976).
import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_taxonomy/care_taxonomy.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/widgets/manage_events_collection_filter.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/widgets/manage_events_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/pet_profile/screens/widgets/pet_care_global_events_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_filters.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/compact/care_compact_list_state.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations_en.dart';

import 'care_compact_test_helpers.dart'
    show luna, milo, rex, scheduledEntry, allFixture;

CareCompactListModel _classify(
  List<HealthEntry> scopeEntries, {
  List<HealthEntry>? visible,
  bool filtersActive = false,
  Set<String>? petIds,
}) => classifyCareCompactList(
  scopePetIds: petIds ?? {for (final e in scopeEntries) e.petId},
  scopeEntries: scopeEntries,
  unfilteredVisible: scopeEntries,
  visible: visible ?? scopeEntries,
  filtersActive: filtersActive,
);

HealthEntry _paused(String id) => scheduledEntry(
  id: id,
  petId: rex.id,
  name: id,
  entryStatus: 'paused',
  open: const [],
);

HealthEntry _closed(String id) => scheduledEntry(
  id: id,
  petId: rex.id,
  name: id,
  entryStatus: 'closed',
  open: const [],
);

void main() {
  group('classifyCareCompactList', () {
    test('history alone is no active plan', () {
      final model = _classify([_closed('c')], petIds: {rex.id});
      expect(model.kind, CareCompactBodyKind.noActivePlan);
      expect(model.parts.closed, hasLength(1));
    });

    test('paused without an active plan is paused only', () {
      expect(
        _classify([_paused('p'), _closed('c')]).kind,
        CareCompactBodyKind.pausedOnly,
      );
    });

    test('future care only is all clear with Upcoming', () {
      final model = _classify([
        scheduledEntry(id: 'f', petId: rex.id, name: 'f', dueInDays: 3),
      ]);
      expect(model.kind, CareCompactBodyKind.rows);
      expect(model.allClear, isTrue);
      expect(model.hasUpcoming, isTrue);
    });

    test('an overdue pet is never all clear, muted or not', () {
      final model = _classify([
        scheduledEntry(id: 'o', petId: luna.id, name: 'o', dueInDays: -1),
        scheduledEntry(id: 'f', petId: rex.id, name: 'f', dueInDays: 3),
      ]);
      expect(model.allClear, isFalse);
    });

    test('filters hiding rows give filtered empty', () {
      final model = _classify(
        allFixture(),
        visible: const [],
        filtersActive: true,
      );
      expect(model.kind, CareCompactBodyKind.filteredEmpty);
    });

    test('filters do not change plan state or all-clear', () {
      final entries = [
        scheduledEntry(id: 'o', petId: rex.id, name: 'o', dueInDays: -1),
        _closed('c'),
      ];
      final model = _classify(
        entries,
        visible: [entries.last],
        filtersActive: true,
      );
      expect(model.kind, CareCompactBodyKind.rows);
      expect(model.allClear, isFalse);
    });
  });

  group('compact filters', () {
    final l = AppLocalizationsEn();
    const filters = PetCareGlobalEventsFilters(
      eventFilters: ManageEventsFilters(families: {CareFamily.medication}),
      cohorts: {PetCareEventsCohortFilter.fosterPets},
    );

    test('selected-pet scope applies only that pet, never the cohort', () {
      final effective = careCompactEffectiveFilters(
        filters,
        CareScope.pet(rex.id),
      );
      expect(effective.petIds, {rex.id});
      expect(effective.cohorts, isEmpty);
      expect(effective.eventFilters.families, {CareFamily.medication});
    });

    test('All applies the pets-shown selection', () {
      final effective = careCompactEffectiveFilters(
        filters,
        CareScope.all(listFilter: {luna.id}),
      );
      expect(effective.petIds, {luna.id});
      expect(effective.cohorts, {PetCareEventsCohortFilter.fosterPets});
    });

    test('pet dimensions are offered on All only', () {
      final all = careCompactFilterDimensions(
        l: l,
        scope: const CareScope.all(),
        eligiblePets: const [rex, luna, milo],
      ).map((d) => d.id);
      expect(all.first, ManageEventsCollectionFilterIds.pet);
      expect(all, contains(ManageEventsCollectionFilterIds.cohort));

      final pet = careCompactFilterDimensions(
        l: l,
        scope: CareScope.pet(rex.id),
        eligiblePets: const [rex, luna, milo],
      ).map((d) => d.id);
      expect(pet, isNot(contains(ManageEventsCollectionFilterIds.pet)));
      expect(pet, isNot(contains(ManageEventsCollectionFilterIds.cohort)));
    });

    test('one eligible pet hides the pets dimension unless seeded', () {
      bool shows(CareScope scope) =>
          careCompactShowsPetDimension(scope, const [rex]);
      expect(shows(const CareScope.all()), isFalse);
      expect(shows(CareScope.all(listFilter: {rex.id})), isTrue);
    });

    test('a change in pet scope keeps the hidden cohort', () {
      final change = careCompactFilterChange(
        selections: const {},
        current: filters,
        scope: CareScope.pet(rex.id),
      );
      expect(change.petIds, isNull);
      expect(change.listFilters.cohorts, {
        PetCareEventsCohortFilter.fosterPets,
      });
      expect(change.listFilters.eventFilters.families, isEmpty);
    });

    test('a change on All returns the pet selection separately', () {
      final change = careCompactFilterChange(
        selections: {
          ManageEventsCollectionFilterIds.pet: {
            ManageEventsCollectionFilterIds.petChoice(milo.id),
          },
        },
        current: filters,
        scope: const CareScope.all(),
      );
      expect(change.petIds, {milo.id});
      expect(change.listFilters.petIds, isEmpty);
    });

    test('pet-list selections are not removable chips', () {
      const eligible = [rex, luna, milo];
      final dimensions = careCompactFilterDimensions(
        l: l,
        scope: CareScope.all(listFilter: {luna.id}),
        eligiblePets: eligible,
      );
      final selections = careCompactSelections(
        const PetCareGlobalEventsFilters(),
        CareScope.all(listFilter: {luna.id}),
      );
      final chips = careCompactRemovableChips(
        dimensions: dimensions,
        selections: selections,
      );
      expect(chips, isEmpty);
      expect(
        careCompactListFilteringActive(
          dimensions: dimensions,
          selections: selections,
          scope: CareScope.all(listFilter: {luna.id}),
          eligiblePets: eligible,
        ),
        isTrue,
      );
    });

    test('clear non-pet selections keeps the pet dimension', () {
      final cleared = careCompactClearNonPetSelections({
        ManageEventsCollectionFilterIds.pet: {
          ManageEventsCollectionFilterIds.petChoice(milo.id),
        },
        ManageEventsCollectionFilterIds.family: {CareFamily.dental.name},
      });
      expect(
        cleared[ManageEventsCollectionFilterIds.pet],
        {ManageEventsCollectionFilterIds.petChoice(milo.id)},
      );
      expect(cleared[ManageEventsCollectionFilterIds.family], isEmpty);
    });
  });
}
