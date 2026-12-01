import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';

import 'care_item_test_data.dart';

/// Today card title line: the lead slot, and the overdue / not recorded counts.
void main() {
  group('buildCareListTodayContent leadLine and missed counts', () {
    test('stack: lead is the latest started slot; counts split by status', () {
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
      expect(content.overdueCount, 1);
      expect(content.notRecordedCount, 2);
      expect(content.missedCount, 3);
    });

    test('single overdue slot: one overdue, no not recorded', () {
      final s = schedule([
        occ('x', 29, CareOccurrenceStatus.overdue),
      ], at: asOf(30, '09:00'));

      final content = buildCareListTodayContent(s);

      expect(content.isStack, isFalse);
      expect(content.leadLine?.occurrence.id, 'x');
      expect(content.overdueCount, 1);
      expect(content.notRecordedCount, 0);
    });

    test(
      'nothing started: lead is the next slot later today, nothing missed',
      () {
        final s = schedule([
          occ('t', 30, CareOccurrenceStatus.due, time: '18:00'),
        ], at: asOf(30, '09:00'));

        final content = buildCareListTodayContent(s);

        expect(content.leadLine?.occurrence.id, 't');
        expect(content.leadLine?.status, CareOccurrenceStatus.due);
        expect(content.missedCount, 0);
      },
    );

    test(
      'not a fixed schedule: two overdue slots are counted, not a stack',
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
        expect(content.overdueCount, 2);
        expect(content.notRecordedCount, 0);
      },
    );

    test('an all-day slot due today is started but not counted as missed', () {
      final s = schedule(
        [
          occ('yesterday', 29, CareOccurrenceStatus.overdue),
          occ('today', 30, CareOccurrenceStatus.due),
        ],
        at: asOf(30, '09:00'),
        fixed: false,
      );

      final content = buildCareListTodayContent(s);

      expect(content.leadLine?.occurrence.id, 'today');
      expect(content.leadLine?.status, CareOccurrenceStatus.due);
      expect(content.overdueCount, 1);
      expect(content.notRecordedCount, 0);
      expect(content.missedCount, 1);
    });

    test('nothing open: no lead line and no counts', () {
      final content = buildCareListTodayContent(
        schedule(const [], at: asOf(30, '09:00')),
      );

      expect(content.leadLine, isNull);
      expect(content.missedCount, 0);
    });
  });
}
