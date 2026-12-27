import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_editor_frame.dart';
import 'field_conflict.dart';

/// How **Edit schedule** closed.
enum EditScheduleResult { saved, moreSettings, noAccess }

/// Reminder-only save: dates, status and history stay as they are, so there is
/// no date preview and no Undo (CARE-ITEM-R-033).
Future<EditScheduleResult?> showEditScheduleEditor(
  BuildContext context, {
  required String entryId,
  required String itemContext,
  required CareItemFields saved,
}) {
  return showCareEditor<EditScheduleResult>(
    context,
    builder: (_) => _EditScheduleEditor(
      entryId: entryId,
      itemContext: itemContext,
      saved: saved,
    ),
  );
}

class _EditScheduleEditor extends ConsumerStatefulWidget {
  const _EditScheduleEditor({
    required this.entryId,
    required this.itemContext,
    required this.saved,
  });

  final String entryId;
  final String itemContext;
  final CareItemFields saved;

  @override
  ConsumerState<_EditScheduleEditor> createState() =>
      _EditScheduleEditorState();
}

class _EditScheduleEditorState extends ConsumerState<_EditScheduleEditor> {
  late CareItemFields _saved = widget.saved;
  late int _reminder = widget.saved.remindDaysBefore;
  bool _saving = false;
  String? _error;

  bool get _dirty => _reminder != _saved.remindDaysBefore;

  Future<void> _save() async {
    if (_saving || !_dirty) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    final outcome = await saveCareFields(
      ref.read(careItemEditServiceProvider),
      entryId: widget.entryId,
      changes: {'remind_days_before': _reminder},
      saved: _saved,
    );
    if (!mounted) return;
    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case FieldsSaved():
        Navigator.of(context).pop(EditScheduleResult.saved);
      case FieldsConflict(:final latest):
        setState(() {
          _saving = false;
          _saved = latest;
          _error = l.careEditReminderConflict(latest.remindDaysBefore);
        });
      case FieldsFailed(failure: CareUnknownFailure(statusCode: 403)):
        Navigator.of(context).pop(EditScheduleResult.noAccess);
      case FieldsFailed(:final failure):
        setState(() {
          _saving = false;
          _error = careEditFailureText(l, failure);
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return CareEditorFrame(
      identifier: 'edit_schedule_editor',
      title: l.careEditSchedule,
      itemContext: widget.itemContext,
      saveLabel: l.save,
      dirty: _dirty,
      saving: _saving,
      canSave: _dirty,
      onSave: _save,
      children: [
        HealthEntryRemindField(
          remindDaysBefore: _reminder,
          onChanged: _saving
              ? (_) {}
              : (days) => setState(() {
                  _reminder = days;
                  _error = null;
                }),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          CareSheetNotice(
            key: const Key('edit_schedule_error'),
            text: _error!,
            isError: true,
          ),
        ],
        const SizedBox(height: 8),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton(
            key: const Key('edit_schedule_more'),
            // A changed reminder is saved or discarded here first.
            onPressed: _dirty || _saving
                ? null
                : () => Navigator.of(
                    context,
                  ).pop(EditScheduleResult.moreSettings),
            child: Text(l.careEditScheduleMore),
          ),
        ),
      ],
    );
  }
}
