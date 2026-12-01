import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:pet_profile_app/core/utils/calendar_date.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en_GB');
    await initializeDateFormatting('fr_FR');
  });
  group('parseCalendarDate', () {
    test('parses date-only string', () {
      final d = parseCalendarDate('2026-06-30');
      expect(d, isNotNull);
      expect(d!.year, 2026);
      expect(d.month, 6);
      expect(d.day, 30);
    });

    test('uses date portion of legacy UTC timestamp', () {
      final d = parseCalendarDate('2026-06-30T00:00:00.000Z');
      expect(d!.day, 30);
    });

    test('parses space-separated legacy timestamp prefix', () {
      final d = parseCalendarDate('2026-06-30 00:00:00.000Z');
      expect(d!.day, 30);
    });

    test('returns null for empty or invalid input', () {
      expect(parseCalendarDate(null), isNull);
      expect(parseCalendarDate(''), isNull);
      expect(parseCalendarDate('not-a-date'), isNull);
    });
  });

  group('toCalendarDateString', () {
    test('serializes local calendar components', () {
      expect(toCalendarDateString(DateTime(2026, 6, 30)), '2026-06-30');
    });

    test('returns null for null input', () {
      expect(toCalendarDateString(null), isNull);
    });

    test('serializes UTC midnight using UTC calendar components', () {
      expect(toCalendarDateString(DateTime.utc(2026, 7, 8)), '2026-07-08');
      expect(toCalendarDateString(DateTime.utc(2026, 12, 18)), '2026-12-18');
    });
  });

  group('formatCalendarDateDisplay', () {
    test('formats en as day-first numeric with four-digit year', () {
      expect(
        formatCalendarDateDisplay(DateTime(2023, 12, 23), locale: 'en'),
        '23/12/2023',
      );
    });

    test('formats fr numeric', () {
      expect(
        formatCalendarDateDisplay(DateTime(2023, 12, 23), locale: 'fr'),
        '23/12/2023',
      );
    });
  });

  group('calendarDateOnly', () {
    test('strips time from picker value', () {
      final picked = DateTime(2026, 6, 30, 14, 30);
      final normalized = calendarDateOnly(picked);
      expect(normalized.year, 2026);
      expect(normalized.month, 6);
      expect(normalized.day, 30);
      expect(normalized.hour, 0);
      expect(normalized.minute, 0);
    });

    test('uses local wall-clock for UTC-flagged instants', () {
      final july8CestMidnightUtc = DateTime.parse('2026-07-07T22:00:00.000Z');
      expect(july8CestMidnightUtc.isUtc, isTrue);
      expect(july8CestMidnightUtc.toUtc().day, 7);

      final normalized = calendarDateOnly(july8CestMidnightUtc);
      expect(
        toCalendarDateString(normalized),
        toCalendarDateString(
          DateTime.parse('2026-07-07T22:00:00.000Z').toLocal(),
        ),
      );
    });

    test('round-trips UTC-flagged picker values through toJson/fromJson', () {
      final picked = DateTime.parse('2026-07-07T22:00:00.000Z');
      final wire = toCalendarDateString(calendarDateOnly(picked));
      final restored = parseCalendarDate(wire);
      expect(restored, isNotNull);
      expect(
        toCalendarDateString(calendarDateOnly(restored!)),
        toCalendarDateString(picked.toLocal()),
      );
    });

    test('keeps UTC midnight calendar day for west-of-UTC semantics', () {
      final utcMidnight = DateTime.utc(2026, 12, 18);
      final normalized = calendarDateOnly(utcMidnight);
      expect(normalized.year, 2026);
      expect(normalized.month, 12);
      expect(normalized.day, 18);
      expect(
        formatCalendarDateDisplay(utcMidnight, locale: 'en'),
        '18/12/2026',
      );
    });
  });

  group('formatCalendarDateFull', () {
    test('includes four-digit year in en and fr', () {
      expect(
        formatCalendarDateFull(DateTime.utc(2026, 12, 18), locale: 'en'),
        contains('18'),
      );
      expect(
        formatCalendarDateFull(DateTime.utc(2026, 12, 18), locale: 'en'),
        contains('2026'),
      );
      final fr = formatCalendarDateFull(
        DateTime.utc(2026, 12, 18),
        locale: 'fr',
      );
      expect(fr, contains('2026'));
      expect(fr.toLowerCase(), contains('déc'));
    });
  });

  group('formatCalendarDateCompact', () {
    final reference = DateTime(2026, 8, 1);

    test('omits year for dates in reference year', () {
      final label = formatCalendarDateCompact(
        DateTime(2026, 3, 5),
        reference: reference,
        locale: 'en',
      );
      expect(label, '5 Mar');
      expect(label, isNot(contains('2026')));
    });

    test('shows full year across year boundary', () {
      final label = formatCalendarDateCompact(
        DateTime(2025, 12, 31),
        reference: reference,
        locale: 'en',
      );
      expect(label, contains('2025'));
    });
  });

  group('formatCalendarDateChartAxis', () {
    final reference = DateTime(2026, 6, 1);

    test('uses month-day in reference year', () {
      expect(
        formatCalendarDateChartAxis(
          DateTime(2026, 2, 10),
          reference: reference,
          locale: 'en',
        ),
        '10/Feb',
      );
    });

    test('uses four-digit year for other years', () {
      final label = formatCalendarDateChartAxis(
        DateTime(2024, 2, 10),
        reference: reference,
        locale: 'en',
      );
      expect(label, '10/Feb/2024');
    });
  });
}
