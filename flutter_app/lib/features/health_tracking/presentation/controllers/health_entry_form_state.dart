import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../l10n/app_localizations.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../../pet_profile/pet_profile.dart';
import '../../data/datasources/health_remote_datasource.dart';
import '../../domain/services/care_family/care_family_write.dart';
import '../../domain/entities/care_item_blocks.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/entities/recurrence_anchor.dart';

@immutable
class HealthEntryFormParams {
  const HealthEntryFormParams({
    this.entryId,
    this.petId,
    this.initialType,
    this.allowedTypes,
    this.initialPlanningMode,
    this.initialCareFamily,
    this.initialRoutineName,
    this.initialFrequencyWire,
    this.initialFrequencyInterval,
    this.careRecommendationId,
  });

  final String? entryId;
  final String? petId;
  final HealthEntryType? initialType;
  final List<HealthEntryType>? allowedTypes;
  final CarePlanningMode? initialPlanningMode;
  final CareFamily? initialCareFamily;
  final String? initialRoutineName;
  final String? initialFrequencyWire;
  final int? initialFrequencyInterval;
  final String? careRecommendationId;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is HealthEntryFormParams &&
          entryId == other.entryId &&
          petId == other.petId &&
          initialType == other.initialType &&
          initialPlanningMode == other.initialPlanningMode &&
          initialCareFamily == other.initialCareFamily &&
          initialRoutineName == other.initialRoutineName &&
          initialFrequencyWire == other.initialFrequencyWire &&
          initialFrequencyInterval == other.initialFrequencyInterval &&
          careRecommendationId == other.careRecommendationId &&
          listEquals(allowedTypes, other.allowedTypes);

  @override
  int get hashCode => Object.hash(
    entryId,
    petId,
    initialType,
    initialPlanningMode,
    initialCareFamily,
    initialRoutineName,
    initialFrequencyWire,
    initialFrequencyInterval,
    careRecommendationId,
    allowedTypes == null ? null : Object.hashAll(allowedTypes!),
  );
}

class HealthEntryFormState {
  HealthEntryFormState({
    this.name = '',
    this.dosage = '',
    this.notes = '',
    this.type = HealthEntryType.medication,
    this.frequency = HealthFrequency.once,
    this.frequencyInterval = 1,
    DateTime? startDate,
    this.dueDate,
    this.completedOn,
    this.recurrenceAnchor = RecurrenceAnchor.fromCompletion,
    this.lateCompletionChoice,
    this.repeatEndDate,
    this.isLoading = false,
    this.isEdit = false,
    this.editLoadFailed = false,
    this.editNotFound = false,
    this.canDelete = false,
    this.version,
    this.isUploadingPhoto = false,
    this.photos = const [],
    this.pendingPhotos = const [],
    this.remindDaysBefore = 1,
    this.selectedHealthIssueId,
    this.selectedPetIds = const {},
    this.allowedTypes,
    this.scheduleAtSpecificTimes = false,
    this.scheduleTimes = const ['08:00'],
    this.careFamily,
    this.careSetting = CareSetting.other,
    this.carePlanning = CarePlanningMode.planned,
    this.careImportance = CareImportance.optional,
    this.importanceOverridden = false,
    this.loadedUncategorised = false,
    this.careFamilySuggestionDismissed = false,
    this.careFamilyPickerRevealed = false,
    this.careFamilyValidationAttempted = false,
    this.providerContactId,
    this.providerTypedName,
    this.careBlocks = const CareItemBlocks(),
    this.boosterPlannedDates = const [],
  }) : startDate = startDate ?? DateTime.now();

  final String name;
  final String dosage;
  final String notes;
  final HealthEntryType type;
  final HealthFrequency frequency;
  final int frequencyInterval;
  final DateTime startDate;
  final DateTime? dueDate;
  final DateTime? completedOn;
  final RecurrenceAnchor recurrenceAnchor;

  /// If done after the due date (D2): null = Keep.
  final String? lateCompletionChoice;
  final DateTime? repeatEndDate;
  final bool isLoading;
  final bool isEdit;
  final bool editLoadFailed;
  final bool editNotFound;

  /// Server permission of the loaded entry (record owner, never closed care).
  final bool canDelete;

  /// Version of the item this edit started from.
  final String? version;
  final bool isUploadingPhoto;
  final List<EventPhoto> photos;
  final List<XFile> pendingPhotos;
  final int remindDaysBefore;
  final String? selectedHealthIssueId;
  final Set<String> selectedPetIds;
  final List<HealthEntryType>? allowedTypes;
  final bool scheduleAtSpecificTimes;
  final List<String> scheduleTimes;
  final CareFamily? careFamily;
  final CareSetting careSetting;
  final CarePlanningMode carePlanning;
  final CareImportance careImportance;
  final bool importanceOverridden;
  final bool loadedUncategorised;
  final bool careFamilySuggestionDismissed;
  final bool careFamilyPickerRevealed;
  final bool careFamilyValidationAttempted;
  final String? providerContactId;
  final String? providerTypedName;
  final CareItemBlocks careBlocks;
  final List<DateTime> boosterPlannedDates;

  int get totalPhotoCount => photos.length + pendingPhotos.length;

  bool get usesProductDoseBlock =>
      careFamily == CareFamily.medication ||
      careFamily == CareFamily.parasitePrevention;

  bool get showLegacyDosageField => careFamily == null || !usesProductDoseBlock;

  String? careFamilyRequiredError(AppLocalizations l10n) {
    if (!careFamilyValidationAttempted || careFamily != null) {
      return null;
    }
    return l10n.careFamilyRequiredError;
  }

  CareFamily suggestedCareFamilyForType() =>
      defaultCareFamilyForEntryType(type);

  bool get showCareFamilySuggestion =>
      isEdit &&
      loadedUncategorised &&
      careFamily == null &&
      !careFamilySuggestionDismissed;

  bool get showCareFamilyPicker =>
      !isEdit || careFamily != null || careFamilyPickerRevealed;

  bool get isRecordMode => carePlanning == CarePlanningMode.unplanned;

  /// Edit saves are blocked until the entry has loaded (review B-10.2).
  bool get canSubmitEdit => !isEdit || (!editLoadFailed && !editNotFound);

  bool get isPlannedMode => carePlanning == CarePlanningMode.planned;

  bool get showScheduleSection => isPlannedMode;

  bool get showReminders => isPlannedMode;

  bool get showBoosterDatesField =>
      !isEdit &&
      isPlannedMode &&
      careFamily == CareFamily.vaccination &&
      frequency != HealthFrequency.once;

  List<HealthEntryType> get selectableTypes {
    if (allowedTypes != null && allowedTypes!.isNotEmpty) {
      return allowedTypes!;
    }
    return HealthEntryType.values;
  }

  /// Compare editable fields for dirty-guard (excludes loading/validation UI flags).
  bool matchesEditableFields(HealthEntryFormState other) {
    return name == other.name &&
        dosage == other.dosage &&
        notes == other.notes &&
        type == other.type &&
        frequency == other.frequency &&
        frequencyInterval == other.frequencyInterval &&
        startDate == other.startDate &&
        dueDate == other.dueDate &&
        completedOn == other.completedOn &&
        recurrenceAnchor == other.recurrenceAnchor &&
        lateCompletionChoice == other.lateCompletionChoice &&
        repeatEndDate == other.repeatEndDate &&
        remindDaysBefore == other.remindDaysBefore &&
        selectedHealthIssueId == other.selectedHealthIssueId &&
        setEquals(selectedPetIds, other.selectedPetIds) &&
        scheduleAtSpecificTimes == other.scheduleAtSpecificTimes &&
        listEquals(scheduleTimes, other.scheduleTimes) &&
        careFamily == other.careFamily &&
        careSetting == other.careSetting &&
        carePlanning == other.carePlanning &&
        careImportance == other.careImportance &&
        importanceOverridden == other.importanceOverridden &&
        pendingPhotos.length == other.pendingPhotos.length &&
        providerContactId == other.providerContactId &&
        providerTypedName == other.providerTypedName &&
        careBlocks == other.careBlocks;
  }

  HealthEntryFormState copyWith({
    String? name,
    String? dosage,
    String? notes,
    HealthEntryType? type,
    HealthFrequency? frequency,
    int? frequencyInterval,
    DateTime? startDate,
    DateTime? dueDate,
    DateTime? completedOn,
    RecurrenceAnchor? recurrenceAnchor,
    String? lateCompletionChoice,
    bool clearLateCompletionChoice = false,
    DateTime? repeatEndDate,
    bool? isLoading,
    bool? isEdit,
    bool? editLoadFailed,
    bool? editNotFound,
    bool? canDelete,
    String? version,
    bool? isUploadingPhoto,
    List<EventPhoto>? photos,
    List<XFile>? pendingPhotos,
    int? remindDaysBefore,
    String? selectedHealthIssueId,
    Set<String>? selectedPetIds,
    List<HealthEntryType>? allowedTypes,
    bool? scheduleAtSpecificTimes,
    List<String>? scheduleTimes,
    CareFamily? careFamily,
    CareSetting? careSetting,
    CarePlanningMode? carePlanning,
    CareImportance? careImportance,
    bool? importanceOverridden,
    bool? loadedUncategorised,
    bool? careFamilySuggestionDismissed,
    bool? careFamilyPickerRevealed,
    bool? careFamilyValidationAttempted,
    String? providerContactId,
    String? providerTypedName,
    CareItemBlocks? careBlocks,
    List<DateTime>? boosterPlannedDates,
    bool clearProviderContactId = false,
    bool clearProviderTypedName = false,
    bool clearDueDate = false,
    bool clearCareFamily = false,
    bool clearCompletedOn = false,
    bool clearRepeatEndDate = false,
    bool clearHealthIssueId = false,
  }) {
    return HealthEntryFormState(
      name: name ?? this.name,
      dosage: dosage ?? this.dosage,
      notes: notes ?? this.notes,
      type: type ?? this.type,
      frequency: frequency ?? this.frequency,
      frequencyInterval: frequencyInterval ?? this.frequencyInterval,
      startDate: startDate ?? this.startDate,
      dueDate: clearDueDate ? null : (dueDate ?? this.dueDate),
      completedOn: clearCompletedOn ? null : (completedOn ?? this.completedOn),
      recurrenceAnchor: recurrenceAnchor ?? this.recurrenceAnchor,
      lateCompletionChoice: clearLateCompletionChoice
          ? null
          : (lateCompletionChoice ?? this.lateCompletionChoice),
      repeatEndDate: clearRepeatEndDate
          ? null
          : (repeatEndDate ?? this.repeatEndDate),
      isLoading: isLoading ?? this.isLoading,
      isEdit: isEdit ?? this.isEdit,
      editLoadFailed: editLoadFailed ?? this.editLoadFailed,
      editNotFound: editNotFound ?? this.editNotFound,
      canDelete: canDelete ?? this.canDelete,
      version: version ?? this.version,
      isUploadingPhoto: isUploadingPhoto ?? this.isUploadingPhoto,
      photos: photos ?? this.photos,
      pendingPhotos: pendingPhotos ?? this.pendingPhotos,
      remindDaysBefore: remindDaysBefore ?? this.remindDaysBefore,
      selectedHealthIssueId: clearHealthIssueId
          ? null
          : (selectedHealthIssueId ?? this.selectedHealthIssueId),
      selectedPetIds: selectedPetIds ?? this.selectedPetIds,
      allowedTypes: allowedTypes ?? this.allowedTypes,
      scheduleAtSpecificTimes:
          scheduleAtSpecificTimes ?? this.scheduleAtSpecificTimes,
      scheduleTimes: scheduleTimes ?? this.scheduleTimes,
      careFamily: clearCareFamily ? null : (careFamily ?? this.careFamily),
      careSetting: careSetting ?? this.careSetting,
      carePlanning: carePlanning ?? this.carePlanning,
      careImportance: careImportance ?? this.careImportance,
      importanceOverridden: importanceOverridden ?? this.importanceOverridden,
      loadedUncategorised: loadedUncategorised ?? this.loadedUncategorised,
      careFamilySuggestionDismissed:
          careFamilySuggestionDismissed ?? this.careFamilySuggestionDismissed,
      careFamilyPickerRevealed:
          careFamilyPickerRevealed ?? this.careFamilyPickerRevealed,
      careFamilyValidationAttempted:
          careFamilyValidationAttempted ?? this.careFamilyValidationAttempted,
      providerContactId: clearProviderContactId
          ? null
          : (providerContactId ?? this.providerContactId),
      providerTypedName: clearProviderTypedName
          ? null
          : (providerTypedName ?? this.providerTypedName),
      careBlocks: careBlocks ?? this.careBlocks,
      boosterPlannedDates: boosterPlannedDates ?? this.boosterPlannedDates,
    );
  }
}
