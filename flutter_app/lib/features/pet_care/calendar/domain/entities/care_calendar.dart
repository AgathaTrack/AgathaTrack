class CareCalendarAsOf {
  const CareCalendarAsOf({
    required this.date,
    required this.time,
    required this.timezone,
  });

  final String date;
  final String time;
  final String timezone;
}

/// The care item's cadence as the agenda row needs it ("Every Day").
/// [frequency] is the wire vocabulary (`once`, `daily`, …); the presentation
/// layer maps it to the enum for labels.
class CareCalendarRecurrence {
  const CareCalendarRecurrence({
    required this.frequency,
    required this.interval,
    this.repeatEndDate,
  });

  final String frequency;
  final int interval;
  final DateTime? repeatEndDate;
}

class CareCalendarItem {
  const CareCalendarItem({
    required this.healthEntryId,
    this.occurrenceId,
    required this.scheduledDate,
    this.scheduledTime,
    required this.displayStatus,
    required this.source,
    required this.name,
    this.type,
    this.careFamily,
    this.recurrence,
  });

  final String healthEntryId;
  final String? occurrenceId;
  final String scheduledDate;
  final String? scheduledTime;
  final String displayStatus;
  final String source;
  final String name;
  final String? type;
  final String? careFamily;
  final CareCalendarRecurrence? recurrence;

  bool get isProjected => source == 'projected';
  bool get isMaterialised => occurrenceId != null;
}

class CareCalendarDay {
  const CareCalendarDay({required this.date, required this.items});

  final String date;
  final List<CareCalendarItem> items;
}

class CareCalendarNotice {
  const CareCalendarNotice({required this.kind, required this.healthEntryId});

  final String kind;
  final String healthEntryId;
}

class CareCalendarDayAbsenceOverlay {
  const CareCalendarDayAbsenceOverlay({
    required this.petId,
    required this.overlay,
  });

  final String petId;
  final CareCalendarPlannedAbsenceOverlay overlay;
}

class CareCalendarPlannedAbsenceOverlay {
  const CareCalendarPlannedAbsenceOverlay({
    required this.absenceId,
    required this.startsOn,
    required this.endsOn,
    required this.overlayStartsOn,
    required this.overlayEndsOn,
    required this.declarerIsViewer,
    required this.canOpenAwayPlan,
    this.title,
    this.declarerDisplayName,
  });

  final String absenceId;
  final String startsOn;
  final String endsOn;
  final String overlayStartsOn;
  final String overlayEndsOn;
  final bool declarerIsViewer;
  final bool canOpenAwayPlan;
  final String? title;
  final String? declarerDisplayName;
}

class CareCalendarResult {
  const CareCalendarResult({
    required this.petId,
    required this.asOf,
    required this.startsOn,
    required this.endsOn,
    required this.projectionStatus,
    required this.beforeMonthItems,
    required this.days,
    this.accountToday,
    this.notices = const [],
    this.plannedAbsenceOverlays = const [],
  });

  final String petId;
  final String? accountToday;
  final CareCalendarAsOf asOf;
  final String startsOn;
  final String endsOn;
  final String projectionStatus;
  final List<CareCalendarItem> beforeMonthItems;
  final List<CareCalendarDay> days;
  final List<CareCalendarNotice> notices;
  final List<CareCalendarPlannedAbsenceOverlay> plannedAbsenceOverlays;
}
