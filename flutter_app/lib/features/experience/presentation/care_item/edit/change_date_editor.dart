import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import 'package:pet_profile_app/core/utils/calendar_date_picker.dart';
import 'package:pet_profile_app/core/widgets/app_undo_snackbar.dart';
import 'package:pet_profile_app/features/care_item/care_item.dart';
import 'package:pet_profile_app/l10n/app_localizations.dart';

import 'care_editor_frame.dart';
import 'care_dates_preview_view.dart';

/// The open date being moved, from Care details or Care date.
class DateMoveTarget {
  const DateMoveTarget({
    required this.entryId,
    required this.occurrenceId,
    required this.itemContext,
    required this.date,
    required this.today,
    required this.isFixedSchedule,
    required this.isRecurring,
    required this.onSchedule,
    this.time,
  });

  final String entryId;
  final String occurrenceId;
  final String itemContext;
  final DateTime date;
  final String? time;

  /// The pet's calendar day (`as_of`).
  final DateTime today;
  final bool isFixedSchedule;
  final bool isRecurring;

  /// Still on its schedule: only such a date can take the later ones with it.
  final bool onSchedule;

  bool get offersFollowing => isFixedSchedule && isRecurring && onSchedule;
}

/// Opens **Change date**, then reports the outcome with Undo where it applies.
Future<void> changeCareDate(
  BuildContext context,
  WidgetRef ref, {
  required DateMoveTarget target,
  required Future<void> Function() onChanged,
}) async {
  final l = AppLocalizations.of(context)!;
  final messenger = ScaffoldMessenger.of(context);
  final service = ref.read(careCompletionServiceProvider);
  final outcome = await showCareEditor<_Closing>(
    context,
    builder: (_) => _ChangeDateEditor(target: target),
  );
  if (outcome == null) return;
  await onChanged();
  messenger.hideCurrentSnackBar();
  final undoToken = switch (outcome) {
    _Saved(:final result) when !result.closed => result.undoToken,
    _ => null,
  };
  if (undoToken == null) {
    messenger.showAppSnackBar(
      content: Text(switch (outcome) {
        _Saved(result: DateMoveResult(closed: true)) =>
          l.careClosedAnnouncement,
        _Saved() || _AlreadyMoved() => l.careDateMoved,
        _NoLongerOpen() => l.careMoveNoLongerOpen,
        _NoAccess() => l.careEditNoAccess,
      }),
    );
    return;
  }
  messenger.showUndoSnackBar(
    snackBarKey: const Key('date_move_snackbar'),
    content: Text(l.careDateMoved),
    undoLabel: l.snackbarUndo,
    onUndo: () async {
      final undone = await service.undo(
        entryId: target.entryId,
        undoToken: undoToken,
      );
      await onChanged();
      messenger.hideCurrentSnackBar();
      messenger.showAppSnackBar(
        content: Text(switch (undone) {
          CareSucceeded() => l.careMoveUndone,
          CareFailed(failure: CareConflictFailure()) ||
          CareFailed(
            failure: CareNotOpenFailure(),
          ) => l.careMoveUndoUnavailable,
          CareFailed() => l.careCommandFailed,
        }),
      );
    },
  );
}

/// How the editor closed.
sealed class _Closing {
  const _Closing();
}

class _Saved extends _Closing {
  const _Saved(this.result);

  final DateMoveResult result;
}

/// The date is already where the person wanted it: their own save, whose
/// answer was lost, or someone else's move.
class _AlreadyMoved extends _Closing {
  const _AlreadyMoved();
}

/// Recorded, skipped or removed elsewhere.
class _NoLongerOpen extends _Closing {
  const _NoLongerOpen();
}

class _NoAccess extends _Closing {
  const _NoAccess();
}

class _ChangeDateEditor extends ConsumerStatefulWidget {
  const _ChangeDateEditor({required this.target});

  final DateMoveTarget target;

  @override
  ConsumerState<_ChangeDateEditor> createState() => _ChangeDateEditorState();
}

class _ChangeDateEditorState extends ConsumerState<_ChangeDateEditor> {
  late DateTime _current = widget.target.date;
  DateTime? _picked;
  DateMoveScope _scope = DateMoveScope.thisDate;
  CareDatesPreview? _preview;
  String? _error;
  String? _notice;
  bool _canRetry = false;
  bool _loading = false;
  bool _saving = false;

  /// Only the newest preview request may answer.
  int _request = 0;

  CareItemEditService get _service => ref.read(careItemEditServiceProvider);

  bool get _dirty => _picked != null && _picked != _current;

  Future<void> _pick() async {
    final today = widget.target.today;
    final from = _picked ?? _current;
    final picked = await showCalendarDatePicker(
      context: context,
      initialDate: from.isBefore(today) ? today : from,
      firstDate: today,
      lastDate: DateTime(today.year + 5),
      helpText: AppLocalizations.of(context)!.careNewDateTitle,
      awaitClosed: true,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _picked = picked;
      _notice = null;
    });
    await _refreshPreview();
  }

  Future<void> _setScope(DateMoveScope scope) async {
    setState(() {
      _scope = scope;
      _notice = null;
    });
    await _refreshPreview();
  }

  Future<void> _refreshPreview() async {
    final request = ++_request;
    setState(() {
      _preview = null;
      _error = null;
      _canRetry = false;
      _loading = _dirty;
    });
    if (!_dirty) return;
    final outcome = await _service.previewMove(
      entryId: widget.target.entryId,
      occurrenceId: widget.target.occurrenceId,
      date: _picked!,
      scope: _scope,
    );
    if (!mounted || request != _request) return;
    final l = AppLocalizations.of(context)!;
    setState(() => _loading = false);
    switch (outcome) {
      case CareSucceeded(:final value):
        setState(() => _preview = value);
      case CareFailed(failure: CareValidationFailure()):
        setState(
          () => _error = _scope == DateMoveScope.thisDate
              ? l.careMoveInvalidThisDate
              : l.careMoveInvalidDate,
        );
      case CareFailed(failure: CareNotOpenFailure()):
        _close(const _NoLongerOpen());
      case CareFailed(failure: CareConflictFailure(code: final code))
          when code == 'date_already_planned':
        setState(() => _error = l.careMoveDateTaken);
      case CareFailed(failure: CareUnknownFailure(statusCode: 403)):
        _close(const _NoAccess());
      case CareFailed():
        setState(() {
          _error = l.careMovePreviewFailed;
          _canRetry = true;
        });
    }
  }

  void _close(_Closing closing) => Navigator.of(context).pop(closing);

  Future<void> _save() async {
    final preview = _preview;
    if (preview == null || _saving) return;
    if (preview.closesCare && !await showClosesCareDialog(context)) return;
    if (!mounted) return;
    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });
    final outcome = await _service.saveMove(
      entryId: widget.target.entryId,
      occurrenceId: widget.target.occurrenceId,
      date: _picked!,
      scope: _scope,
      preview: preview,
    );
    if (!mounted) return;
    switch (outcome) {
      case CareSucceeded(:final value):
        _close(_Saved(value));
      case CareFailed(failure: CareNotOpenFailure()):
        _close(const _NoLongerOpen());
      case CareFailed(failure: CareUnknownFailure(statusCode: 403)):
        _close(const _NoAccess());
      case CareFailed(:final failure):
        await _reviewAgain(uncertain: failure is CareNetworkFailure);
    }
  }

  /// The save was refused, or its answer was lost: read the date again before
  /// anything can be sent twice, and show a fresh preview.
  Future<void> _reviewAgain({required bool uncertain}) async {
    final l = AppLocalizations.of(context)!;
    final fresh = await ref
        .read(careCompletionServiceProvider)
        .fetchOccurrence(
          entryId: widget.target.entryId,
          occurrenceId: widget.target.occurrenceId,
        );
    if (!mounted) return;
    setState(() => _saving = false);
    switch (fresh) {
      case CareSucceeded(:final value) when !value.occurrence.isOpen:
      case CareFailed(failure: CareNotOpenFailure()):
        _close(const _NoLongerOpen());
      case CareSucceeded(:final value) when value.occurrence.date == _picked:
        _close(const _AlreadyMoved());
      case CareSucceeded(:final value):
        setState(() {
          _current = value.occurrence.date;
          _notice = uncertain ? l.careCommandFailed : l.careMoveChangedReview;
        });
        await _refreshPreview();
      case CareFailed():
        setState(() {
          _preview = null;
          _error = l.careMovePreviewFailed;
          _canRetry = true;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final target = widget.target;
    final preview = _preview;
    final format = DateFormat.yMMMEd(l.localeName);
    final time = target.time == null ? '' : ', ${target.time}';

    return CareEditorFrame(
      identifier: 'change_date_editor',
      title: l.rescheduleActionLabel,
      itemContext: target.itemContext,
      saveLabel: l.save,
      dirty: _dirty,
      saving: _saving,
      canSave: preview != null && !preview.blocked,
      onSave: _save,
      children: [
        Text(
          l.careMoveCurrentDate('${format.format(_current)}$time'),
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 8),
        Semantics(
          identifier: 'change_date_picker',
          child: ListTile(
            key: const Key('change_date_picker'),
            autofocus: true,
            contentPadding: EdgeInsets.zero,
            title: Text(l.careNewDateTitle),
            subtitle: Text(
              _picked == null ? l.careMoveChooseDate : format.format(_picked!),
            ),
            trailing: const Icon(Icons.edit_calendar_outlined),
            onTap: _saving ? null : _pick,
          ),
        ),
        if (target.offersFollowing) ...[
          const SizedBox(height: 8),
          RadioGroup<DateMoveScope>(
            groupValue: _scope,
            onChanged: (scope) {
              if (scope != null && !_saving) _setScope(scope);
            },
            child: Column(
              children: [
                RadioListTile<DateMoveScope>(
                  key: const Key('change_date_scope_this'),
                  contentPadding: EdgeInsets.zero,
                  value: DateMoveScope.thisDate,
                  title: Text(l.careMoveThisOnly),
                ),
                RadioListTile<DateMoveScope>(
                  key: const Key('change_date_scope_following'),
                  contentPadding: EdgeInsets.zero,
                  value: DateMoveScope.following,
                  title: Text(l.careMoveThisAndFollowing),
                ),
              ],
            ),
          ),
        ] else if (target.isRecurring && !target.isFixedSchedule)
          Text(
            l.careMoveAfterDoneHint,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        const SizedBox(height: 12),
        if (_notice != null) ...[
          CareSheetNotice(key: const Key('change_date_notice'), text: _notice!),
          const SizedBox(height: 12),
        ],
        if (_loading)
          Center(
            child: CircularProgressIndicator(
              semanticsLabel: l.careMovePreviewLoading,
            ),
          ),
        if (preview != null) CareDatesPreviewView(preview: preview),
        if (_error != null)
          CareSheetNotice(
            key: const Key('change_date_error'),
            text: _error!,
            isError: true,
          ),
        if (_canRetry)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              key: const Key('change_date_retry'),
              onPressed: _refreshPreview,
              child: Text(l.careRetry),
            ),
          ),
      ],
    );
  }
}
