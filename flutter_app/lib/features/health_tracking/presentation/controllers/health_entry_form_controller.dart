import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/utils/calendar_date.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../domain/entities/care_item_blocks.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/entities/recurrence_anchor.dart';
import '../../domain/services/care_family/care_family_write.dart';
import '../providers/health_providers.dart';
import 'care_settings_draft.dart';
import 'health_entry_form_controller_base.dart';
import 'health_entry_form_controller_photos.dart';
import 'health_entry_form_controller_submit.dart';
import 'health_entry_form_outcomes.dart';
import 'health_entry_form_state.dart';

export 'health_entry_form_state.dart';

class HealthEntryFormController extends HealthEntryFormControllerBase
    with HealthEntryFormPhotoMixin, HealthEntryFormSubmitMixin {
  HealthEntryFormController(this.ref, this.params)
    : super(_initialState(params));

  final Ref ref;
  final HealthEntryFormParams params;

  @override
  Ref get formRef => ref;

  @override
  String? get careRecommendationId => params.careRecommendationId;

  String? _entryId;
  HealthEntryFormState? _baseline;

  bool get isDirty =>
      _baseline != null && !state.matchesEditableFields(_baseline!);

  void captureBaseline() => _baseline = state;

  static HealthEntryFormState _initialState(HealthEntryFormParams params) {
    var type = HealthEntryType.medication;
    if (params.initialType != null) {
      type = params.initialType!;
    } else if (params.allowedTypes != null && params.allowedTypes!.isNotEmpty) {
      type = params.allowedTypes!.first;
    }

    final selectedPetIds = <String>{};
    if (params.petId != null && params.petId!.isNotEmpty) {
      selectedPetIds.add(params.petId!);
    }

    final initialPlanning =
        params.initialPlanningMode ?? CarePlanningMode.planned;
    final isRecord = initialPlanning == CarePlanningMode.unplanned;

    var state = HealthEntryFormState(
      type: type,
      isEdit: params.entryId != null,
      selectedPetIds: selectedPetIds,
      allowedTypes: params.allowedTypes,
      carePlanning: initialPlanning,
      remindDaysBefore: isRecord ? 0 : 1,
      completedOn: isRecord ? calendarDateOnly(DateTime.now()) : null,
    );

    final initialFamily = params.initialCareFamily;
    if (initialFamily != null) {
      state = state.copyWith(
        careFamily: initialFamily,
        careSetting: CareTaxonomy.defaultSettingFor(initialFamily),
        careImportance: CareTaxonomy.defaultImportanceFor(initialFamily),
        careFamilyPickerRevealed: true,
      );
    }

    final initialName = params.initialRoutineName?.trim();
    if (initialName != null && initialName.isNotEmpty) {
      state = state.copyWith(name: initialName);
    }

    final freq = _frequencyFromWire(params.initialFrequencyWire);
    if (freq != null) {
      state = state.copyWith(
        frequency: freq,
        frequencyInterval: params.initialFrequencyInterval ?? 1,
      );
    }

    if (params.careRecommendationId != null && !state.isRecordMode) {
      final today = calendarDateOnly(DateTime.now());
      state = state.copyWith(dueDate: today, startDate: today);
    }
    return state;
  }

  static HealthFrequency? _frequencyFromWire(String? wire) {
    return switch (wire) {
      'daily' => HealthFrequency.daily,
      'weekly' => HealthFrequency.weekly,
      'monthly' => HealthFrequency.monthly,
      'yearly' => HealthFrequency.yearly,
      _ => null,
    };
  }

  @override
  String? get entryId => _entryId;

  /// Opens [entryId] for a focused editor. False when it could not be loaded.
  Future<bool> loadEntry(String entryId) async {
    _entryId = entryId;
    state = state.copyWith(
      isLoading: true,
      isEdit: true,
      editLoadFailed: false,
      editNotFound: false,
    );
    try {
      final entry = await ref.read(healthRepositoryProvider).getEntry(entryId);
      if (!mounted) return false;
      if (entry == null) {
        state = state.copyWith(isLoading: false, editNotFound: true);
        return false;
      }
      state = _loaded(entry);
      captureBaseline();
      return true;
    } catch (_) {
      if (mounted) {
        state = state.copyWith(isLoading: false, editLoadFailed: true);
      }
      return false;
    }
  }

  /// Reads the item again and puts the person's own changes on top of it.
  /// Returns the item as it is now, or null when it no longer exists.
  Future<HealthEntry?> reloadKeepingDraft() async {
    final entry = await ref.read(healthRepositoryProvider).getEntry(_entryId!);
    if (entry == null || !mounted) return entry;
    final latest = _loaded(entry);
    state = state.rebased(saved: _baseline!, latest: latest);
    _baseline = latest;
    return entry;
  }

  Map<String, Object?> get scheduleChanges =>
      _baseline == null ? const {} : state.scheduleChangesFrom(_baseline!);

  Map<String, Object?> get detailChanges =>
      _baseline == null ? const {} : state.detailChangesFrom(_baseline!);

  /// The saved values this edit started from.
  HealthEntryFormState? get saved => _baseline;

  /// [entry] as form values.
  HealthEntryFormState _loaded(HealthEntry entry) {
    var careBlocks = entry.careBlocks;
    var dosage = entry.dosage;
    if (entry.careFamily == CareFamily.medication &&
        dosage.trim().isNotEmpty &&
        (careBlocks.productDose == null ||
            careBlocks.productDose!.doseAmount.trim().isEmpty)) {
      careBlocks = careBlocks.copyWith(
        productDose: (careBlocks.productDose ?? const ProductDoseBlock())
            .copyWith(doseAmount: dosage.trim()),
      );
      dosage = '';
    }

    final frequency = entry.frequency == HealthFrequency.custom
        ? HealthFrequency.daily
        : entry.frequency;
    final frequencyInterval = entry.frequency == HealthFrequency.custom
        ? (entry.frequencyDays ?? 1)
        : entry.frequencyInterval;

    final planning = entry.carePlanning ?? CarePlanningMode.planned;
    return HealthEntryFormState(
      isEdit: true,
      photos: state.photos,
      version: entry.version,
      name: entry.name,
      dosage: dosage,
      notes: entry.notes,
      careBlocks: careBlocks,
      type: entry.type,
      frequency: frequency,
      frequencyInterval: frequencyInterval,
      startDate: entry.startDate,
      dueDate: entry.nextDueDate,
      completedOn: planning == CarePlanningMode.unplanned
          ? entry.completedOn
          : (entry.nextDueDate == null && entry.completedOn != null
                ? entry.completedOn
                : null),
      recurrenceAnchor: entry.recurrenceAnchor,
      lateCompletionChoice: entry.lateCompletionChoice,
      repeatEndDate: entry.repeatEndDate,
      remindDaysBefore: entry.remindDaysBefore,
      selectedHealthIssueId: entry.healthIssueId,
      selectedPetIds: {entry.petId},
      scheduleAtSpecificTimes:
          entry.scheduleTimes != null && entry.scheduleTimes!.isNotEmpty,
      scheduleTimes: entry.scheduleTimes?.isNotEmpty == true
          ? List<String>.from(entry.scheduleTimes!)
          : const ['08:00'],
      careFamily: entry.careFamily,
      careSetting:
          entry.careSetting ?? CareTaxonomy.defaultSettingFor(entry.careFamily),
      carePlanning: planning,
      careImportance:
          entry.careImportance ??
          CareTaxonomy.defaultImportanceFor(entry.careFamily),
      importanceOverridden: entry.importanceOverridden,
      loadedUncategorised: entry.careFamily == null,
      careFamilyPickerRevealed: entry.careFamily != null,
      providerContactId: entry.providerContactId,
      providerTypedName: entry.providerTypedName,
    );
  }

  void setName(String name) => state = state.copyWith(name: name);

  void setDosage(String dosage) => state = state.copyWith(dosage: dosage);

  void setNotes(String notes) => state = state.copyWith(notes: notes);

  void setProvider({String? contactId, String? typedName}) {
    state = state.copyWith(
      providerContactId: contactId,
      clearProviderContactId: contactId == null,
      providerTypedName: typedName,
      clearProviderTypedName: typedName == null,
    );
  }

  void setType(HealthEntryType type) {
    if (state.isEdit && !state.loadedUncategorised) {
      state = state.copyWith(type: type);
      return;
    }
    state = state.copyWith(
      type: type,
      clearCareFamily: true,
      careSetting: CareTaxonomy.nullFamilyDefaultSetting,
      careImportance: CareTaxonomy.nullFamilyDefaultImportance,
      importanceOverridden: false,
    );
  }

  void setCareFamily(CareFamily family) {
    state = state.copyWith(
      careFamily: family,
      careSetting: CareTaxonomy.defaultSettingFor(family),
      careImportance: CareTaxonomy.defaultImportanceFor(family),
      importanceOverridden: false,
      careFamilyPickerRevealed: true,
      careFamilyValidationAttempted: false,
      careBlocks: state.careBlocks.filteredFor(family),
    );
  }

  void setCareBlocks(CareItemBlocks blocks) {
    state = state.copyWith(careBlocks: blocks);
  }

  void setCareSetting(CareSetting setting) =>
      state = state.copyWith(careSetting: setting);

  void setCareImportance(CareImportance importance) {
    final defaultImportance = CareTaxonomy.defaultImportanceFor(
      state.careFamily,
    );
    state = state.copyWith(
      careImportance: importance,
      importanceOverridden: importance != defaultImportance,
    );
  }

  void setCarePlanning(CarePlanningMode mode) {
    if (state.carePlanning == mode) return;

    if (mode == CarePlanningMode.unplanned) {
      state = state.copyWith(
        carePlanning: mode,
        frequency: HealthFrequency.once,
        clearDueDate: true,
        clearRepeatEndDate: true,
        remindDaysBefore: 0,
        scheduleAtSpecificTimes: false,
        scheduleTimes: const ['08:00'],
        completedOn: state.completedOn ?? calendarDateOnly(DateTime.now()),
      );
      return;
    }

    state = state.copyWith(
      carePlanning: mode,
      remindDaysBefore: state.remindDaysBefore == 0
          ? 1
          : state.remindDaysBefore,
      clearCompletedOn: true,
    );
  }

  @override
  void markCareFamilyValidationAttempted() =>
      state = state.copyWith(careFamilyValidationAttempted: true);

  void dismissCareFamilySuggestion() =>
      state = state.copyWith(careFamilySuggestionDismissed: true);

  void acceptCareFamilySuggestion() {
    final family = defaultCareFamilyForEntryType(state.type);
    state = state.copyWith(
      careFamily: family,
      careSetting: CareTaxonomy.defaultSettingFor(family),
      careImportance: CareTaxonomy.defaultImportanceFor(family),
      importanceOverridden: false,
      careFamilyPickerRevealed: true,
      careFamilySuggestionDismissed: true,
    );
  }

  void revealCareFamilyPicker() => state = state.copyWith(
    careFamilyPickerRevealed: true,
    careFamilySuggestionDismissed: true,
  );

  void setFrequency(HealthFrequency frequency) =>
      state = state.copyWith(frequency: frequency);

  void setFrequencyInterval(int interval) =>
      state = state.copyWith(frequencyInterval: interval);

  void setRepeatEndDate(DateTime? date) => state = state.copyWith(
    repeatEndDate: date,
    clearRepeatEndDate: date == null,
  );

  void setRecurrenceAnchor(RecurrenceAnchor anchor) =>
      state = state.copyWith(recurrenceAnchor: anchor);

  void setLateCompletionChoice(String? choice) => state = state.copyWith(
    lateCompletionChoice: choice,
    clearLateCompletionChoice: choice == null,
  );

  void setDueDate(DateTime? date) =>
      state = state.copyWith(dueDate: date, startDate: date ?? state.startDate);

  void setCompletedOn(DateTime? date) =>
      state = state.copyWith(completedOn: date, clearCompletedOn: date == null);

  void setRemindDaysBefore(int days) =>
      state = state.copyWith(remindDaysBefore: days);

  void setSelectedHealthIssueId(String? id) => state = state.copyWith(
    selectedHealthIssueId: id,
    clearHealthIssueId: id == null,
  );

  void setSelectedPetIds(Set<String> ids) =>
      state = state.copyWith(selectedPetIds: ids, clearHealthIssueId: true);

  void setScheduleAtSpecificTimes(bool value) {
    state = state.copyWith(
      scheduleAtSpecificTimes: value,
      scheduleTimes: value && state.scheduleTimes.isEmpty
          ? const ['08:00']
          : state.scheduleTimes,
    );
  }

  void setScheduleTime(int index, String time) {
    final updated = List<String>.from(state.scheduleTimes);
    if (index < 0 || index >= updated.length) return;
    updated[index] = time;
    state = state.copyWith(scheduleTimes: _sortedScheduleTimes(updated));
  }

  void addScheduleTime() {
    final updated = List<String>.from(state.scheduleTimes)..add('12:00');
    state = state.copyWith(scheduleTimes: _sortedScheduleTimes(updated));
  }

  void removeScheduleTime(int index) {
    if (state.scheduleTimes.length <= 1) return;
    final updated = List<String>.from(state.scheduleTimes)..removeAt(index);
    state = state.copyWith(scheduleTimes: updated);
  }

  @override
  List<String>? effectiveScheduleTimesForSubmit() {
    if (!state.scheduleAtSpecificTimes) return null;
    return _sortedScheduleTimes(state.scheduleTimes);
  }

  List<String> _sortedScheduleTimes(List<String> times) {
    final copy = List<String>.from(times);
    copy.sort();
    return copy;
  }

  @override
  HealthEntryMarkCompletedPrompt? markCompletedPromptIfNeeded() {
    if (state.isRecordMode ||
        state.isEdit ||
        state.frequency != HealthFrequency.once ||
        state.completedOn != null ||
        state.dueDate == null) {
      return null;
    }

    final today = DateTime.now();
    final dueOnly = calendarDateOnly(state.dueDate!);
    final todayOnly = calendarDateOnly(today);
    if (dueOnly.isAfter(todayOnly)) return null;

    return HealthEntryMarkCompletedPrompt(
      dueOnly: dueOnly,
      todayOnly: todayOnly,
      isPast: dueOnly.isBefore(todayOnly),
    );
  }

  @override
  void applyMarkCompleted(bool markCompleted) {
    if (!markCompleted) return;
    final prompt = markCompletedPromptIfNeeded();
    if (prompt == null) return;
    state = state.copyWith(completedOn: prompt.dueOnly);
  }

  void addBoosterDate(DateTime date) {
    final day = calendarDateOnly(date);
    if (state.boosterPlannedDates.any((d) => calendarDateOnly(d) == day)) {
      return;
    }
    state = state.copyWith(
      boosterPlannedDates: [...state.boosterPlannedDates, day],
    );
  }

  void removeBoosterDate(DateTime date) {
    final day = calendarDateOnly(date);
    state = state.copyWith(
      boosterPlannedDates: state.boosterPlannedDates
          .where((d) => calendarDateOnly(d) != day)
          .toList(growable: false),
    );
  }

  Future<HealthEntrySubmitOutcome> submit({
    bool markCompleted = false,
    bool skipMarkCompletedCheck = false,
  }) => submitForm(
    markCompleted: markCompleted,
    skipMarkCompletedCheck: skipMarkCompletedCheck,
  );
}

final healthEntryFormControllerProvider = StateNotifierProvider.autoDispose
    .family<
      HealthEntryFormController,
      HealthEntryFormState,
      HealthEntryFormParams
    >((ref, params) => HealthEntryFormController(ref, params));
