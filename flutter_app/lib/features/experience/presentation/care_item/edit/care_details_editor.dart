import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/core/widgets/async_state/async_state.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_actions_bar.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_labeled_field.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'field_conflict.dart';

/// Name and Notes, edited inside the Details card (CARE-ITEM-R-034).
///
/// Only the fields the person changed are saved, both or neither.
class CareDetailsEditor extends ConsumerStatefulWidget {
  const CareDetailsEditor({
    super.key,
    required this.entryId,
    required this.onChanged,
    required this.onClose,
  });

  final String entryId;

  /// Reloads the screen and the lists that show this care.
  final Future<void> Function() onChanged;

  /// Back to reading mode.
  final VoidCallback onClose;

  @override
  ConsumerState<CareDetailsEditor> createState() => _CareDetailsEditorState();
}

class _CareDetailsEditorState extends ConsumerState<CareDetailsEditor> {
  final _name = TextEditingController();
  final _notes = TextEditingController();
  final _nameFocus = FocusNode();
  late final UnsavedDraft _draft = ref.read(unsavedDraftProvider);

  CareItemFields? _saved;
  String? _loadError;
  String? _error;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _draft.open(
      this,
      close: widget.onClose,
      onTop: () => mounted && (ModalRoute.of(context)?.isCurrent ?? true),
    );
    _name.addListener(_onEdited);
    _notes.addListener(_onEdited);
    unawaited(_load());
  }

  @override
  void dispose() {
    _draft.done(this);
    _name.dispose();
    _notes.dispose();
    _nameFocus.dispose();
    super.dispose();
  }

  /// What differs from the saved values, by wire name.
  Map<String, Object> get _changes {
    final saved = _saved;
    if (saved == null) return const {};
    return {
      if (_name.text.trim() != saved.name.trim()) 'name': _name.text.trim(),
      if (_notes.text.trim() != saved.notes.trim()) 'notes': _notes.text.trim(),
    };
  }

  bool get _nameMissing => _name.text.trim().isEmpty;

  void _onEdited() {
    if (_saved != null) setState(_syncDraft);
  }

  void _syncDraft() =>
      _draft.update(dirty: _changes.isNotEmpty, saving: _saving);

  Future<void> _load() async {
    setState(() => _loadError = null);
    final outcome = await ref
        .read(careItemEditServiceProvider)
        .loadFields(widget.entryId);
    if (!mounted) return;
    switch (outcome) {
      case CareSucceeded(:final value) when value.canSave:
        _name.text = value.name;
        _notes.text = value.notes;
        setState(() => _saved = value);
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _nameFocus.requestFocus();
        });
      case CareSucceeded():
      case CareFailed(failure: CareUnknownFailure(statusCode: 403)):
        await _lostAccess();
      case CareFailed():
        setState(
          () => _loadError = AppLocalizations.of(context)!.careEditLoadFailed,
        );
    }
  }

  Future<void> _save() async {
    final changes = _changes;
    if (_saving || changes.isEmpty) return;
    if (_nameMissing) {
      _nameFocus.requestFocus();
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
      _syncDraft();
    });
    final outcome = await saveCareFields(
      ref.read(careItemEditServiceProvider),
      entryId: widget.entryId,
      changes: changes,
      saved: _saved!,
    );
    if (!mounted) return;
    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case FieldsSaved():
        final messenger = ScaffoldMessenger.of(context);
        // The card shows the saved values before it goes back to reading.
        await widget.onChanged();
        _announce(messenger, l.careDetailsSaved);
        if (mounted) widget.onClose();
      case FieldsConflict(:final latest):
        final text = _conflictText(l, changes, latest);
        setState(() {
          _saving = false;
          _keepUntouchedFieldsCurrent(changes, latest);
          _saved = latest;
          _error = text;
          _syncDraft();
        });
      case FieldsFailed(failure: CareUnknownFailure(statusCode: 403)):
        await _lostAccess();
      case FieldsFailed(:final failure):
        setState(() {
          _saving = false;
          _error = careEditFailureText(l, failure);
          _syncDraft();
        });
    }
  }

  /// A field the person did not touch follows what someone else saved, so the
  /// next save cannot put the old value back.
  void _keepUntouchedFieldsCurrent(
    Map<String, Object> changes,
    CareItemFields latest,
  ) {
    _saved = null; // The listeners must not compare with the old baseline.
    if (!changes.containsKey('name')) _name.text = latest.name;
    if (!changes.containsKey('notes')) _notes.text = latest.notes;
  }

  String _conflictText(
    AppLocalizations l,
    Map<String, Object> changes,
    CareItemFields latest,
  ) {
    final before = _saved!;
    return [
      l.careEditConflict,
      if (changes.containsKey('name') && latest.name != before.name)
        l.careEditLatestName(latest.name),
      if (changes.containsKey('notes') && latest.notes != before.notes)
        latest.notes.trim().isEmpty
            ? l.careEditLatestNotesEmpty
            : l.careEditLatestNotes(latest.notes),
    ].join('\n');
  }

  /// The draft holds Notes this person may no longer read: drop it.
  Future<void> _lostAccess() async {
    final messenger = ScaffoldMessenger.of(context);
    final message = AppLocalizations.of(context)!.careEditNoAccess;
    widget.onClose();
    _announce(messenger, message);
    await widget.onChanged();
  }

  void _announce(ScaffoldMessengerState messenger, String message) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  void _cancel() => unawaited(_draft.leave(context));

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _cancel();
      },
      child: CallbackShortcuts(
        bindings: {const SingleActivator(LogicalKeyboardKey.escape): _cancel},
        child: Semantics(
          identifier: 'care_details_editor',
          container: true,
          explicitChildNodes: true,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: _saved == null ? _loading(l) : _fields(l),
          ),
        ),
      ),
    );
  }

  Widget _loading(AppLocalizations l) {
    if (_loadError == null) {
      return Center(child: LabelledProgress(label: l.loadingLabel));
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CareSheetNotice(text: _loadError!, isError: true),
        Wrap(
          spacing: 8,
          children: [
            TextButton(
              key: const Key('care_details_editor_retry'),
              onPressed: _load,
              child: Text(l.careRetry),
            ),
            TextButton(onPressed: _cancel, child: Text(l.cancel)),
          ],
        ),
      ],
    );
  }

  Widget _fields(AppLocalizations l) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppFormLabeledField(
          label: l.entryName,
          child: TextField(
            key: const Key('care_details_name'),
            controller: _name,
            focusNode: _nameFocus,
            readOnly: _saving,
            textInputAction: TextInputAction.next,
            decoration: InputDecoration(
              hintText: l.entryNameHint,
              errorText: _nameMissing ? l.entryNameRequired : null,
            ),
          ),
        ),
        const SizedBox(height: 16),
        AppFormLabeledField(
          label: l.notes,
          child: TextField(
            key: const Key('care_details_notes'),
            controller: _notes,
            readOnly: _saving,
            minLines: 3,
            maxLines: 8,
            decoration: InputDecoration(hintText: l.notesHint),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          CareSheetNotice(
            key: const Key('care_details_error'),
            text: _error!,
            isError: true,
          ),
        ],
        const SizedBox(height: 16),
        AppFormActionsBar(
          isLoading: _saving,
          isDirty: _changes.isNotEmpty,
          // A missing name takes the focus instead of being saved.
          canSave: _changes.isNotEmpty && !_saving,
          onSave: _save,
          onCancel: _cancel,
          saveLabel: l.save,
          cancelKey: const Key('care_details_cancel'),
          saveKey: const Key('care_details_save'),
        ),
      ],
    );
  }
}
