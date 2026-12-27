import '../../../care_item/care_item.dart';
import '../../domain/entities/care_item_blocks.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/entities/recurrence_anchor.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../../../core/utils/calendar_date.dart';

/// Data model for [HealthEntry] with JSON serialization.
class HealthEntryModel extends HealthEntry {
  const HealthEntryModel({
    required super.id,
    required super.petId,
    required super.name,
    required super.type,
    required super.frequency,
    required super.startDate,
    super.nextDueDate,
    super.completedOn,
    super.recurrenceAnchor,
    super.dosage,
    super.frequencyDays,
    super.frequencyInterval,
    super.repeatEndDate,
    super.notes,
    super.healthIssueId,
    super.healthIssueName,
    super.petName,
    super.remindDaysBefore,
    super.scheduleTimes,
    super.status,
    super.pausedSince,
    super.careClosedReason,
    super.careFamily,
    super.careSetting,
    super.carePlanning,
    super.careImportance,
    super.importanceOverridden,
    super.careSource,
    super.providerContactId,
    super.providerTypedName,
    super.careBlocks,
    super.plannedDates,
    super.schedule,
    super.lateCompletionChoice,
    super.permissions,
    super.version,
    super.createdAt,
    super.updatedAt,
  });

  factory HealthEntryModel.fromJson(Map<String, dynamic> json) {
    final nextDue = parseCalendarDate(json['next_due_date']);
    final completedOn = parseCalendarDate(json['completed_on']);

    return HealthEntryModel(
      id: json['id'] as String? ?? '',
      petId: json['pet_id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      type: _parseType(json['type'] as String? ?? 'medication'),
      dosage: json['dosage'] as String? ?? '',
      frequency: _parseFrequency(json['frequency'] as String? ?? 'once'),
      frequencyDays: json['frequency_days'] as int?,
      frequencyInterval: json['frequency_interval'] as int? ?? 1,
      repeatEndDate: parseCalendarDate(json['repeat_end_date']),
      startDate:
          parseCalendarDate(json['start_date']) ??
          calendarDateOnly(DateTime.now()),
      nextDueDate: nextDue,
      completedOn: completedOn,
      recurrenceAnchor: RecurrenceAnchorApi.fromApi(
        json['recurrence_anchor'] as String?,
      ),
      notes: json['notes'] as String? ?? '',
      healthIssueId: json['health_issue_id'] as String?,
      healthIssueName: json['health_issue_title'] as String?,
      petName: json['pet_name'] as String?,
      remindDaysBefore: json['remind_days_before'] as int? ?? 1,
      scheduleTimes: _parseScheduleTimes(json['schedule_times']),
      status: json['status'] as String? ?? 'active',
      pausedSince: parseCalendarDate(
        json['paused_since'] ?? json['pausedSince'],
      ),
      careClosedReason: json['care_closed_reason'] as String?,
      careFamily: CareFamilyWire.fromWire(json['care_family'] as String?),
      careSetting: CareSettingWire.fromWire(json['care_setting'] as String?),
      carePlanning: CarePlanningModeWire.fromWire(
        json['care_planning'] as String?,
      ),
      careImportance: CareImportanceWire.fromWire(
        json['care_importance'] as String?,
      ),
      importanceOverridden: json['importance_overridden'] as bool? ?? false,
      careSource: CareSourceWire.fromWire(json['care_source'] as String?),
      providerContactId: json['provider_contact_id'] as String?,
      providerTypedName: json['provider_typed_name'] as String?,
      careBlocks: CareItemBlocks.fromJson(
        json['care_blocks'] as Map<String, dynamic>?,
      ),
      lateCompletionChoice: json['late_completion_choice'] as String?,
      permissions: CareItemPermissions.fromJson(json['permissions']),
      version: json['version'] as String?,
      schedule: json['as_of'] is Map<String, dynamic>
          ? careItemScheduleFromJson(json)
          : null,
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'] as String)
          : null,
      updatedAt: json['updated_at'] != null
          ? DateTime.tryParse(json['updated_at'] as String)
          : null,
    );
  }

  factory HealthEntryModel.fromEntity(HealthEntry entry) {
    return HealthEntryModel(
      id: entry.id,
      petId: entry.petId,
      name: entry.name,
      type: entry.type,
      dosage: entry.dosage,
      frequency: entry.frequency,
      frequencyDays: entry.frequencyDays,
      frequencyInterval: entry.frequencyInterval,
      repeatEndDate: entry.repeatEndDate,
      startDate: entry.startDate,
      nextDueDate: entry.nextDueDate,
      completedOn: entry.completedOn,
      recurrenceAnchor: entry.recurrenceAnchor,
      notes: entry.notes,
      healthIssueId: entry.healthIssueId,
      healthIssueName: entry.healthIssueName,
      petName: entry.petName,
      remindDaysBefore: entry.remindDaysBefore,
      scheduleTimes: entry.scheduleTimes,
      status: entry.status,
      pausedSince: entry.pausedSince,
      careClosedReason: entry.careClosedReason,
      careFamily: entry.careFamily,
      careSetting: entry.careSetting,
      carePlanning: entry.carePlanning,
      careImportance: entry.careImportance,
      importanceOverridden: entry.importanceOverridden,
      careSource: entry.careSource,
      providerContactId: entry.providerContactId,
      providerTypedName: entry.providerTypedName,
      careBlocks: entry.careBlocks,
      plannedDates: entry.plannedDates,
      schedule: entry.schedule,
      lateCompletionChoice: entry.lateCompletionChoice,
      permissions: entry.permissions,
      version: entry.version,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      if (version != null) 'version': version,
      'pet_id': petId,
      'name': name,
      'dosage': dosage,
      'frequency': frequencyToApi(frequency),
      'frequency_days': frequencyDays,
      'frequency_interval': frequencyInterval,
      'repeat_end_date': toCalendarDateString(repeatEndDate),
      'start_date': toCalendarDateString(startDate),
      if (nextDueDate != null)
        'next_due_date': toCalendarDateString(nextDueDate),
      if (completedOn != null)
        'completed_on': toCalendarDateString(completedOn),
      'recurrence_anchor': recurrenceAnchor.apiValue,
      if (frequency != HealthFrequency.once)
        'late_completion_choice': lateCompletionChoice,
      'notes': notes,
      if (healthIssueId != null) 'health_issue_id': healthIssueId,
      'remind_days_before': remindDaysBefore,
      if (scheduleTimes != null) 'schedule_times': scheduleTimes,
      'status': status,
      if (careFamily != null) 'care_family': careFamily!.wireValue,
      if (careSetting != null) 'care_setting': careSetting!.wireValue,
      if (carePlanning != null) 'care_planning': carePlanning!.wireValue,
      if (careImportance != null) 'care_importance': careImportance!.wireValue,
      if (importanceOverridden) 'importance_overridden': importanceOverridden,
      if (careSource != null) 'care_source': careSource!.wireValue,
      if (providerContactId != null) 'provider_contact_id': providerContactId,
      if (providerTypedName != null && providerTypedName!.isNotEmpty)
        'provider_typed_name': providerTypedName,
      if (!careBlocks.isEmpty) 'care_blocks': careBlocks.toJson(),
      if (plannedDates != null && plannedDates!.isNotEmpty)
        'planned_dates': plannedDates!.map(toCalendarDateString).toList(),
    };
  }

  static List<String>? _parseScheduleTimes(dynamic raw) {
    if (raw == null) return null;
    if (raw is! List) return null;
    if (raw.isEmpty) return null;
    return raw.map((e) => e.toString()).toList();
  }

  static String typeToApi(HealthEntryType type) {
    switch (type) {
      case HealthEntryType.medication:
        return 'medication';
      case HealthEntryType.preventive:
        return 'preventive';
      case HealthEntryType.vetVisit:
        return 'vet_visit';
      case HealthEntryType.other:
        return 'other';
    }
  }

  static String frequencyToApi(HealthFrequency frequency) {
    switch (frequency) {
      case HealthFrequency.once:
        return 'once';
      case HealthFrequency.daily:
        return 'daily';
      case HealthFrequency.weekly:
        return 'weekly';
      case HealthFrequency.monthly:
        return 'monthly';
      case HealthFrequency.yearly:
        return 'yearly';
      case HealthFrequency.custom:
        return 'custom';
    }
  }

  static HealthEntryType _parseType(String value) {
    switch (value) {
      case 'medication':
        return HealthEntryType.medication;
      case 'preventive':
        return HealthEntryType.preventive;
      case 'vaccine':
        return HealthEntryType.preventive;
      case 'vet_visit':
      case 'vetVisit':
        return HealthEntryType.vetVisit;
      case 'other':
        return HealthEntryType.other;
      case 'procedure':
      case 'family_event':
      case 'familyEvent':
        return HealthEntryType.other;
      default:
        return HealthEntryType.medication;
    }
  }

  static HealthFrequency _parseFrequency(String value) =>
      healthFrequencyFromWire(value) ?? HealthFrequency.once;
}
