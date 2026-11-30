import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';

import 'care_item_test_data.dart';

/// Today card title line: the last slot the item was due, and the missed count.
void main() {
  group('buildCareListTodayContent leadLine and missedCount', () {
    test(
      'stack: lead is the latest started slot; missed counts all started',
      () {
        final s = schedule([
          occ('a', 27, CareOccurrenceStatus.notRecorded),
          occ('b', 28, CareOccurrenceStatus.notRecorded),
          occ('c', 29, CareOccurrenceStatus.overdue),
          occ('d', 30, CareOccurrenceStatus.comingUp),
        ], at: asOf(30, '09:00'));

        final content = buildCareListTodayContent(s);

        expect(content.isStack, isTrue);
        expect(content.leadLine?.occurrence.id, 'c');
        expect(content.leadLine?.status, CareOccurrenceStatus.overdue);
        expect(content.missedCount, 3);
      },
    );

    test('single overdue slot: lead is that slot and nothing is counted', () {
      final s = schedule([
        occ('x', 29, CareOccurrenceStatus.overdue),
      ], at: asOf(30, '09:00'));

      final content = buildCareListTodayContent(s);

      expect(content.isStack, isFalse);
      expect(content.leadLine?.occurrence.id, 'x');
      expect(content.missedCount, 1);
    });

    test('nothing started: lead is the next slot later today', () {
      final s = schedule([
        occ('t', 30, CareOccurrenceStatus.due, time: '18:00'),
      ], at: asOf(30, '09:00'));

      final content = buildCareListTodayContent(s);

      expect(content.leadLine?.occurrence.id, 't');
      expect(content.leadLine?.status, CareOccurrenceStatus.due);
      expect(content.missedCount, 0);
    });

    test(
      'not a fixed schedule: two started slots are counted but not a stack',
      () {
        final s = schedule(
          [
            occ('a', 28, CareOccurrenceStatus.overdue),
            occ('b', 29, CareOccurrenceStatus.overdue),
          ],
          at: asOf(30, '09:00'),
          fixed: false,
        );

        final content = buildCareListTodayContent(s);

        expect(content.isStack, isFalse);
        expect(content.leadLine?.occurrence.id, 'b');
        expect(content.missedCount, 2);
      },
    );

    test('nothing open: no lead line and no count', () {
      final content = buildCareListTodayContent(
        schedule(const [], at: asOf(30, '09:00')),
      );

      expect(content.leadLine, isNull);
      expect(content.missedCount, 0);
    });
  });
}
