import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_scope_contract.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

Pet _pet(
  String id, {
  String name = 'Pet',
  DateTime? createdAt,
  bool passedAway = false,
}) {
  return Pet(
    id: id,
    name: name,
    species: 'Dog',
    createdAt: createdAt,
    passedAway: passedAway,
  );
}

void main() {
  const eligible = ['a', 'b', 'c'];

  group('resolveCareScopeLink', () {
    test('pending until the eligible pet list has loaded successfully', () {
      final outcome = resolveCareScopeLink(
        requestedIds: {'a'},
        eligiblePetIds: eligible,
        eligibleLoaded: false,
      );

      expect(outcome.isPending, isTrue);
      expect(outcome.scope, isNull);
    });

    test('no query starts on All with no seeded filter', () {
      final outcome = resolveCareScopeLink(
        requestedIds: const {},
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(outcome.scope, const CareScope.all());
      expect(outcome.seededListFilter, isEmpty);
    });

    test('a single eligible ID selects that pet', () {
      final outcome = resolveCareScopeLink(
        requestedIds: {'b'},
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(outcome.scope, const CareScope.pet('b'));
    });

    test('a duplicate single ID is still one pet', () {
      // Requested IDs are a set, so "b,b" arrives as one distinct ID.
      final outcome = resolveCareScopeLink(
        requestedIds: {'b'},
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(outcome.scope, const CareScope.pet('b'));
    });

    test('a multi-ID link opens All seeded with the eligible IDs', () {
      final outcome = resolveCareScopeLink(
        requestedIds: {'a', 'c'},
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(outcome.scope, const CareScope.all());
      expect(outcome.seededListFilter, {'a', 'c'});
    });

    test(
      'a multi-ID link with one survivor keeps All and a one-pet filter',
      () {
        final outcome = resolveCareScopeLink(
          requestedIds: {'a', 'zzz'},
          eligiblePetIds: eligible,
          eligibleLoaded: true,
        );

        expect(outcome.scope, const CareScope.all());
        expect(outcome.seededListFilter, {'a'});
      },
    );

    test('an invalid-only link falls back to All without a seed', () {
      final outcome = resolveCareScopeLink(
        requestedIds: {'zzz'},
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(outcome.scope, const CareScope.all());
      expect(outcome.seededListFilter, isEmpty);
    });

    test(
      'an invalid-only link does not replace a still-valid local selection',
      () {
        final outcome = resolveCareScopeLink(
          requestedIds: {'zzz'},
          eligiblePetIds: eligible,
          eligibleLoaded: true,
          localScope: const CareScope.pet('c'),
        );

        expect(outcome.scope, const CareScope.pet('c'));
      },
    );
  });

  group('reconcileCareScope', () {
    test('a selected pet that lost access falls back to All', () {
      final scope = reconcileCareScope(
        scope: const CareScope.pet('gone'),
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(scope, const CareScope.all());
    });

    test('an All filter drops inaccessible IDs', () {
      final scope = reconcileCareScope(
        scope: const CareScope.all(listFilter: {'a', 'gone'}),
        eligiblePetIds: eligible,
        eligibleLoaded: true,
      );

      expect(scope, const CareScope.all(listFilter: {'a'}));
    });

    test('a load error does not clear a valid selection', () {
      final scope = reconcileCareScope(
        scope: const CareScope.pet('b'),
        eligiblePetIds: const [],
        eligibleLoaded: false,
      );

      expect(scope, const CareScope.pet('b'));
    });
  });

  group('compact rail selection', () {
    test('maps scope to rail IDs and back', () {
      expect(careCompactRailSelectedPetIds(const CareScope.all()), isEmpty);
      expect(careCompactRailSelectedPetIds(const CareScope.pet('b')), {'b'});
      expect(
        careCompactRailSelectedPetIds(
          const CareScope.all(listFilter: {'a', 'b'}),
        ),
        {'a', 'b'},
      );
      expect(careScopeForRailSelection({}), const CareScope.all());
      expect(careScopeForRailSelection({'b'}), const CareScope.pet('b'));
      expect(
        careScopeForRailSelection({'a', 'b'}),
        const CareScope.all(listFilter: {'a', 'b'}),
      );
    });

    test('display selection shows all eligible pets on household All', () {
      const eligible = {'a', 'b', 'c'};
      expect(
        careCompactRailDisplaySelectedPetIds(const CareScope.all(), eligible),
        eligible,
      );
      expect(
        careCompactRailDisplaySelectedPetIds(
          const CareScope.all(listFilter: {'a'}),
          eligible,
        ),
        {'a'},
      );
      expect(
        careCompactRailDisplaySelectedPetIds(
          const CareScope.pet('b'),
          eligible,
        ),
        {'b'},
      );
    });

    test('tap narrows household All to one pet, then adds and removes', () {
      CareScope tap(CareScope scope, String id, [Set<String>? eligible]) =>
          careScopeAfterRailTap(
            scope: scope,
            petId: id,
            eligiblePetIds: eligible ?? const {'a', 'b', 'c'},
          );
      const all = CareScope.all();

      expect(tap(all, 'a'), const CareScope.pet('a'));
      expect(
        tap(const CareScope.all(listFilter: {'a', 'b', 'c'}), 'a'),
        const CareScope.all(listFilter: {'b', 'c'}),
      );
      expect(
        tap(const CareScope.pet('a'), 'b'),
        const CareScope.all(listFilter: {'a', 'b'}),
      );
      expect(
        tap(const CareScope.all(listFilter: {'a', 'b'}), 'a'),
        const CareScope.pet('b'),
      );
      expect(
        tap(const CareScope.all(listFilter: {'a', 'b'}), 'c'),
        const CareScope.all(listFilter: {'a', 'b', 'c'}),
      );
      expect(tap(const CareScope.pet('a'), 'a'), all);
      expect(tap(all, 'a', {'a'}), const CareScope.pet('a'));
      expect(tap(const CareScope.pet('a'), 'a', {'a'}), all);
    });
  });

  group('orderedCareEligiblePets', () {
    test(
      'orders by creation date, then name, then ID, and drops passed-away pets',
      () {
        final pets = orderedCareEligiblePets([
          _pet('z', name: 'Zed', createdAt: DateTime(2024, 1, 2)),
          _pet('y', name: 'Ada', createdAt: DateTime(2024, 1, 1)),
          _pet('x', passedAway: true, createdAt: DateTime(2023, 1, 1)),
          _pet('w', name: 'Ada', createdAt: DateTime(2024, 1, 1)),
        ]);

        expect(pets.map((p) => p.id).toList(), ['w', 'y', 'z']);
      },
    );
  });
}
