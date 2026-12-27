import 'package:flutter/foundation.dart';

import '../../../../core/utils/calendar_date.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/entities/recurrence_anchor.dart';
import 'health_entry_form_state.dart';

/// Wire names of the settings that can change a care's dates: they need a
/// server preview before they are saved (CARE-SCHEDULE-MANAGEMENT-R-018).
const careDateSettings = {
  'frequency',
  'frequency_interval',
  'recurrence_anchor',
  'schedule_times',
  'repeat_end_date',
};

/// What a focused editor changed, compared with the saved values. Only these
/// are sent: `null` clears a value, a name that is absent keeps it.
extension CareSettingsDraft on HealthEntryFormState {
  bool get repeats => frequency != HealthFrequency.once;

  /// Times as saved: null for care without a time of day.
  List<String>? get timesOfDay =>
      scheduleAtSpecificTimes ? scheduleTimes : null;

  bool get hasSeveralTimes => (timesOfDay?.length ?? 0) > 1;

  /// The dose line as sent, taken from the product block where there is one.
  String get dosageLine {
    final fromBlock = usesProductDoseBlock
        ? careBlocks.productDose?.legacyDosageLine() ?? ''
        : '';
    return fromBlock.isEmpty ? dosage.trim() : fromBlock;
  }

  Map<String, Object?> scheduleChangesFrom(HealthEntryFormState saved) {
    final cadence =
        frequency != saved.frequency ||
        (repeats && frequencyInterval != saved.frequencyInterval);
    return {
      if (cadence) 'frequency': frequency.name,
      if (cadence) 'frequency_interval': repeats ? frequencyInterval : 1,
      if (repeats && recurrenceAnchor != saved.recurrenceAnchor)
        'recurrence_anchor': recurrenceAnchor.apiValue,
      if (!listEquals(timesOfDay, saved.timesOfDay))
        'schedule_times': timesOfDay,
      if (repeats && repeatEndDate != saved.repeatEndDate)
        'repeat_end_date': repeatEndDate == null
            ? null
            : toCalendarDateString(repeatEndDate!),
      if (repeats && lateCompletionChoice != saved.lateCompletionChoice)
        'late_completion_choice': lateCompletionChoice,
      if (remindDaysBefore != saved.remindDaysBefore)
        'remind_days_before': remindDaysBefore,
    };
  }

  Map<String, Object?> detailChangesFrom(HealthEntryFormState saved) {
    // A new category brings its own defaults, so they are saved with it.
    final category = careFamily != null && careFamily != saved.careFamily;
    final dose = careBlocks != saved.careBlocks || dosage != saved.dosage;
    final provider =
        providerContactId != saved.providerContactId ||
        _text(providerTypedName) != _text(saved.providerTypedName);
    return {
      if (category) 'care_family': careFamily!.wireValue,
      if (category || careSetting != saved.careSetting)
        'care_setting': careSetting.wireValue,
      if (category || careImportance != saved.careImportance)
        'care_importance': careImportance.wireValue,
      if (dose) 'care_blocks': careBlocks.toJson(),
      if (dose) 'dosage': dosageLine,
      if (provider) 'provider_contact_id': providerContactId,
      if (provider) 'provider_typed_name': _text(providerTypedName),
      if (selectedHealthIssueId != saved.selectedHealthIssueId)
        'health_issue_id': selectedHealthIssueId,
    };
  }

  /// This draft on top of [latest]: what the person changed since [saved]
  /// stays, everything else takes its newest value.
  HealthEntryFormState rebased({
    required HealthEntryFormState saved,
    required HealthEntryFormState latest,
  }) {
    T pick<T>(T draft, T before, T now) => draft == before ? now : draft;

    final end = pick(repeatEndDate, saved.repeatEndDate, latest.repeatEndDate);
    final ifLate = pick(
      lateCompletionChoice,
      saved.lateCompletionChoice,
      latest.lateCompletionChoice,
    );
    final issue = pick(
      selectedHealthIssueId,
      saved.selectedHealthIssueId,
      latest.selectedHealthIssueId,
    );
    final ownProvider =
        providerContactId != saved.providerContactId ||
        _text(providerTypedName) != _text(saved.providerTypedName);
    final provider = ownProvider ? this : latest;
    final ownTimes = !listEquals(timesOfDay, saved.timesOfDay);
    final times = ownTimes ? this : latest;
    final ownDose = careBlocks != saved.careBlocks || dosage != saved.dosage;
    final dose = ownDose ? this : latest;
    final family = pick(careFamily, saved.careFamily, latest.careFamily);

    return latest.copyWith(
      frequency: pick(frequency, saved.frequency, latest.frequency),
      frequencyInterval: pick(
        frequencyInterval,
        saved.frequencyInterval,
        latest.frequencyInterval,
      ),
      recurrenceAnchor: pick(
        recurrenceAnchor,
        saved.recurrenceAnchor,
        latest.recurrenceAnchor,
      ),
      scheduleAtSpecificTimes: times.scheduleAtSpecificTimes,
      scheduleTimes: times.scheduleTimes,
      repeatEndDate: end,
      clearRepeatEndDate: end == null,
      lateCompletionChoice: ifLate,
      clearLateCompletionChoice: ifLate == null,
      remindDaysBefore: pick(
        remindDaysBefore,
        saved.remindDaysBefore,
        latest.remindDaysBefore,
      ),
      careFamily: family,
      careFamilyPickerRevealed: careFamilyPickerRevealed,
      careFamilySuggestionDismissed: careFamilySuggestionDismissed,
      careSetting: pick(careSetting, saved.careSetting, latest.careSetting),
      careImportance: pick(
        careImportance,
        saved.careImportance,
        latest.careImportance,
      ),
      careBlocks: dose.careBlocks.filteredFor(family),
      dosage: dose.dosage,
      providerContactId: provider.providerContactId,
      clearProviderContactId: provider.providerContactId == null,
      providerTypedName: provider.providerTypedName,
      clearProviderTypedName: provider.providerTypedName == null,
      selectedHealthIssueId: issue,
      clearHealthIssueId: issue == null,
    );
  }
}

String? _text(String? value) {
  final trimmed = value?.trim() ?? '';
  return trimmed.isEmpty ? null : trimmed;
}
