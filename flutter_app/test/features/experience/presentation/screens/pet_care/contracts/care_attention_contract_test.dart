import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_contract.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';

import '../../../../../../helpers/care_schedule_entries.dart';

CareHouseholdAttention _household(
  List<HealthEntry> entries, {
  required Set<String> eligible,
  Set<String> muted = const {},
}) {
  return careHouseholdAttention<HealthEntry>(
    items: entries,
    scheduleOf: (e) => e.schedule,
    petIdOf: (e) => e.petId,
    eligiblePetIds: eligible,
    mutedPetIds: muted,
  );
}

void main() {
  group('household attention (All summary and nav badge)', () {
    test('muted pets are excluded from the total', () {
      final household = _household(
        [
          scheduledEntry(id: 'a', name: 'Flea', petId: 'pet-a', dueInDays: -1),
          scheduledEntry(id: 'b', name: 'Brush', petId: 'pet-b', dueInDays: 0),
        ],
        eligible: {'pet-a', 'pet-b'},
        muted: {'pet-b'},
      );

      expect(household.units.total, 1);
      expect(household.units, const CareAttentionUnits(overdue: 1));
    });

    test(
      'a muted pet with attention is counted once in mutedOmittedPetCount',
      () {
        final household = _household(
          [
            scheduledEntry(
              id: 'a',
              name: 'Flea',
              petId: 'pet-a',
              dueInDays: -1,
            ),
            scheduledEntry(
              id: 'a2',
              name: 'Worm',
              petId: 'pet-a',
              dueInDays: 0,
            ),
          ],
          eligible: {'pet-a'},
          muted: {'pet-a'},
        );

        expect(household.units.isEmpty, isTrue);
        expect(household.mutedOmittedPetCount, 1);
      },
    );

    test(
      'a muted pet without attention does not increment the omitted count',
      () {
        final household = _household(
          [
            scheduledEntry(
              id: 'up',
              name: 'Groom',
              petId: 'pet-m',
              dueInDays: 14,
            ),
          ],
          eligible: {'pet-m'},
          muted: {'pet-m'},
        );

        expect(household.mutedOmittedPetCount, 0);
      },
    );

    test('zero total with omitted attention is distinct from all-clear', () {
      final household = _household(
        [scheduledEntry(id: 'a', name: 'Flea', petId: 'pet-a', dueInDays: -1)],
        eligible: {'pet-a'},
        muted: {'pet-a'},
      );

      expect(household.units.total, 0);
      expect(household.mutedOmittedPetCount, 1);
    });

    test('entries for pets outside eligibility are ignored', () {
      final household = _household(
        [scheduledEntry(id: 'x', name: 'Flea', petId: 'other', dueInDays: -1)],
        eligible: {'pet-a'},
      );

      expect(household.units.isEmpty, isTrue);
    });
  });

  group('per-pet status (unfiltered, precedence)', () {
    CarePetStatus statusOf(List<HealthEntry> entries) =>
        carePetStatusFor<HealthEntry>(entries, (e) => e.schedule);

    test('overdue wins over due today and an active plan', () {
      expect(
        statusOf([
          scheduledEntry(id: 'o', name: 'Flea', dueInDays: -1),
          scheduledEntry(id: 'd', name: 'Brush', dueInDays: 0),
        ]),
        CarePetStatus.overdue,
      );
    });

    test('not recorded counts as overdue', () {
      expect(
        statusOf([
          scheduledEntry(
            id: 'nr',
            name: 'Flea',
            dueInDays: 0,
            status: CareOccurrenceStatus.notRecorded,
            time: '07:00',
          ),
        ]),
        CarePetStatus.overdue,
      );
    });

    test('due today with no overdue reads as dueToday', () {
      expect(
        statusOf([scheduledEntry(id: 'd', name: 'Brush', dueInDays: 0)]),
        CarePetStatus.dueToday,
      );
    });

    test('an active plan with nothing due is up to date', () {
      expect(
        statusOf([scheduledEntry(id: 'up', name: 'Groom', dueInDays: 14)]),
        CarePetStatus.upToDate,
      );
    });

    test('paused care without an active plan is pausedOnly', () {
      expect(
        statusOf([
          scheduledEntry(
            id: 'p',
            name: 'Vitamins',
            dueInDays: 14,
            entryStatus: 'paused',
          ),
        ]),
        CarePetStatus.pausedOnly,
      );
    });

    test('completed history alone does not establish a plan', () {
      expect(
        statusOf([
          scheduledEntry(
            id: 'done',
            name: 'Old course',
            dueInDays: 14,
            entryStatus: 'completed',
          ),
        ]),
        CarePetStatus.noCarePlanned,
      );
    });

    test('a pet with no care items is noCarePlanned', () {
      expect(statusOf(const []), CarePetStatus.noCarePlanned);
    });
  });
}
