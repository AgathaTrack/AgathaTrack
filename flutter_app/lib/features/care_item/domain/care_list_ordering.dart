/// All care list grouping: **Today** (no separate Due soon) and **Upcoming**.
library;

import 'care_agenda.dart';
import 'care_item_schedule.dart';
import 'care_occurrence.dart';
import 'occurrence_status.dart';
import 'stack_rule.dart';

class CareListPartition<T> {
  const CareListPartition({required this.today, required this.upcoming});

  final List<T> today;
  final List<T> upcoming;

  bool get isEmpty => today.isEmpty && upcoming.isEmpty;
}

/// Splits active planned items into Today and Upcoming (due soon merges into
/// Upcoming on global All care — CARE-ITEM-R-024).
/// Whether the occurrence can show an immediate Mark done affordance (§12, D-CIE).
bool careOccurrenceIsMarkDoneEligible(CareOccurrenceStatus status) {
  return status == CareOccurrenceStatus.overdue ||
      status == CareOccurrenceStatus.notRecorded ||
      status == CareOccurrenceStatus.due;
}

CareListPartition<T> partitionCareList<T>(
  Iterable<T> items,
  CareItemSchedule? Function(T item) scheduleOf, {
  Duration elapsed = Duration.zero,
}) {
  final agenda = buildCareAgenda(items, scheduleOf, elapsed: elapsed);
  final today = <T>[];
  final seenToday = <String>{};

  void takeToday(Iterable<CareAgendaRow<T>> rows) {
    for (final row in rows) {
      if (seenToday.add(row.schedule.entryId)) {
        today.add(row.item);
      }
    }
  }

  takeToday(agenda.overdue);
  if (agenda.showTimeGroupHeadings) {
    for (final group in CareTimeGroup.values) {
      takeToday(agenda.today[group] ?? const []);
    }
  } else {
    takeToday(agenda.today.values.expand((rows) => rows));
  }
  takeToday(agenda.doneToday);

  final upcoming = <T>[];
  final seenUpcoming = <String>{};

  void takeUpcoming(Iterable<CareAgendaRow<T>> rows) {
    for (final row in rows) {
      if (seenUpcoming.add(row.schedule.entryId)) {
        upcoming.add(row.item);
      }
    }
  }

  takeUpcoming(agenda.dueSoon);
  takeUpcoming(agenda.upcoming);

  return CareListPartition(today: today, upcoming: upcoming);
}

/// One open slot line on a Today card.
class CareListSlotLine {
  const CareListSlotLine({required this.occurrence, required this.status});

  final OpenOccurrence occurrence;
  final CareOccurrenceStatus status;
}

/// Structural content for a multi-line Today card (formatting stays in UI).
class CareListTodayContent {
  const CareListTodayContent({
    required this.isStack,
    required this.openLines,
    required this.quietDone,
    required this.showMarkDone,
    this.leadLine,
    this.overdueCount = 0,
    this.notRecordedCount = 0,
  });

  final bool isStack;
  final List<CareListSlotLine> openLines;
  final List<CompletionToday> quietDone;
  final bool showMarkDone;

  /// The slot whose date and time the card shows on its title line: the most
  /// recent started slot (overdue, not recorded, due-now), or the next slot
  /// later today when nothing has started. Null when nothing is open.
  final CareListSlotLine? leadLine;

  /// Open slots whose live status is Overdue. Counted on line 2 as text.
  final int overdueCount;

  /// Open slots whose live status is Not recorded.
  final int notRecordedCount;

  /// Overdue plus not recorded. Due-now and later-today slots are not missed.
  int get missedCount => overdueCount + notRecordedCount;
}

CareListTodayContent buildCareListTodayContent(
  CareItemSchedule schedule, {
  Duration elapsed = Duration.zero,
}) {
  final now = liveAsOf(schedule.asOf, elapsed);
  final groups = partitionOpenOccurrences(schedule, asOf: now);
  final openLines = <CareListSlotLine>[
    for (final occ in groups.started)
      CareListSlotLine(occurrence: occ, status: liveStatus(occ, now)),
    for (final occ in groups.upcoming)
      if (occ.date == now.date)
        CareListSlotLine(occurrence: occ, status: liveStatus(occ, now)),
  ];

  openLines.sort((a, b) {
    final aStarted = occurrenceHasStarted(a.occurrence, now);
    final bStarted = occurrenceHasStarted(b.occurrence, now);
    if (aStarted != bStarted) return aStarted ? -1 : 1;
    final ctx = aStarted
        ? OpenOccurrenceListContext.started
        : OpenOccurrenceListContext.upcoming;
    return compareOpenOccurrencesClosestToPresent(
      a.occurrence,
      b.occurrence,
      ctx,
    );
  });

  var overdueCount = 0;
  var notRecordedCount = 0;
  for (final line in openLines) {
    switch (line.status) {
      case CareOccurrenceStatus.overdue:
        overdueCount++;
      case CareOccurrenceStatus.notRecorded:
        notRecordedCount++;
      default:
        break;
    }
  }

  final stacked = isStack(schedule, asOf: now);
  final hasActionableOpen = openLines.any(
    (line) => careOccurrenceIsMarkDoneEligible(line.status),
  );
  return CareListTodayContent(
    isStack: stacked,
    openLines: stacked ? const [] : openLines,
    quietDone: schedule.completionsToday,
    showMarkDone: stacked
        ? (overdueCount + notRecordedCount) > 0
        : hasActionableOpen,
    leadLine: openLines.isEmpty ? null : openLines.first,
    overdueCount: overdueCount,
    notRecordedCount: notRecordedCount,
  );
}

/// Leading agenda row for an Upcoming card (due soon + later dates).
CareAgendaRow<T>? careListUpcomingRow<T>(
  T item,
  CareItemSchedule schedule, {
  Duration elapsed = Duration.zero,
}) {
  final agenda = buildCareAgenda([item], (_) => schedule, elapsed: elapsed);
  if (agenda.dueSoon.isNotEmpty) return agenda.dueSoon.first;
  if (agenda.upcoming.isNotEmpty) return agenda.upcoming.first;
  return null;
}
