import 'package:intl/intl.dart';

import 'calendar_date.dart';

/// Wall-clock time for care UI (`HH:mm`, 24-hour, not locale 12h).
final DateFormat careWallClockTimeFormat = DateFormat('HH:mm');

/// Calendar label for care history rows — [formatCalendarDateCompact] with four-digit year when needed.
String formatCareRecordedCalendarDate(
  DateTime markedAt, {
  String? locale,
  DateTime? reference,
}) => formatCalendarDateCompact(markedAt, locale: locale, reference: reference);

/// Same compact calendar treatment as status lines and occurrence history.
String formatHealthEntryStatusDate(
  DateTime date, {
  String? locale,
  DateTime? reference,
}) => formatCalendarDateCompact(date, locale: locale, reference: reference);

/// 24-hour time for a wall-clock instant in the local zone.
String formatCareWallClockTime24(DateTime markedAt) =>
    careWallClockTimeFormat.format(markedAt);

/// Calendar date and 24h wall-clock time for attribution lines and tooltips.
String formatCarePresentationDateTime(DateTime instant, {String? locale}) {
  final local = instant.isUtc ? instant.toLocal() : instant;
  final date = formatCalendarDateCompact(local, locale: locale);
  final time = formatCareWallClockTime24(local);
  return '$date $time';
}

/// Normalises API `scheduled_time` (`HH:mm` or `HH:mm:ss`) for display.
String formatCareScheduledTime24(String? time) {
  if (time == null || time.isEmpty) return '';
  final parts = time.split(':');
  if (parts.length < 2) return time;
  final hour = int.tryParse(parts[0]) ?? 0;
  final minute = int.tryParse(parts[1]) ?? 0;
  return '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';
}

/// Due instant for history-style rows: `{date}` or `{date} at {time}`.
String formatCareDueInstant({
  required DateTime scheduledDate,
  String? scheduledTime,
  required String Function(String date) dateOnly,
  required String Function(String date, String time) dateAtTime,
  String? locale,
}) {
  final date = formatCalendarDateCompact(scheduledDate, locale: locale);
  final time = formatCareScheduledTime24(scheduledTime);
  if (time.isEmpty) return dateOnly(date);
  return dateAtTime(date, time);
}
