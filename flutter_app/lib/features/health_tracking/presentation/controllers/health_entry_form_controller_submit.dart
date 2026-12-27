import 'package:image_picker/image_picker.dart';

import '../../../../core/care/care_suggestion_form_accept.dart';
import '../../../care_taxonomy/care_taxonomy.dart';
import '../../domain/entities/health_entry.dart';
import '../../domain/services/care_family/care_family_write.dart';
import '../providers/health_providers.dart';
import 'health_entry_form_controller_base.dart';
import 'health_entry_form_controller_photos.dart';
import 'health_entry_form_outcomes.dart';
import 'health_entry_form_state.dart';

mixin HealthEntryFormSubmitMixin
    on HealthEntryFormControllerBase, HealthEntryFormPhotoMixin {
  String _dosageForSubmit(HealthEntryFormState state) {
    if (state.usesProductDoseBlock) {
      final fromBlock = state.careBlocks.productDose?.legacyDosageLine() ?? '';
      if (fromBlock.isNotEmpty) return fromBlock;
    }
    return state.dosage.trim();
  }

  Future<HealthEntrySubmitOutcome> submitForm({
    bool markCompleted = false,
    bool skipMarkCompletedCheck = false,
  }) async {
    if (state.isEdit &&
        (!state.canSubmitEdit || entryId == null || entryId!.isEmpty)) {
      return HealthEntrySubmitValidationFailed(
        HealthEntrySubmitValidation.nameRequired,
      );
    }
    if (state.name.trim().isEmpty) {
      return HealthEntrySubmitValidationFailed(
        HealthEntrySubmitValidation.nameRequired,
      );
    }
    if (state.isRecordMode) {
      if (state.completedOn == null) {
        return HealthEntrySubmitValidationFailed(
          HealthEntrySubmitValidation.completedOnRequired,
        );
      }
    } else if (state.dueDate == null) {
      final finishedPlannedOnce =
          state.isEdit &&
          state.frequency == HealthFrequency.once &&
          state.carePlanning == CarePlanningMode.planned &&
          (state.completedOn != null || state.repeatEndDate != null);
      if (!finishedPlannedOnce) {
        return HealthEntrySubmitValidationFailed(
          HealthEntrySubmitValidation.dueOrCompletedRequired,
        );
      }
    }
    if (state.selectedPetIds.isEmpty) {
      return HealthEntrySubmitValidationFailed(
        HealthEntrySubmitValidation.noPetsSelected,
      );
    }
    if (!state.isEdit && state.careFamily == null) {
      markCareFamilyValidationAttempted();
      return HealthEntrySubmitValidationFailed(
        HealthEntrySubmitValidation.careFamilyRequired,
      );
    }

    final suggestionAcceptId = careRecommendationId?.trim();
    final isSuggestionReview =
        suggestionAcceptId != null && suggestionAcceptId.isNotEmpty;
    if (!skipMarkCompletedCheck && !state.isEdit && !isSuggestionReview) {
      final prompt = markCompletedPromptIfNeeded();
      if (prompt != null && !markCompleted) {
        return HealthEntrySubmitNeedsMarkCompleted(prompt);
      }
    }

    if (markCompleted) {
      applyMarkCompleted(true);
    }

    state = state.copyWith(isLoading: true);
    final createdEntryIds = <String>[];
    try {
      final notifier = formRef.read(healthEntriesNotifierProvider.notifier);
      final isRecord = state.isRecordMode;
      final effectiveFrequency = isRecord
          ? HealthFrequency.once
          : state.frequency;
      final effectiveRepeatEndDate =
          isRecord || effectiveFrequency == HealthFrequency.once
          ? null
          : state.repeatEndDate;
      final effectiveStart =
          state.dueDate ?? state.completedOn ?? state.startDate;
      final effectiveDue = isRecord
          ? null
          : (effectiveFrequency == HealthFrequency.once &&
                    state.completedOn != null
                ? null
                : state.dueDate);
      final effectiveCompleted = isRecord
          ? state.completedOn
          : (state.isEdit &&
                    state.frequency == HealthFrequency.once &&
                    state.carePlanning == CarePlanningMode.planned &&
                    effectiveDue == null &&
                    state.completedOn != null
                ? state.completedOn
                : null);
      final effectiveRemindDaysBefore = isRecord ? 0 : state.remindDaysBefore;
      final effectiveScheduleTimes = isRecord
          ? null
          : effectiveScheduleTimesForSubmit();
      final careFamily = resolveCareFamilyForWrite(
        frequency: state.frequency,
        type: state.type,
        selected: state.careFamily,
        existing: state.loadedUncategorised ? null : state.careFamily,
        isCreate: !state.isEdit,
      );

      final blocksForWrite = state.careBlocks.filteredFor(
        careFamily ?? state.careFamily,
      );
      final dosageForApi = _dosageForSubmit(state);

      if (state.isEdit) {
        final entry = HealthEntry(
          id: entryId ?? '',
          version: state.version,
          petId: state.selectedPetIds.first,
          name: state.name.trim(),
          type: state.type,
          dosage: dosageForApi,
          frequency: effectiveFrequency,
          frequencyInterval: effectiveFrequency == HealthFrequency.once
              ? 1
              : state.frequencyInterval,
          repeatEndDate: effectiveRepeatEndDate,
          // An edit keeps the stored start date; the form has no field for it.
          startDate: state.startDate,
          nextDueDate: effectiveDue,
          completedOn: effectiveCompleted,
          recurrenceAnchor: state.recurrenceAnchor,
          lateCompletionChoice: state.lateCompletionChoice,
          notes: state.notes.trim(),
          healthIssueId: state.selectedHealthIssueId,
          remindDaysBefore: effectiveRemindDaysBefore,
          scheduleTimes: effectiveScheduleTimes,
          careFamily: careFamily,
          careSetting: state.careSetting,
          carePlanning: state.carePlanning,
          careImportance: state.careImportance,
          importanceOverridden: state.importanceOverridden,
          providerContactId: state.providerContactId,
          providerTypedName: state.providerTypedName,
          careBlocks: blocksForWrite,
        );
        await notifier.updateEntry(entry);
        if (state.pendingPhotos.isNotEmpty && entryId != null) {
          try {
            final filesToUpload = List<XFile>.from(state.pendingPhotos);
            await uploadPendingPhotosToEntry(entryId!, filesToUpload);
            clearPendingPhotos();
            await loadPhotos();
          } catch (_) {
            return HealthEntrySubmitDocumentError();
          }
        }
      } else {
        final recommendationId = suggestionAcceptId;
        if (recommendationId != null && recommendationId.isNotEmpty) {
          final petId = state.selectedPetIds.first;
          final frequencyWire = _frequencyWireForAdjust(state.frequency);
          final acceptHandler = formRef.read(
            careSuggestionFormAcceptHandlerProvider,
          );
          if (acceptHandler == null) {
            throw StateError(
              'careSuggestionFormAcceptHandlerProvider is not configured',
            );
          }
          final accepted = await acceptHandler(
            formRef,
            CareSuggestionFormAcceptRequest(
              petId: petId,
              recommendationId: recommendationId,
              name: state.name.trim(),
              frequencyWire: frequencyWire,
              frequencyInterval: state.frequencyInterval,
            ),
          );
          await formRef.read(healthEntriesNotifierProvider.notifier).refresh();
          final entryId = accepted.healthEntryId;
          return HealthEntrySubmitSuccess(
            isEdit: false,
            petIds: {petId},
            entryIds: entryId != null ? [entryId] : <String>[],
            careSetting: state.careSetting,
            carePlanning: state.carePlanning,
            linkedHealthIssueId: state.selectedHealthIssueId,
            careSuggestionRoutineName: state.name.trim(),
          );
        }

        final createUseCase = formRef.read(createHealthEntryProvider);
        for (final petId in state.selectedPetIds) {
          final entry = HealthEntry(
            id: '',
            petId: petId,
            name: state.name.trim(),
            type: state.type,
            dosage: dosageForApi,
            frequency: effectiveFrequency,
            frequencyInterval: effectiveFrequency == HealthFrequency.once
                ? 1
                : state.frequencyInterval,
            repeatEndDate: effectiveRepeatEndDate,
            startDate: effectiveStart,
            nextDueDate: isRecord
                ? null
                : (markCompleted ? null : (state.dueDate ?? effectiveStart)),
            completedOn: isRecord
                ? effectiveCompleted
                : (markCompleted && !isRecord
                      ? (state.completedOn ?? effectiveStart)
                      : null),
            recurrenceAnchor: state.recurrenceAnchor,
            lateCompletionChoice: state.lateCompletionChoice,
            notes: state.notes.trim(),
            healthIssueId: state.selectedHealthIssueId,
            remindDaysBefore: effectiveRemindDaysBefore,
            scheduleTimes: effectiveScheduleTimes,
            careFamily: careFamily,
            careSetting: state.careSetting,
            carePlanning: state.carePlanning,
            careImportance: state.careImportance,
            importanceOverridden: state.importanceOverridden,
            providerContactId: state.providerContactId,
            providerTypedName: state.providerTypedName,
            careBlocks: blocksForWrite,
            plannedDates: state.boosterPlannedDates.isEmpty
                ? null
                : List<DateTime>.from(state.boosterPlannedDates),
          );
          final created = await createUseCase.call(entry);
          createdEntryIds.add(created.id);
        }
        if (state.pendingPhotos.isNotEmpty) {
          try {
            final filesToUpload = List<XFile>.from(state.pendingPhotos);
            for (final createdId in createdEntryIds) {
              await uploadPendingPhotosToEntry(createdId, filesToUpload);
            }
            clearPendingPhotos();
          } catch (_) {
            return HealthEntrySubmitDocumentError();
          }
        }
        await notifier.refresh();
      }

      return HealthEntrySubmitSuccess(
        isEdit: state.isEdit,
        petIds: Set<String>.from(state.selectedPetIds),
        careSuggestionRoutineName: null,
        entryIds: state.isEdit
            ? (entryId != null ? [entryId!] : <String>[])
            : createdEntryIds,
        careSetting: state.careSetting,
        carePlanning: state.carePlanning,
        linkedHealthIssueId: state.selectedHealthIssueId,
      );
    } catch (e) {
      return HealthEntrySubmitError(e);
    } finally {
      state = state.copyWith(isLoading: false);
    }
  }
}

String _frequencyWireForAdjust(HealthFrequency frequency) {
  return switch (frequency) {
    HealthFrequency.daily => 'daily',
    HealthFrequency.weekly => 'weekly',
    HealthFrequency.monthly => 'monthly',
    HealthFrequency.yearly => 'yearly',
    HealthFrequency.once => 'once',
    HealthFrequency.custom => 'daily',
  };
}
