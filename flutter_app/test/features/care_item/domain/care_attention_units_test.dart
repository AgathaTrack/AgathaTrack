import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';

import '../../../helpers/care_schedule_entries.dart';

CareItemSchedule _schedule(
  List<OpenOccurrence> open, {
  bool fixed = false,
  String status = 'active',
}) {
  return CareItemSchedule(
    entryId: 'entry',
    petId: 'pet-1',
    name: 'Care',
    isFixedSchedule: fixed,
    status: status,
    openOccurrences: open,
    asOf: careAsOfNow(),
  );
}

OpenOccurrence _slot(
  String id, {
  required CareOccurrenceStatus status,
  String? time,
  int dayOffset = 0,
}) {
  return OpenOccurrence(
    id: id,
    date: careToday().add(Duration(days: dayOffset)),
    time: time,
    status: status,
    origin: CareOccurrenceOrigin.computed,
  );
}

void main() {
  group('careAttentionForSchedule (non-stacked, per occurrence)', () {
    test('two same-day slots count twice, including a later-today slot', () {
      final units = careAttentionForSchedule(
        _schedule([
          _slot('a', status: CareOccurrenceStatus.comingUp, time: '10:00'),
          _slot('b', status: CareOccurrenceStatus.comingUp, time: '20:00'),
        ]),
      );

      expect(units.dueToday, 2);
      expect(units.overdue, 0);
      expect(units.total, 2);
    });

    test('an overdue slot and a later-today slot split across buckets', () {
      final units = careAttentionForSchedule(
        _schedule([
          _slot('late', status: CareOccurrenceStatus.overdue, time: '07:00'),
          _slot('later', status: CareOccurrenceStatus.comingUp, time: '20:00'),
        ]),
      );

      expect(units, const CareAttentionUnits(overdue: 1, dueToday: 1));
    });

    test('an open Not recorded occurrence falls in the overdue bucket', () {
      final units = careAttentionForSchedule(
        _schedule([
          _slot('nr', status: CareOccurrenceStatus.notRecorded, time: '07:00'),
        ]),
      );

      expect(units, const CareAttentionUnits(overdue: 1));
    });

    test('future-day occurrences do not contribute', () {
      final units = careAttentionForSchedule(
        _schedule([
          _slot(
            'tomorrow',
            status: CareOccurrenceStatus.comingUp,
            dayOffset: 1,
          ),
        ]),
      );

      expect(units.isEmpty, isTrue);
    });
  });

  group('careAttentionForSchedule (Fixed-schedule stacks, D-CIE-034)', () {
    test('a due-only stack counts exactly one due-today unit', () {
      final units = careAttentionForSchedule(
        _schedule(
          [
            _slot('s1', status: CareOccurrenceStatus.due),
            _slot('s2', status: CareOccurrenceStatus.due),
          ],
          fixed: true,
        ),
      );

      expect(units, const CareAttentionUnits(dueToday: 1));
    });

    test(
      'a mixed stack with a later-today slot is one overdue unit, not two',
      () {
        final units = careAttentionForSchedule(
          _schedule(
            [
              _slot('o', status: CareOccurrenceStatus.overdue, time: '07:00'),
              _slot('d', status: CareOccurrenceStatus.due),
              _slot('later', status: CareOccurrenceStatus.comingUp, time: '20:00'),
            ],
            fixed: true,
          ),
        );

        expect(units, const CareAttentionUnits(overdue: 1));
        expect(units.total, 1);
      },
    );
  });

  test('a schedule with no open slots adds no attention', () {
    final units = careAttentionForSchedule(
      _schedule(const [], status: 'paused'),
    );

    expect(units.isEmpty, isTrue);
  });
}
