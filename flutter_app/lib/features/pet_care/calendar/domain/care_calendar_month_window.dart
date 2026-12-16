import 'package:intl/intl.dart';

/// Inclusive YYYY-MM-DD window for care calendar API requests.
class CareCalendarMonthWindow {
  const CareCalendarMonthWindow({required this.startsOn, required this.endsOn});

  final String startsOn;
  final String endsOn;

  /// Legacy six-week padded grid window (≤ 42 days) for callers without `view=month`.
  static CareCalendarMonthWindow forLegacyPaddedMonth(DateTime monthAnchor) {
    final firstOfMonth = DateTime(monthAnchor.year, monthAnchor.month);
    final firstWeekday = firstOfMonth.weekday % 7;
    final gridStart = firstOfMonth.subtract(Duration(days: firstWeekday));
    final gridEnd = gridStart.add(const Duration(days: 41));
    return CareCalendarMonthWindow(
      startsOn: _toIso(gridStart),
      endsOn: _toIso(gridEnd),
    );
  }

  /// First through last calendar day of [monthAnchor] for `view=month`.
  static CareCalendarMonthWindow forExactMonth(DateTime monthAnchor) {
    final first = DateTime(monthAnchor.year, monthAnchor.month);
    final last = DateTime(monthAnchor.year, monthAnchor.month + 1, 0);
    return CareCalendarMonthWindow(
      startsOn: _toIso(first),
      endsOn: _toIso(last),
    );
  }

  static String _toIso(DateTime date) => DateFormat('yyyy-MM-dd').format(date);
}
