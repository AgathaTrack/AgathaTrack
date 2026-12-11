import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/experience/presentation/screens/pet_care/contracts/care_attention_clock.dart';

import '../../../../../../helpers/care_schedule_entries.dart';

void main() {
  group('attention refetch rule (same as the Care list)', () {
    test('14 minutes on the same pet-home day does not refetch', () {
      expect(
        careAttentionRefetchIsDue(
          elapsed: const Duration(minutes: 14),
          asOfs: [careAsOfNow(time: '09:00')],
        ),
        isFalse,
      );
    });

    test('15 minutes since the read refetches', () {
      expect(
        careAttentionRefetchIsDue(
          elapsed: const Duration(minutes: 15),
          asOfs: [careAsOfNow(time: '09:00')],
        ),
        isTrue,
      );
    });

    test('a pet-home midnight rollover refetches before 15 minutes', () {
      expect(
        careAttentionRefetchIsDue(
          elapsed: const Duration(minutes: 10),
          asOfs: [careAsOfNow(time: '23:55')],
        ),
        isTrue,
      );
    });

    test('no reads yet never refetches on midnight alone', () {
      expect(
        careAttentionRefetchIsDue(
          elapsed: const Duration(minutes: 5),
          asOfs: const [null],
        ),
        isFalse,
      );
    });
  });

  group('midnight rollover helper', () {
    test('zero or negative elapsed never crosses midnight', () {
      expect(
        careReadCrossedPetHomeMidnight([
          careAsOfNow(time: '23:59'),
        ], Duration.zero),
        isFalse,
      );
    });

    test('crossing is judged on the pet-home clock of each read', () {
      expect(
        careReadCrossedPetHomeMidnight([
          careAsOfNow(time: '23:00'),
        ], const Duration(minutes: 59)),
        isFalse,
      );
      expect(
        careReadCrossedPetHomeMidnight([
          careAsOfNow(time: '23:00'),
        ], const Duration(minutes: 60)),
        isTrue,
      );
    });
  });
}
