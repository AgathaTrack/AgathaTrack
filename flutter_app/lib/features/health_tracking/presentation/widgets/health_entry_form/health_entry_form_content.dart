import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../../core/widgets/form/app_form_destructive_button.dart';
import '../../../../../core/widgets/form/app_form_section.dart';
import '../../../../../l10n/app_localizations.dart';
import 'health_entry_advanced_settings_section.dart';
import 'health_entry_care_family_section.dart';
import 'package:pet_profile_app/features/pet_profile/pet_profile.dart';
import '../../providers/care_provider_contacts_provider.dart';
import '../../../domain/entities/health_entry.dart';
import '../../controllers/health_entry_form_controller.dart';
import '../entry_due_completed_row.dart';
import 'health_entry_document_handler.dart';
import 'health_entry_frequency_section.dart';
import 'health_entry_health_issue_dropdown.dart';
import 'health_entry_eligible_pets.dart';
import 'health_entry_pet_selector.dart';
import 'health_entry_remind_field.dart';
import 'health_entry_schedule_times_section.dart';
import 'care_planning_toggle.dart';
import '../care_category_blocks/care_category_blocks_edit_section.dart';
import 'health_entry_booster_dates_field.dart';
import 'health_entry_text_fields.dart';

/// Sectioned form fields for add/edit health entries.
class HealthEntryFormContent extends ConsumerWidget {
  const HealthEntryFormContent({
    super.key,
    required this.formKey,
    required this.params,
    required this.documents,
    required this.baseUrl,
    required this.includeActionsBar,
    required this.actionsBar,
    this.onDelete,
  });

  final GlobalKey<FormState> formKey;
  final HealthEntryFormParams params;
  final HealthEntryDocumentHandler documents;
  final String baseUrl;
  final bool includeActionsBar;
  final Widget actionsBar;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final form = ref.watch(healthEntryFormControllerProvider(params));
    final controller = ref.read(
      healthEntryFormControllerProvider(params).notifier,
    );
    final petListAsync = ref.watch(petListProvider);
    final providerContactsAsync = ref.watch(careProviderContactOptionsProvider);
    final providerContacts = providerContactsAsync.valueOrNull ?? const [];
    final theme = Theme.of(context);

    return Form(
      key: formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppFormSection(
            title: l.healthEntryFormWhatAndWho,
            children: [
              petListAsync.when(
                loading: () => const LinearProgressIndicator(),
                error: (e, _) => Text(l.failedToLoadPets('$e')),
                data: (pets) {
                  final eligiblePets = healthEntryEligiblePets(pets);
                  if (!form.isEdit && eligiblePets.isEmpty) {
                    return Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.errorContainer,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        canAddCareForAny(pets)
                            ? l.noPetsFoundAddFirst
                            : l.careItemManageNotAllowed,
                        style: TextStyle(color: theme.colorScheme.error),
                      ),
                    );
                  }
                  return HealthEntryPetSelector(
                    pets: form.isEdit ? pets : eligiblePets,
                    selectedPetIds: form.selectedPetIds,
                    isEdit: form.isEdit,
                    onChanged: controller.setSelectedPetIds,
                  );
                },
              ),
              if (!form.isEdit) ...[
                const SizedBox(height: 16),
                CarePlanningToggle(
                  value: form.carePlanning,
                  onChanged: controller.setCarePlanning,
                ),
              ],
              const SizedBox(height: 16),
              HealthEntryCareFamilySection(
                isEdit: form.isEdit,
                careFamily: form.careFamily,
                careFamilyRequiredError: form.careFamilyRequiredError(l),
                showCareFamilySuggestion: form.showCareFamilySuggestion,
                showCareFamilyPicker: form.showCareFamilyPicker,
                suggestedCareFamily: form.suggestedCareFamilyForType(),
                onCareFamilyChanged: controller.setCareFamily,
                onAcceptSuggestion: controller.acceptCareFamilySuggestion,
                onChooseDifferentSuggestion: controller.revealCareFamilyPicker,
                onDismissSuggestion: controller.dismissCareFamilySuggestion,
              ),
              const SizedBox(height: 16),
              HealthEntryNameDosageFields(
                key: ValueKey(
                  'name-dosage-${form.isEdit}-${params.entryId ?? 'new'}',
                ),
                name: form.name,
                dosage: form.dosage,
                onNameChanged: controller.setName,
                onDosageChanged: controller.setDosage,
                showDosage: form.showLegacyDosageField,
              ),
              if (form.careFamily != null) ...[
                const SizedBox(height: 16),
                CareCategoryBlocksEditSection(
                  careFamily: form.careFamily,
                  blocks: form.careBlocks,
                  selectedPetIds: form.selectedPetIds,
                  onBlocksChanged: controller.setCareBlocks,
                ),
              ],
            ],
          ),
          if (form.showScheduleSection) ...[
            const SizedBox(height: 16),
            AppFormSection(
              title: l.healthEntryFormSchedule,
              children: [
                HealthEntryFrequencySection(
                  frequency: form.frequency,
                  frequencyInterval: form.frequencyInterval,
                  repeatEndDate: form.repeatEndDate,
                  controller: controller,
                ),
                if (form.frequency != HealthFrequency.once) ...[
                  const SizedBox(height: 16),
                  HealthEntryScheduleTimesSection(
                    scheduleAtSpecificTimes: form.scheduleAtSpecificTimes,
                    scheduleTimes: form.scheduleTimes,
                    controller: controller,
                  ),
                ],
              ],
            ),
          ],
          const SizedBox(height: 16),
          AppFormSection(
            title: l.healthEntryFormDatesReminders,
            children: [
              EntryDueCompletedRow(
                dueDate: form.dueDate,
                completedOn: form.completedOn,
                onDueDateChanged: controller.setDueDate,
                onCompletedOnChanged: controller.setCompletedOn,
                showDueDate: form.isPlannedMode,
                showCompletedOn: form.isRecordMode,
                requireCompletedOn: form.isRecordMode,
              ),
              if (form.showBoosterDatesField) ...[
                const SizedBox(height: 12),
                HealthEntryBoosterDatesField(params: params, form: form),
              ],
              if (form.showReminders) ...[
                const SizedBox(height: 16),
                HealthEntryRemindField(
                  remindDaysBefore: form.remindDaysBefore,
                  onChanged: controller.setRemindDaysBefore,
                ),
              ],
              if (form.selectedPetIds.length == 1) ...[
                const SizedBox(height: 16),
                HealthEntryHealthIssueDropdown(
                  petId: form.selectedPetIds.first,
                  selectedHealthIssueId: form.selectedHealthIssueId,
                  onChanged: controller.setSelectedHealthIssueId,
                ),
              ],
            ],
          ),
          const SizedBox(height: 16),
          AppFormSection(
            title: l.healthEntryFormNotesDocuments,
            children: [
              HealthEntryNotesField(
                key: ValueKey(
                  'notes-${form.isEdit}-${params.entryId ?? 'new'}',
                ),
                notes: form.notes,
                onChanged: controller.setNotes,
              ),
            ],
          ),
          if (form.careFamily != null || form.isEdit) ...[
            const SizedBox(height: 16),
            HealthEntryAdvancedSettingsSection(
              careSetting: form.careSetting,
              careImportance: form.careImportance,
              frequency: form.frequency,
              recurrenceAnchor: form.recurrenceAnchor,
              lateCompletionChoice: form.lateCompletionChoice,
              providerContactId: form.providerContactId,
              providerTypedName: form.providerTypedName,
              photos: form.photos,
              pendingPhotos: form.pendingPhotos,
              isUploadingPhoto: form.isUploadingPhoto,
              baseUrl: baseUrl,
              controller: controller,
              onPickCamera: () => documents.pickPhoto(ImageSource.camera),
              onPickGallery: documents.pickDocument,
              onDeletePhoto: documents.deletePhoto,
              onRemovePendingPhoto: controller.removePendingPhoto,
              providerContacts: providerContacts,
              providerContactsLoading: providerContactsAsync.isLoading,
              providerContactsError: providerContactsAsync.hasError,
            ),
          ],
          if (includeActionsBar) ...[const SizedBox(height: 24), actionsBar],
          if (form.isEdit && onDelete != null) ...[
            const SizedBox(height: 24),
            AppFormDestructiveButton(
              buttonKey: const Key('delete_health_entry_button'),
              label: l.deleteEntry,
              onPressed: onDelete,
            ),
          ],
        ],
      ),
    );
  }
}
