import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/care_calendar_month_window.dart';

void main() {
  test('exact month window covers first through last day', () {
    final window = CareCalendarMonthWindow.forExactMonth(DateTime(2026, 2));
    expect(window.startsOn, '2026-02-01');
    expect(window.endsOn, '2026-02-28');
  });
}
