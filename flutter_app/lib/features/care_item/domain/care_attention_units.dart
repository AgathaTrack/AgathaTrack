/// Care attention units over open Today slots (#2974, 01A).
///
/// Pure Dart in the care item domain, so the nav badge, the Care summaries and
/// the Today partition count occurrences with the same rule.
library;

import 'care_item_schedule.dart';
import 'care_list_ordering.dart';
import 'care_occurrence.dart';

/// Open Today attention units, split by bucket. [total] is the sum.
class CareAttentionUnits {
  const CareAttentionUnits({this.overdue = 0, this.dueToday = 0});

  static const CareAttentionUnits none = CareAttentionUnits();

  /// Overdue occurrences, plus stacks with any Overdue or Not recorded slot.
  final int overdue;

  /// Due-today occurrences (including later-today slots), plus stacks with
  /// only due slots.
  final int dueToday;

  int get total => overdue + dueToday;

  bool get isEmpty => total == 0;

  CareAttentionUnits operator +(CareAttentionUnits other) => CareAttentionUnits(
    overdue: overdue + other.overdue,
    dueToday: dueToday + other.dueToday,
  );

  @override
  bool operator ==(Object other) =>
      other is CareAttentionUnits &&
      other.overdue == overdue &&
      other.dueToday == dueToday;

  @override
  int get hashCode => Object.hash(overdue, dueToday);

  @override
  String toString() =>
      'CareAttentionUnits(overdue: $overdue, dueToday: $dueToday)';
}

/// Attention for one care item's open Today slots at [elapsed].
///
/// - A non-stacked item counts one unit per open Today line. Overdue and Not
///   recorded lines fall in [CareAttentionUnits.overdue]; due and later-today
///   lines fall in [CareAttentionUnits.dueToday]. Completed, skipped and
///   future-day occurrences do not contribute.
/// - A Fixed-schedule stack (D-CIE-034) counts exactly one unit, including
///   when it also holds later-today slots. It is overdue when any grouped slot
///   is Overdue or Not recorded, otherwise due today.
CareAttentionUnits careAttentionForSchedule(
  CareItemSchedule schedule, {
  Duration elapsed = Duration.zero,
}) {
  final content = buildCareListTodayContent(schedule, elapsed: elapsed);
  if (content.isStack) {
    return content.missedCount > 0
        ? const CareAttentionUnits(overdue: 1)
        : const CareAttentionUnits(dueToday: 1);
  }
  var overdue = 0;
  var dueToday = 0;
  for (final line in content.openLines) {
    switch (line.status) {
      case CareOccurrenceStatus.overdue:
      case CareOccurrenceStatus.notRecorded:
        overdue++;
      case CareOccurrenceStatus.due:
      case CareOccurrenceStatus.comingUp:
        dueToday++;
      case CareOccurrenceStatus.done:
      case CareOccurrenceStatus.skipped:
      case CareOccurrenceStatus.unknown:
        break;
    }
  }
  return CareAttentionUnits(overdue: overdue, dueToday: dueToday);
}

/// True when [elapsed] since a read crossed the pet-home midnight of any of
/// [asOfs]. The Care list and the attention read share this refetch rule
/// (#2974, 01A), so both refetch at the same day rollover.
bool careReadCrossedPetHomeMidnight(
  Iterable<CareAsOf?> asOfs,
  Duration elapsed,
) {
  if (elapsed <= Duration.zero) return false;
  final minutes = elapsed.inMinutes;
  for (final asOf in asOfs) {
    if (asOf == null) continue;
    if (asOf.minutes + minutes >= 24 * 60) return true;
  }
  return false;
}

/// Sums attention over the Today partition of [items]. Items outside the
/// partition (upcoming, due soon) contribute nothing.
CareAttentionUnits careAttentionForItems<T>(
  Iterable<T> items,
  CareItemSchedule? Function(T item) scheduleOf, {
  Duration elapsed = Duration.zero,
}) {
  final partition = partitionCareList(items, scheduleOf, elapsed: elapsed);
  var total = CareAttentionUnits.none;
  for (final item in partition.today) {
    final schedule = scheduleOf(item);
    if (schedule == null) continue;
    total += careAttentionForSchedule(schedule, elapsed: elapsed);
  }
  return total;
}
