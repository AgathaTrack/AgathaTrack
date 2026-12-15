import 'package:flutter_test/flutter_test.dart';
import 'package:pet_profile_app/features/pet_care/calendar/domain/care_calendar_navigation.dart';

void main() {
  test('allows next month within the forward cap', () {
    expect(
      careCalendarCanGoToNextMonth(
        visibleMonth: DateTime(2026, 11),
        accountTodayIso: '2026-12-15',
      ),
      isTrue,
    );
  });

  test('blocks next month when it would exceed the forward cap', () {
    expect(
      careCalendarCanGoToNextMonth(
        visibleMonth: DateTime(2027, 11),
        accountTodayIso: '2026-12-15',
      ),
      isFalse,
    );
  });
}
