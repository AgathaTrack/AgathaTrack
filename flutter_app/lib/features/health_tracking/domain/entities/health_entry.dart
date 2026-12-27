import 'care_item_blocks.dart';
import '../../../care_item/care_item.dart';
import 'recurrence_anchor.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../../pet_profile/pet_profile.dart';

/// Represents a health tracking entry in the domain layer.
///
/// A health entry tracks medications, preventives, vet visits, care events,
/// or other events for a pet with scheduling and dosage information.
///
/// **Pet profile sections:** [kHealthEventTypes] (Health Events) and
/// [kOtherEventTypes] (Other events). This is separate from
/// organisation [FamilyEvent] foster/placement records under `organization/`.
const kHealthEventTypes = {
  HealthEntryType.medication,
  HealthEntryType.preventive,
  HealthEntryType.vetVisit,
};

/// Misc. other entries shown in the pet profile "Other events" section.
/// Not to be confused with organisation [FamilyEvent] assignments.
const kOtherEventTypes = {HealthEntryType.other};

class HealthEntry {
  /// Creates a new [HealthEntry] instance.
  const HealthEntry({
    required this.id,
    required this.petId,
    required this.name,
    required this.type,
    required this.frequency,
    required this.startDate,
    this.nextDueDate,
    this.completedOn,
    this.recurrenceAnchor = RecurrenceAnchor.fromCompletion,
    this.dosage = '',
    this.frequencyDays,
    this.frequencyInterval = 1,
    this.repeatEndDate,
    this.notes = '',
    this.healthIssueId,
    this.healthIssueName,
    this.petName,
    this.remindDaysBefore = 1,
    this.scheduleTimes,
    this.status = 'active',
    this.pausedSince,
    this.careClosedReason,
    this.careFamily,
    this.careSetting,
    this.carePlanning,
    this.careImportance,
    this.importanceOverridden = false,
    this.careSource,
    this.providerContactId,
    this.providerTypedName,
    this.careBlocks = const CareItemBlocks(),
    this.plannedDates,
    this.schedule,
    this.lateCompletionChoice,
    this.permissions = const CareItemPermissions(),
    this.version,
    this.createdAt,
    this.updatedAt,
  });

  /// Unique identifier.
  final String id;

  /// The pet this entry belongs to.
  final String petId;

  /// Name of the medication, preventive, vet visit, or other event.
  final String name;

  /// Type of entry: medication, preventive, vet visit, or other.
  final HealthEntryType type;

  /// Dosage or amount information.
  final String dosage;

  /// How often this entry is due.
  final HealthFrequency frequency;

  /// Custom interval in days (used when [frequency] is [HealthFrequency.custom]).
  final int? frequencyDays;

  /// Interval multiplier for the frequency (e.g., every 2 weeks = interval 2 + weekly).
  final int frequencyInterval;

  /// When repeating ends (null = never).
  final DateTime? repeatEndDate;

  /// When this health entry started.
  final DateTime startDate;

  /// When the next dose or action is due (a). Null when completion-only.
  final DateTime? nextDueDate;

  /// When a one-time entry was completed (b).
  final DateTime? completedOn;

  /// How recurring next due dates are calculated after completion.
  final RecurrenceAnchor recurrenceAnchor;

  /// Additional notes.
  final String notes;

  /// The health issue this entry is linked to, if any.
  final String? healthIssueId;

  /// The title of the linked health issue, if any.
  final String? healthIssueName;

  /// Pet display name from the API (denormalized for list views).
  final String? petName;

  /// How many days before the due date to send a reminder notification.
  final int remindDaysBefore;

  /// Ordered local wall-clock times (`HH:mm`). Null or empty = all-day doses.
  final List<String>? scheduleTimes;

  /// Series lifecycle from API: `active`, `paused`, or `completed`.
  final String status;

  /// Calendar day pause started when [status] is `paused`.
  final DateTime? pausedSince;

  /// When [status] is `closed`: `ended` or `stopped_by_user` from the list API.
  final String? careClosedReason;

  /// Semantic care family (optional until backfilled).
  final CareFamily? careFamily;

  /// Where / who delivers this care.
  final CareSetting? careSetting;

  /// Scheduling intent: planned vs recorded after the fact.
  final CarePlanningMode? carePlanning;

  /// Prioritisation weight (not notification urgency).
  final CareImportance? careImportance;

  /// Whether the user changed importance away from the family default.
  final bool importanceOverridden;

  /// Provenance for how this care was established.
  final CareSource? careSource;

  /// People contact default provider, when set.
  final String? providerContactId;

  /// Interim typed provider name when no contact exists (D-CIE-016).
  final String? providerTypedName;

  /// Category block fields for this care item (D-CIE-019).
  final CareItemBlocks careBlocks;

  /// Extra planned dates at create (boosters, D-CSM-025). Not returned on reads.
  final List<DateTime>? plannedDates;

  /// Open occurrences, status and "today" from the server (D-CIE-028); null
  /// for entries built locally. When present it is the only status source.
  final CareItemSchedule? schedule;

  /// "If done after the due date": `keep`, `skip_next`, `shift_following`,
  /// or null (keep). Set only in Advanced settings (D-CSM-026 v4).
  final String? lateCompletionChoice;

  /// What the signed-in person may do with this item.
  final CareItemPermissions permissions;

  /// What a full save must repeat, so it cannot undo newer changes
  /// (CARE-SCHEDULE-MANAGEMENT-R-015). Single reads only, for people who manage
  /// the care.
  final String? version;

  /// When this entry was created.
  final DateTime? createdAt;

  /// When this entry was last updated.
  final DateTime? updatedAt;

  bool get isPaused => status == 'paused';

  /// Dosage for Details read view (structured product dose, else legacy field).
  String? get primaryDosageLine {
    final fromBlock = careBlocks.productDose?.legacyDosageLine() ?? '';
    if (fromBlock.trim().isNotEmpty) return fromBlock.trim();
    final legacy = dosage.trim();
    return legacy.isEmpty ? null : legacy;
  }

  /// Whether a one-time entry has been completed.
  bool get isCompleted {
    if (status == 'completed') return true;
    if (frequency != HealthFrequency.once) return false;
    if (completedOn != null) return true;
    if (nextDueDate != null && nextDueDate!.year >= 9999) return true;
    return false;
  }

  /// The occurrence this entry's rows represent (§18.5).
  OpenOccurrence? get leadingOpenOccurrence =>
      schedule == null ? null : leadingOccurrence(schedule!);

  /// Occurrences completed on the pet's today (`completions_today` on list reads).
  List<CompletionToday> get completionsToday =>
      schedule?.completionsToday ?? const [];

  /// Whether this entry needs attention: overdue, not recorded, or a stack.
  bool get isOverdue {
    if (isCompleted) return false;
    final s = schedule;
    if (s != null) {
      final leading = leadingOccurrence(s);
      return leading != null && (isPastDue(leading.status) || isStack(s));
    }
    if (nextDueDate == null) return false;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final dueDay = DateTime(
      nextDueDate!.year,
      nextDueDate!.month,
      nextDueDate!.day,
    );
    return dueDay.isBefore(today);
  }

  /// Whether this entry is due today (the pet's today when the server sent it).
  bool get isDueToday {
    final s = schedule;
    if (s != null) {
      final leading = leadingOccurrence(s);
      return leading != null && leading.date == s.asOf.date;
    }
    if (nextDueDate == null) return false;
    final now = DateTime.now();
    return nextDueDate!.year == now.year &&
        nextDueDate!.month == now.month &&
        nextDueDate!.day == now.day;
  }

  /// Whether this entry is due within the next 24 hours.
  bool get isDueSoon {
    if (nextDueDate == null) return false;
    return !isOverdue &&
        nextDueDate!.isBefore(DateTime.now().add(const Duration(hours: 24)));
  }

  /// Creates a copy of this entry with the given fields replaced.
  HealthEntry copyWith({
    String? id,
    String? petId,
    String? name,
    HealthEntryType? type,
    String? dosage,
    HealthFrequency? frequency,
    int? frequencyDays,
    int? frequencyInterval,
    DateTime? repeatEndDate,
    bool clearRepeatEndDate = false,
    DateTime? startDate,
    DateTime? nextDueDate,
    bool clearNextDueDate = false,
    DateTime? completedOn,
    bool clearCompletedOn = false,
    RecurrenceAnchor? recurrenceAnchor,
    String? notes,
    String? healthIssueId,
    String? healthIssueName,
    String? petName,
    bool clearHealthIssueId = false,
    int? remindDaysBefore,
    List<String>? scheduleTimes,
    bool clearScheduleTimes = false,
    String? status,
    DateTime? pausedSince,
    bool clearPausedSince = false,
    String? careClosedReason,
    bool clearCareClosedReason = false,
    CareFamily? careFamily,
    bool clearCareFamily = false,
    CareSetting? careSetting,
    bool clearCareSetting = false,
    CarePlanningMode? carePlanning,
    bool clearCarePlanning = false,
    CareImportance? careImportance,
    bool clearCareImportance = false,
    bool? importanceOverridden,
    CareSource? careSource,
    bool clearCareSource = false,
    String? providerContactId,
    String? providerTypedName,
    bool clearProvider = false,
    CareItemBlocks? careBlocks,
    List<DateTime>? plannedDates,
    CareItemSchedule? schedule,
    String? lateCompletionChoice,
    bool clearLateCompletionChoice = false,
    CareItemPermissions? permissions,
    String? version,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) {
    return HealthEntry(
      id: id ?? this.id,
      petId: petId ?? this.petId,
      name: name ?? this.name,
      type: type ?? this.type,
      dosage: dosage ?? this.dosage,
      frequency: frequency ?? this.frequency,
      frequencyDays: frequencyDays ?? this.frequencyDays,
      frequencyInterval: frequencyInterval ?? this.frequencyInterval,
      repeatEndDate: clearRepeatEndDate
          ? null
          : (repeatEndDate ?? this.repeatEndDate),
      startDate: startDate ?? this.startDate,
      nextDueDate: clearNextDueDate ? null : (nextDueDate ?? this.nextDueDate),
      completedOn: clearCompletedOn ? null : (completedOn ?? this.completedOn),
      recurrenceAnchor: recurrenceAnchor ?? this.recurrenceAnchor,
      notes: notes ?? this.notes,
      healthIssueId: clearHealthIssueId
          ? null
          : (healthIssueId ?? this.healthIssueId),
      healthIssueName: clearHealthIssueId
          ? null
          : (healthIssueName ?? this.healthIssueName),
      petName: petName ?? this.petName,
      remindDaysBefore: remindDaysBefore ?? this.remindDaysBefore,
      scheduleTimes: clearScheduleTimes
          ? null
          : (scheduleTimes ?? this.scheduleTimes),
      status: status ?? this.status,
      pausedSince: clearPausedSince ? null : (pausedSince ?? this.pausedSince),
      careClosedReason: clearCareClosedReason
          ? null
          : (careClosedReason ?? this.careClosedReason),
      careFamily: clearCareFamily ? null : (careFamily ?? this.careFamily),
      careSetting: clearCareSetting ? null : (careSetting ?? this.careSetting),
      carePlanning: clearCarePlanning
          ? null
          : (carePlanning ?? this.carePlanning),
      careImportance: clearCareImportance
          ? null
          : (careImportance ?? this.careImportance),
      importanceOverridden: importanceOverridden ?? this.importanceOverridden,
      careSource: clearCareSource ? null : (careSource ?? this.careSource),
      providerContactId: clearProvider
          ? null
          : (providerContactId ?? this.providerContactId),
      providerTypedName: clearProvider
          ? null
          : (providerTypedName ?? this.providerTypedName),
      careBlocks: careBlocks ?? this.careBlocks,
      plannedDates: plannedDates ?? this.plannedDates,
      schedule: schedule ?? this.schedule,
      lateCompletionChoice: clearLateCompletionChoice
          ? null
          : (lateCompletionChoice ?? this.lateCompletionChoice),
      permissions: permissions ?? this.permissions,
      version: version ?? this.version,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is HealthEntry &&
          runtimeType == other.runtimeType &&
          id == other.id;

  @override
  int get hashCode => id.hashCode;
}

/// The type of health entry.
enum HealthEntryType {
  /// A regular medication.
  medication,

  /// A preventive treatment (flea, tick, heartworm, etc.).
  preventive,

  /// A vet visit (checkup, dental, surgery, etc.).
  vetVisit,

  /// Any other non-health event (grooming, boarding, misc.).
  other;

  /// Human-readable fallback label (prefer [AppLocalizations] in UI).
  String get label {
    switch (this) {
      case HealthEntryType.medication:
        return 'Medication';
      case HealthEntryType.preventive:
        return 'Preventive';
      case HealthEntryType.vetVisit:
        return 'Vet Visit';
      case HealthEntryType.other:
        return 'Other';
    }
  }
}

extension HealthEntryTypeGroups on HealthEntryType {
  bool get isHealthEvent => kHealthEventTypes.contains(this);

  bool get isOtherEvent => kOtherEventTypes.contains(this);
}

/// How frequently a health entry is due.
enum HealthFrequency {
  /// Does not repeat — one-time event.
  once,

  /// Repeats per day(s).
  daily,

  /// Repeats per week(s).
  weekly,

  /// Repeats per month(s).
  monthly,

  /// Repeats per year(s).
  yearly,

  /// Custom interval in days (legacy).
  custom;

  /// Human-readable label for this frequency.
  String get label {
    switch (this) {
      case HealthFrequency.once:
        return 'Does not repeat';
      case HealthFrequency.daily:
        return 'Day';
      case HealthFrequency.weekly:
        return 'Week';
      case HealthFrequency.monthly:
        return 'Month';
      case HealthFrequency.yearly:
        return 'Year';
      case HealthFrequency.custom:
        return 'Custom';
    }
  }
}

/// The frequency for a wire value (`once`, `daily`, …); null when the value is
/// not a known frequency, so callers choose how to show it.
HealthFrequency? healthFrequencyFromWire(String? value) {
  for (final frequency in HealthFrequency.values) {
    if (frequency.name == value) return frequency;
  }
  return null;
}
