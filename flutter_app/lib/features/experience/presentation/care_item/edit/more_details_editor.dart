import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_labeled_field.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_editor_frame.dart';
import 'editor_load_state.dart';
import 'field_conflict.dart';
import 'settings_save.dart';

enum _Closing { saved, noAccess }

/// Opens **More details** for [entry]: category, dose or visit fields,
/// provider, where, priority and related health issue (CARE-ITEM-R-033).
Future<void> editMoreDetails(
  BuildContext context,
  WidgetRef ref, {
  required HealthEntry entry,
  required String petName,
}) async {
  if (!await ref.read(unsavedDraftProvider).leave(context)) return;
  if (!context.mounted) return;
  final l = AppLocalizations.of(context)!;
  final messenger = ScaffoldMessenger.of(context);
  final refresh = ref.read(careDataChangedProvider);
  final closing = await showCareEditor<_Closing>(
    context,
    builder: (_) => _MoreDetailsEditor(
      entryId: entry.id,
      petId: entry.petId,
      itemContext: '${entry.name} · $petName',
    ),
  );
  if (closing == null) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(switch (closing) {
          _Closing.saved => l.careDetailsSaved,
          _Closing.noAccess => l.careEditNoAccess,
        }),
      ),
    );
  await refresh();
}

class _MoreDetailsEditor extends ConsumerStatefulWidget {
  const _MoreDetailsEditor({
    required this.entryId,
    required this.petId,
    required this.itemContext,
  });

  final String entryId;
  final String petId;
  final String itemContext;

  @override
  ConsumerState<_MoreDetailsEditor> createState() => _MoreDetailsEditorState();
}

class _MoreDetailsEditorState extends ConsumerState<_MoreDetailsEditor> {
  late final _params = HealthEntryFormParams(entryId: widget.entryId);
  bool _saving = false;
  String? _message;

  HealthEntryFormController get _form =>
      ref.read(healthEntryFormControllerProvider(_params).notifier);

  @override
  void initState() {
    super.initState();
    Future.microtask(() => _form.loadEntry(widget.entryId));
  }

  Future<void> _save() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _message = null;
    });
    final outcome = await saveCareSettings(
      ref,
      entryId: widget.entryId,
      form: _form,
      changes: () => _form.detailChanges,
    );
    if (!mounted) return;
    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case SettingsSaved():
        Navigator.of(context).pop(_Closing.saved);
      case SettingsNoAccess():
        Navigator.of(context).pop(_Closing.noAccess);
      case SettingsRefused(:final failure):
        _keepEditing(careEditFailureText(l, failure));
      case SettingsReview(:final uncertain):
        _keepEditing(uncertain ? l.careCommandFailed : l.careEditChangedReview);
    }
  }

  void _keepEditing(String message) => setState(() {
    _saving = false;
    _message = message;
  });

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final draft = ref.watch(healthEntryFormControllerProvider(_params));
    final loaded = !draft.isLoading && _form.saved != null;
    final dirty = _form.detailChanges.isNotEmpty;

    return CareEditorFrame(
      identifier: 'more_details_editor',
      title: l.careMoreDetails,
      itemContext: widget.itemContext,
      saveLabel: l.save,
      dirty: dirty,
      saving: _saving,
      canSave: dirty,
      onSave: _save,
      children: [
        if (!loaded)
          EditorLoadState(
            failed: draft.editLoadFailed || draft.editNotFound,
            onRetry: () => _form.loadEntry(widget.entryId),
          )
        else ...[
          AbsorbPointer(
            absorbing: _saving,
            child: _Fields(
              // New saved values replace what the text fields show.
              key: ValueKey(_form.saved?.version),
              draft: draft,
              form: _form,
              petId: widget.petId,
            ),
          ),
          if (_message != null) ...[
            const SizedBox(height: 12),
            CareSheetNotice(
              key: const Key('more_details_error'),
              text: _message!,
              isError: true,
            ),
          ],
        ],
      ],
    );
  }
}

class _Fields extends ConsumerWidget {
  const _Fields({
    super.key,
    required this.draft,
    required this.form,
    required this.petId,
  });

  final HealthEntryFormState draft;
  final HealthEntryFormController form;
  final String petId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = AppLocalizations.of(context)!;
    final contacts = ref.watch(careProviderContactOptionsProvider);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Room for the floating label of the first field.
        const SizedBox(height: 4),
        HealthEntryCareFamilySection(
          isEdit: true,
          careFamily: draft.careFamily,
          careFamilyRequiredError: null,
          showCareFamilySuggestion: draft.showCareFamilySuggestion,
          showCareFamilyPicker: draft.showCareFamilyPicker,
          suggestedCareFamily: draft.suggestedCareFamilyForType(),
          onCareFamilyChanged: form.setCareFamily,
          onAcceptSuggestion: form.acceptCareFamilySuggestion,
          onChooseDifferentSuggestion: form.revealCareFamilyPicker,
          onDismissSuggestion: form.dismissCareFamilySuggestion,
        ),
        if (draft.showLegacyDosageField) ...[
          const SizedBox(height: 16),
          AppFormLabeledField(
            label: l.dosage,
            child: TextFormField(
              key: const Key('more_details_dosage'),
              initialValue: draft.dosage,
              onChanged: form.setDosage,
            ),
          ),
        ],
        if (draft.careFamily != null) ...[
          const SizedBox(height: 16),
          CareCategoryBlocksEditSection(
            careFamily: draft.careFamily,
            blocks: draft.careBlocks,
            selectedPetIds: draft.selectedPetIds,
            onBlocksChanged: form.setCareBlocks,
          ),
        ],
        const SizedBox(height: 16),
        CareProviderField(
          contactId: draft.providerContactId,
          typedName: draft.providerTypedName,
          onChanged: form.setProvider,
          contacts: contacts.valueOrNull ?? const [],
          contactsLoading: contacts.isLoading,
          contactsError: contacts.hasError,
        ),
        const SizedBox(height: 16),
        CareSettingImportanceFields(
          careSetting: draft.careSetting,
          careImportance: draft.careImportance,
          onCareSettingChanged: form.setCareSetting,
          onCareImportanceChanged: form.setCareImportance,
        ),
        const SizedBox(height: 16),
        HealthEntryHealthIssueDropdown(
          petId: petId,
          selectedHealthIssueId: draft.selectedHealthIssueId,
          onChanged: form.setSelectedHealthIssueId,
        ),
      ],
    );
  }
}
