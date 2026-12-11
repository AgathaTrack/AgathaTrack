import '../../../../core/utils/calendar_date.dart';
import '../../../../l10n/app_localizations.dart';
import '../domain/entities/planned_absence.dart';

/// User-facing labels for a planned absence (title with date fallback).
class PlannedAbsenceDisplay {
  const PlannedAbsenceDisplay._();

  static String dateRangeLabel(AppLocalizations l, PlannedAbsence absence) {
    final start = parseCalendarDate(absence.startsOn);
    final end = parseCalendarDate(absence.endsOn);
    if (start != null && end != null) {
      return l.careContextAwayPreviewDateRange(
        formatCalendarDateDisplay(start),
        formatCalendarDateDisplay(end),
      );
    }
    return '${absence.startsOn} – ${absence.endsOn}';
  }

  static String primaryLabel(AppLocalizations l, PlannedAbsence absence) {
    final trimmed = absence.title?.trim();
    if (trimmed != null && trimmed.isNotEmpty) return trimmed;
    return dateRangeLabel(l, absence);
  }

  /// When [title] is set, returns formatted dates for a secondary line.
  static String? secondaryDateLine(AppLocalizations l, PlannedAbsence absence) {
    final trimmed = absence.title?.trim();
    if (trimmed == null || trimmed.isEmpty) return null;
    return dateRangeLabel(l, absence);
  }

  static String travellerLine(AppLocalizations l, PlannedAbsence absence) {
    if (absence.isOwnAbsence == true) {
      return l.careContextTravellerYouAway;
    }
    final name = absence.declarerDisplayName?.trim();
    if (name != null && name.isNotEmpty) {
      return l.careContextTravellerNameAway(name);
    }
    return l.careContextTravellerYouAway;
  }

  /// Hub traveller line. Ownership follows the hub rule (`isOwnAbsence != false`
  /// is owned, so a null fallback reads as "You're away"). A co-visible trip
  /// with no declarer name gets neutral copy rather than "You're away".
  static String hubTravellerLine(AppLocalizations l, PlannedAbsence absence) {
    if (absence.isOwnAbsence != false) return l.careContextTravellerYouAway;
    final name = absence.declarerDisplayName?.trim();
    if (name != null && name.isNotEmpty) {
      return l.careContextTravellerNameAway(name);
    }
    return l.careContextTravellerOtherAway;
  }

  static String absenceScreenTitle(AppLocalizations l, PlannedAbsence absence) {
    final trimmed = absence.title?.trim();
    if (trimmed != null && trimmed.isNotEmpty) return trimmed;
    return l.careContextAbsenceDefaultTitle;
  }
}
