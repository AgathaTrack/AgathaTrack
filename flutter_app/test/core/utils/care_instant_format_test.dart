import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:pet_profile_app/core/utils/care_instant_format.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en_GB');
    await initializeDateFormatting('fr_FR');
  });
  test('formatCareWallClockTime24 uses HH:mm', () {
    final instant = DateTime(2027, 11, 3, 22, 7);
    expect(formatCareWallClockTime24(instant), '22:07');
  });

  test('formatCareScheduledTime24 normalises API time', () {
    expect(formatCareScheduledTime24('09:00:00'), '09:00');
    expect(formatCareScheduledTime24('8:05'), '08:05');
    expect(formatCareScheduledTime24(null), '');
  });

  group('formatCareRecordedCalendarDate', () {
    final reference = DateTime(2027, 6, 15);

    test('uses compact month-day in reference year (en)', () {
      final instant = DateTime(2027, 11, 3, 22, 7);
      expect(
        formatCareRecordedCalendarDate(
          instant,
          locale: 'en',
          reference: reference,
        ),
        '3 Nov',
      );
    });

    test('uses four-digit year when outside reference year (en)', () {
      final instant = DateTime(2025, 11, 3);
      final label = formatCareRecordedCalendarDate(
        instant,
        locale: 'en',
        reference: reference,
      );
      expect(label, contains('2025'));
      expect(label, isNot(contains('25 Nov')));
    });

    test('respects French month names', () {
      final instant = DateTime(2027, 3, 8);
      final label = formatCareRecordedCalendarDate(
        instant,
        locale: 'fr',
        reference: reference,
      );
      expect(label.toLowerCase(), contains('mars'));
    });

    test('never uses two-digit year', () {
      final instant = DateTime(1999, 1, 2);
      final label = formatHealthEntryStatusDate(
        instant,
        locale: 'en',
        reference: reference,
      );
      expect(label, contains('1999'));
      expect(label, isNot(contains("'99")));
    });
  });

  test('formatCarePresentationDateTime joins date and 24h time', () {
    final instant = DateTime(2027, 11, 3, 9, 5);
    expect(
      formatCarePresentationDateTime(instant, locale: 'en'),
      '3 Nov 09:05',
    );
  });
}
