import '../../../core/utils/calendar_date.dart';

/// Which dates a move covers (D-CSM-027).
enum DateMoveScope {
  thisDate('this'),
  following('following');

  const DateMoveScope(this.wire);

  final String wire;
}

/// One date in a preview. [estimated] dates depend on when care is done.
class PreviewedDate {
  const PreviewedDate({
    required this.date,
    this.times = const [],
    this.estimated = false,
  });

  final DateTime date;
  final List<String> times;
  final bool estimated;

  @override
  bool operator ==(Object other) =>
      other is PreviewedDate &&
      other.date == date &&
      other.estimated == estimated &&
      other.times.join() == times.join();

  @override
  int get hashCode => Object.hash(date, estimated, times.join());
}

/// What the server says a date move or a schedule edit would do; nothing is
/// saved yet
/// (CARE-SCHEDULE-MANAGEMENT-R-016).
class CareDatesPreview {
  const CareDatesPreview({
    required this.version,
    required this.token,
    required this.previousDates,
    required this.dates,
    this.warnings = const [],
    this.closesCare = false,
    this.closureConfirmation,
  });

  factory CareDatesPreview.fromJson(Map<String, dynamic> json) {
    return CareDatesPreview(
      version: json['version'] as String,
      token: json['preview_token'] as String,
      previousDates: _dates(json['previous_dates']),
      dates: _dates(json['dates']),
      warnings: (json['warnings'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>(),
      closesCare: json['closes_care'] == true,
      closureConfirmation: json['closure_confirmation'] as String?,
    );
  }

  /// Item version and effect the save must repeat.
  final String version;
  final String token;

  final List<PreviewedDate> previousDates;
  final List<PreviewedDate> dates;
  final List<Map<String, dynamic>> warnings;
  final bool closesCare;

  /// Sent back when the owner agrees to close the care; null for others.
  final String? closureConfirmation;

  bool get blocked => closesCare && closureConfirmation == null;

  bool get datesDiffer =>
      previousDates.length != dates.length ||
      Iterable<int>.generate(
        dates.length,
      ).any((i) => previousDates[i] != dates[i]);

  static List<PreviewedDate> _dates(Object? raw) => [
    for (final row in (raw as List<dynamic>? ?? const []))
      PreviewedDate(
        date: parseCalendarDate((row as Map<String, dynamic>)['date'])!,
        times: (row['times'] as List<dynamic>? ?? const []).cast<String>(),
        estimated: row['estimated'] == true,
      ),
  ];
}

/// A saved move: [undoToken] is null when the move closed the care.
class DateMoveResult {
  const DateMoveResult({required this.closed, this.undoToken});

  final bool closed;
  final String? undoToken;
}
