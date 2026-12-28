import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/features/health_tracking/health_tracking.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_dates_preview_view.dart';
import 'care_editor_frame.dart';
import 'edit_schedule_fields.dart';
import 'editor_load_state.dart';
import 'field_conflict.dart';
import 'settings_save.dart';

/// How **Edit schedule** closed.
enum _Closing { saved, closedCare, noAccess }

/// Opens **Edit schedule** for [entry] and reports the outcome (CARE-ITEM-R-033).
/// [showMore] opens the times, end date and late-care settings straight away.
Future<void> editCareSchedule(
  BuildContext context,
  WidgetRef ref, {
  required HealthEntry entry,
  required String petName,
  bool showMore = false,
}) async {
  if (!await ref.read(unsavedDraftProvider).leave(context)) return;
  if (!context.mounted) return;
  final l = AppLocalizations.of(context)!;
  final messenger = ScaffoldMessenger.of(context);
  void announce(String message) => messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  final refresh = ref.read(careDataChangedProvider);
  final loaded = await ref
      .read(careItemEditServiceProvider)
      .loadFields(entry.id);
  if (!context.mounted) return;
  switch (loaded) {
    case CareSucceeded(:final value) when value.canSave:
      final closing = await showCareEditor<_Closing>(
        context,
        builder: (_) => _EditScheduleEditor(
          entryId: entry.id,
          itemContext: '${entry.name} · $petName',
          fields: value,
          paused: entry.isPaused,
          showMore: showMore,
        ),
      );
      if (closing == null) return;
      announce(switch (closing) {
        _Closing.saved => l.careScheduleUpdated,
        _Closing.closedCare => l.careClosedAnnouncement,
        _Closing.noAccess => l.careEditNoAccess,
      });
      await refresh();
    case CareSucceeded():
    case CareFailed(failure: CareUnknownFailure(statusCode: 403)):
      announce(l.careEditNoAccess);
      await refresh();
    case CareFailed():
      announce(l.careEditLoadFailed);
  }
}

class _EditScheduleEditor extends ConsumerStatefulWidget {
  const _EditScheduleEditor({
    required this.entryId,
    required this.itemContext,
    required this.fields,
    required this.paused,
    required this.showMore,
  });

  final String entryId;
  final String itemContext;

  /// Versions for a reminder-only save.
  final CareItemFields fields;
  final bool paused;
  final bool showMore;

  @override
  ConsumerState<_EditScheduleEditor> createState() =>
      _EditScheduleEditorState();
}

class _EditScheduleEditorState extends ConsumerState<_EditScheduleEditor> {
  late final _params = HealthEntryFormParams(entryId: widget.entryId);
  late CareItemFields _fields = widget.fields;
  CareDatesPreview? _preview;

  /// The changes [_preview] was asked for, as sent.
  String _previewed = _nothing;
  String? _notice;
  String? _error;
  bool _canRetry = false;
  bool _loadingPreview = false;
  bool _saving = false;
  bool _reviewing = false;
  bool _reloading = false;

  static const _nothing = '{}';

  /// Only the newest preview request may answer.
  int _request = 0;

  HealthEntryFormController get _form =>
      ref.read(healthEntryFormControllerProvider(_params).notifier);

  Map<String, Object?> get _changes => _form.scheduleChanges;

  bool get _changesDates => _changes.keys.any(careDateSettings.contains);

  bool get _changesType =>
      _changes.containsKey('recurrence_anchor') &&
      (_form.saved?.repeats ?? false);

  @override
  void initState() {
    super.initState();
    Future.microtask(() => _form.loadEntry(widget.entryId));
  }

  void _close(_Closing closing) => Navigator.of(context).pop(closing);

  /// A setting changed: any answer about the earlier draft is out of date.
  void _onDraftChanged() {
    if (_saving || _reloading || _form.saved == null) return;
    // The whole draft is previewed, since the answer covers exactly what is
    // saved.
    final changed =
        (_changesDates ? jsonEncode(_changes) : _nothing) != _previewed;
    setState(() {
      _notice = null;
      if (changed || !_canRetry) _error = null;
    });
    if (changed) _refreshPreview();
  }

  Future<void> _refreshPreview() async {
    final request = ++_request;
    final changes = _changesDates ? _changes : const <String, Object?>{};
    _previewed = jsonEncode(changes);
    setState(() {
      _preview = null;
      _error = null;
      _canRetry = false;
      _loadingPreview = changes.isNotEmpty;
    });
    if (changes.isEmpty) return;
    final outcome = await ref
        .read(careItemEditServiceProvider)
        .previewSettings(
          entryId: widget.entryId,
          changes: changes,
          version: _form.saved?.version ?? '',
        );
    if (!mounted || request != _request) return;
    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case CareSucceeded(:final value):
        setState(() {
          _loadingPreview = false;
          _preview = value;
        });
      case CareFailed(failure: CareUnknownFailure(statusCode: 403)):
        _close(_Closing.noAccess);
      case CareFailed(failure: CareConflictFailure(code: 'care_item_changed')):
        await _rebase(l.careMoveChangedReview);
      case CareFailed(:final failure):
        final invalid = failure is CareValidationFailure;
        setState(() {
          _loadingPreview = false;
          _error = invalid ? l.careScheduleInvalid : l.careMovePreviewFailed;
          _canRetry = !invalid;
        });
    }
  }

  /// Takes the latest saved values, keeps the draft and previews it again.
  Future<void> _rebase(String notice) async {
    _reloading = true;
    try {
      final latest = await _form.reloadKeepingDraft();
      if (!mounted) return;
      if (latest != null &&
          latest.permissions.canManage &&
          !isHealthEntrySeriesClosed(latest)) {
        setState(() => _notice = notice);
        await _refreshPreview();
        return;
      }
      if (latest != null && !latest.permissions.canManage) {
        return _close(_Closing.noAccess);
      }
      final l = AppLocalizations.of(context)!;
      setState(() {
        _loadingPreview = false;
        _error = latest == null ? l.careEditGone : l.careEditClosed;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loadingPreview = false;
        _error = AppLocalizations.of(context)!.careMovePreviewFailed;
        _canRetry = true;
      });
    } finally {
      _reloading = false;
    }
  }

  void _onSave() {
    final review = _changesType || (_preview?.closesCare ?? false);
    if (review && !_reviewing) {
      setState(() => _reviewing = true);
    } else {
      _save();
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });
    // A reminder alone never depends on the dates or on other edits.
    if (listEquals(_changes.keys.toList(), const ['remind_days_before'])) {
      return _saveReminder();
    }
    final outcome = await saveCareSettings(
      ref,
      entryId: widget.entryId,
      form: _form,
      changes: () => _changes,
      preview: _preview,
    );
    if (!mounted) return;
    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case SettingsSaved(:final closed):
        _close(closed ? _Closing.closedCare : _Closing.saved);
      case SettingsNoAccess():
        _close(_Closing.noAccess);
      case SettingsRefused(:final failure):
        setState(() {
          _saving = false;
          _reviewing = false;
          _error = failure is CareValidationFailure
              ? l.careScheduleInvalid
              : careEditFailureText(l, failure);
        });
      case SettingsReview(:final uncertain):
        setState(() {
          _saving = false;
          _reviewing = false;
          _notice = uncertain ? l.careCommandFailed : l.careMoveChangedReview;
        });
        await _refreshPreview();
    }
  }

  Future<void> _saveReminder() async {
    final outcome = await saveCareFields(
      ref.read(careItemEditServiceProvider),
      entryId: widget.entryId,
      changes: _changes.cast<String, Object>(),
      saved: _fields,
    );
    if (!mounted) return;
    final l = AppLocalizations.of(context)!;
    switch (outcome) {
      case FieldsSaved():
        _close(_Closing.saved);
      case FieldsConflict(:final latest):
        setState(() {
          _saving = false;
          _fields = latest;
          _error = l.careEditReminderConflict(latest.remindDaysBefore);
        });
      case FieldsFailed(failure: CareUnknownFailure(statusCode: 403)):
        _close(_Closing.noAccess);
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
    final provider = healthEntryFormControllerProvider(_params);
    final draft = ref.watch(provider);
    ref.listen(provider, (before, _) {
      if (before != null && !before.isLoading) _onDraftChanged();
    });
    final preview = _preview;
    final changes = _changes;
    final closes = preview?.closesCare ?? false;
    final previewReady =
        !_changesDates || (preview != null && !preview.blocked);

    return CareEditorFrame(
      identifier: 'edit_schedule_editor',
      title: _reviewing ? l.careScheduleReview : l.careEditSchedule,
      itemContext: widget.itemContext,
      saveLabel: !_reviewing
          ? l.save
          : closes
          ? l.careClosesNowConfirm
          : l.careConfirmSave,
      dirty: changes.isNotEmpty,
      saving: _saving,
      canSave: changes.isNotEmpty && previewReady,
      onSave: _onSave,
      onBack: _reviewing ? () => setState(() => _reviewing = false) : null,
      children: [
        if (draft.isLoading || _form.saved == null)
          EditorLoadState(
            failed: draft.editLoadFailed || draft.editNotFound,
            onRetry: () => _form.loadEntry(widget.entryId),
          )
        else if (_reviewing) ...[
          if (_changesType)
            CareSheetNotice(
              key: const Key('edit_schedule_type_change'),
              text: draft.recurrenceAnchor == RecurrenceAnchor.fromCompletion
                  ? l.careTypeToAfterDone
                  : l.careTypeToFixed,
            ),
          const SizedBox(height: 12),
          if (preview != null) _previewView(l, preview),
        ] else ...[
          AbsorbPointer(
            absorbing: _saving,
            child: EditScheduleFields(
              draft: draft,
              form: _form,
              showMore: widget.showMore,
            ),
          ),
          const SizedBox(height: 12),
          if (_notice != null) ...[
            CareSheetNotice(
              key: const Key('edit_schedule_notice'),
              text: _notice!,
            ),
            const SizedBox(height: 12),
          ],
          if (_loadingPreview)
            Center(
              child: CircularProgressIndicator(
                semanticsLabel: l.careMovePreviewLoading,
              ),
            ),
          if (preview != null) _previewView(l, preview),
          if (_error != null)
            CareSheetNotice(
              key: const Key('edit_schedule_error'),
              text: _error!,
              isError: true,
            ),
          if (_canRetry)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                key: const Key('edit_schedule_retry'),
                onPressed: _refreshPreview,
                child: Text(l.careRetry),
              ),
            ),
        ],
      ],
    );
  }

  Widget _previewView(AppLocalizations l, CareDatesPreview preview) =>
      CareDatesPreviewView(
        preview: preview,
        emptyText: widget.paused ? l.carePausedNoDates : null,
      );
}
