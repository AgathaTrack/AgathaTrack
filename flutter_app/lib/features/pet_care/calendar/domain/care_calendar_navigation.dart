import 'package:pet_profile_app/core/utils/calendar_date.dart';
import 'package:pet_profile_app/features/pet_care/context/presentation/planned_absence_date_rules.dart';

/// Whether navigating one month forward stays within the API forward cap.
bool careCalendarCanGoToNextMonth({
  required DateTime visibleMonth,
  required String accountTodayIso,
}) {
  final today = parseCalendarDate(accountTodayIso);
  if (today == null) return true;
  final nextMonth = DateTime(visibleMonth.year, visibleMonth.month + 1);
  final lastDay = DateTime(nextMonth.year, nextMonth.month + 1, 0);
  final maxEnd = today.add(
    const Duration(days: PlannedAbsenceDateRules.maxHorizonDays),
  );
  return !lastDay.isAfter(DateTime(maxEnd.year, maxEnd.month, maxEnd.day));
}
