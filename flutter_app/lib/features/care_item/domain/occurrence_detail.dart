import 'care_item_permissions.dart';
import 'care_item_schedule.dart';
import 'care_occurrence.dart';
import 'occurrence_neighbor.dart';
import 'weigh_in_skip_reason.dart';

/// One occurrence for the occurrence screen (§18.7.1, D-CIE-029).
class OccurrenceDetail {
  const OccurrenceDetail({
    required this.occurrence,
    required this.item,
    this.schedule,
    this.lastAction,
    this.linkedWeight,
    this.skipReason,
    this.previousOccurrence,
    this.nextOccurrence,
    this.canUndoLastAction = true,
    this.canChangeCompletedOn = true,
  });

  final CareOccurrence occurrence;
  final CareItemSummary item;

  /// Full item schedule (open occurrences, interval) for [decideDone] on this screen.
  final CareItemSchedule? schedule;

  /// The item's latest undoable action, for "Undo" on this occurrence.
  final CareLastAction? lastAction;

  /// The weight saved with a weigh-in.
  final LinkedWeight? linkedWeight;

  /// Present when a weigh-in was skipped with an optional reason.
  final OccurrenceSkipReason? skipReason;

  final OccurrenceNeighborSummary? previousOccurrence;
  final OccurrenceNeighborSummary? nextOccurrence;

  /// Server policy: the last action is the person's own logging, or they
  /// manage the item (PEOPLE-CARE-TEAM-R-053).
  final bool canUndoLastAction;

  /// Server policy: their own record, or they manage the item.
  final bool canChangeCompletedOn;

  /// Undo is offered on this occurrence only when the item's last action is
  /// on it (§18.6.4) and the person may undo it.
  bool get canUndoHere => canUndoLastAction && lastActionIsHere;

  bool get lastActionIsHere => lastAction?.occurrenceId == occurrence.id;
}

/// An occurrence in any status.
class CareOccurrence {
  const CareOccurrence({
    required this.id,
    required this.date,
    required this.status,
    required this.origin,
    required this.isOpen,
    this.time,
    this.completedOn,
    this.markedAt,
    this.markedByName,
    this.notes = '',
  });

  final String id;
  final DateTime date;
  final String? time;

  /// Open: coming up / due / overdue / not recorded. Closed: done, skipped,
  /// or not recorded (closed by the three-day window).
  final CareOccurrenceStatus status;
  final CareOccurrenceOrigin origin;

  /// Still pending on the server.
  final bool isOpen;
  final DateTime? completedOn;
  final DateTime? markedAt;
  final String? markedByName;
  final String notes;

  bool get isDone => status == CareOccurrenceStatus.done;

  /// Stored Not recorded outcome (system-closed dose).
  bool get isClosedNotRecorded =>
      !isOpen && status == CareOccurrenceStatus.notRecorded;

  /// Open slot whose next dose has started (still actionable).
  bool get isOpenNotRecorded =>
      isOpen && status == CareOccurrenceStatus.notRecorded;

  /// Footer “Recorded … by …” for person-closed Done / Skipped (not system Not recorded).
  bool get showsRecordedAttribution {
    if (isOpen || isClosedNotRecorded) return false;
    if (!isDone && status != CareOccurrenceStatus.skipped) return false;
    return markedAt != null;
  }
}

/// The care item fields the occurrence screen needs.
class CareItemSummary {
  const CareItemSummary({
    required this.id,
    required this.petId,
    required this.name,
    required this.isFixedSchedule,
    required this.status,
    required this.asOf,
    this.isRecurring = true,
    this.careFamily,
    this.lateCompletionChoice,
    this.doseLine,
    this.strengthFormLine,
    this.permissions = const CareItemPermissions(),
  });

  final String id;
  final String petId;
  final String name;
  final String? careFamily;
  final bool isFixedSchedule;

  /// False for one-time care.
  final bool isRecurring;
  final String status;
  final String? lateCompletionChoice;
  final CareAsOf asOf;
  final CareItemPermissions permissions;

  /// Dosage or product dose amount (Care date Block 1, CARE-ITEM-R-017).
  final String? doseLine;

  /// Combined strength and form for medication families when set.
  final String? strengthFormLine;
}

bool careItemSummaryShowsStrengthForm(String? careFamily) {
  return careFamily == 'medication' || careFamily == 'parasite_prevention';
}

/// The ledger type of the item's latest undoable action.
class CareLastAction {
  const CareLastAction({required this.type, this.occurrenceId});

  /// `completed`, `completion_date_changed`, `skipped`, …
  final String type;
  final String? occurrenceId;

  bool get isCompletionDateChange => type == 'completion_date_changed';
}

class LinkedWeight {
  const LinkedWeight({required this.value, required this.unit, this.date});

  /// Stored weight in kg (API `value` with `unit: kg`).
  final double value;
  final String unit;
  final DateTime? date;
}
