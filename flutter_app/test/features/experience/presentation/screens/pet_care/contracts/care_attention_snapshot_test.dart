import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_providers.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';

import '../../../../../../helpers/care_schedule_entries.dart';

Pet _pet(String id, {bool passedAway = false}) => Pet(
  id: id,
  name: 'Pet $id',
  species: 'Dog',
  breed: '',
  createdAt: DateTime(2024, 1, 1),
  passedAway: passedAway,
);

CareAttentionSnapshot _build({
  bool loading = false,
  bool failed = false,
  List<Pet>? pets,
  required List<HealthEntry> entries,
  Set<String> muted = const {},
}) => buildCareAttentionSnapshot(
  loading: loading,
  failed: failed,
  pets: pets ?? [_pet('pet-a'), _pet('pet-b')],
  entries: entries,
  histories: const {},
  mutedPetIds: muted,
);

CareAttentionResolved _resolved(CareAttentionSnapshot snapshot) {
  expect(snapshot, isA<CareAttentionResolved>());
  return snapshot as CareAttentionResolved;
}

void main() {
  group('explicit loading and unavailable reads', () {
    test('inputs still loading never resolve to clear', () {
      final snapshot = _build(
        loading: true,
        entries: [
          scheduledEntry(id: 'a', name: 'Flea', petId: 'pet-a', dueInDays: -1),
        ],
      );

      expect(snapshot, isA<CareAttentionLoading>());
    });

    test('a failed read is unavailable even with a clear-looking list', () {
      final snapshot = _build(failed: true, entries: const []);

      expect(snapshot, isA<CareAttentionUnavailable>());
    });
  });

  group('resolved read', () {
    test(
      'a muted pet is omitted from the household but keeps its own counts',
      () {
        final resolved = _resolved(
          _build(
            entries: [
              scheduledEntry(
                id: 'a',
                name: 'Flea',
                petId: 'pet-a',
                dueInDays: 0,
              ),
              scheduledEntry(
                id: 'b',
                name: 'Worm',
                petId: 'pet-b',
                dueInDays: -1,
              ),
            ],
            muted: {'pet-b'},
          ),
        );

        expect(resolved.household.units.total, 1);
        expect(resolved.household.units.dueToday, 1);
        expect(resolved.household.mutedOmittedPetCount, 1);
        expect(resolved.selectedPetAttention('pet-b').overdue, 1);
        expect(resolved.statusFor('pet-b'), CarePetStatus.overdue);
      },
    );

    test('a muted pet with overdue care is never shown as clear', () {
      final resolved = _resolved(
        _build(
          entries: [
            scheduledEntry(
              id: 'b',
              name: 'Worm',
              petId: 'pet-b',
              dueInDays: -2,
            ),
          ],
          muted: {'pet-b'},
        ),
      );

      expect(resolved.household.units.isEmpty, isTrue);
      expect(resolved.household.mutedOmittedPetCount, 1);
      expect(resolved.statusFor('pet-b'), isNot(CarePetStatus.noCarePlanned));
      expect(resolved.statusFor('pet-b'), isNot(CarePetStatus.upToDate));
    });

    test('a pet with no care entries reads as no care planned', () {
      final resolved = _resolved(_build(entries: const []));

      expect(resolved.statusFor('pet-a'), CarePetStatus.noCarePlanned);
      expect(resolved.household.units, CareAttentionUnits.none);
    });

    test('an unknown pet ID reads as unavailable, never clear', () {
      final resolved = _resolved(_build(entries: const []));

      expect(resolved.statusFor('not-a-pet'), CarePetStatus.unavailable);
      expect(
        resolved.selectedPetAttention('not-a-pet'),
        CareAttentionUnits.none,
      );
    });

    test('passed-away pets are excluded from the eligible selector list', () {
      final resolved = _resolved(
        _build(
          pets: [_pet('pet-a'), _pet('pet-gone', passedAway: true)],
          entries: const [],
        ),
      );

      expect(resolved.eligiblePets.map((pet) => pet.id), ['pet-a']);
    });
  });

  group('passed-away pets (Copilot regression, #2974)', () {
    test(
      'a passed-away pet\'s overdue care does not add to household attention',
      () {
        final resolved = _resolved(
          _build(
            pets: [_pet('pet-a'), _pet('pet-gone', passedAway: true)],
            entries: [
              scheduledEntry(
                id: 'g',
                name: 'Worm',
                petId: 'pet-gone',
                dueInDays: -1,
              ),
            ],
          ),
        );

        expect(resolved.household.units, CareAttentionUnits.none);
        expect(resolved.household.mutedOmittedPetCount, 0);
        expect(resolved.eligiblePets.map((pet) => pet.id), ['pet-a']);
      },
    );

    test(
      'a passed-away pet\'s due-today care does not add to the total while an active pet is still counted',
      () {
        final resolved = _resolved(
          _build(
            pets: [_pet('pet-a'), _pet('pet-gone', passedAway: true)],
            entries: [
              scheduledEntry(
                id: 'a',
                name: 'Flea',
                petId: 'pet-a',
                dueInDays: 0,
              ),
              scheduledEntry(
                id: 'g',
                name: 'Worm',
                petId: 'pet-gone',
                dueInDays: 0,
              ),
            ],
          ),
        );

        expect(resolved.household.units.dueToday, 1);
        expect(resolved.household.units.total, 1);
      },
    );
  });
}
