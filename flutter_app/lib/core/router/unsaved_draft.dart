import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../l10n/app_localizations.dart';
import '../web/leave_warning.dart';
import '../widgets/form/app_form_discard_dialog.dart';

/// The one editor or draft open on the current screen (CARE-ITEM-R-030).
///
/// An inline editor opens it, keeps [dirty] and [saving] current and closes it.
/// Whatever would replace or leave the editor calls [leave] first.
class UnsavedDraft {
  Object? _owner;
  VoidCallback? _close;
  ValueGetter<bool>? _onTop;
  bool _dirty = false;
  bool _saving = false;

  bool get isOpen => _owner != null;

  /// Open on the screen in front, not on one underneath it.
  bool get isInFront => isOpen && _onTop!();

  /// [close] puts the screen back in reading mode; [onTop] says whether the
  /// editor's screen is the one in front.
  void open(
    Object owner, {
    required VoidCallback close,
    required ValueGetter<bool> onTop,
  }) {
    _owner = owner;
    _close = close;
    _onTop = onTop;
    _set(dirty: false, saving: false);
  }

  void update({required bool dirty, required bool saving}) {
    if (isOpen) _set(dirty: dirty, saving: saving);
  }

  /// The editor is gone (saved, cancelled or disposed).
  void done(Object owner) {
    if (_owner == owner) _clear();
  }

  void _clear() {
    _owner = null;
    _close = null;
    _onTop = null;
    _set(dirty: false, saving: false);
  }

  void _set({required bool dirty, required bool saving}) {
    if (dirty != _dirty) setLeaveWarning(enabled: dirty);
    _dirty = dirty;
    _saving = saving;
  }

  /// True when nothing is open any more: the draft was clean or the person
  /// chose to discard it. A save in progress cannot be left.
  Future<bool> leave(BuildContext context) async {
    if (!isOpen) return true;
    if (_saving) return false;
    if (_dirty && !await confirmDiscardDraft(context)) return false;
    final close = _close;
    _clear();
    close?.call();
    return true;
  }
}

final unsavedDraftProvider = Provider<UnsavedDraft>((ref) {
  final draft = UnsavedDraft();
  ref.onDispose(draft._clear);
  return draft;
});

/// "Discard changes?" with **Keep editing** and **Discard changes**.
Future<bool> confirmDiscardDraft(BuildContext context) {
  final l = AppLocalizations.of(context)!;
  return confirmDiscardFormChanges(
    context,
    body: l.careDraftUnsavedBody,
    keepLabel: l.careKeepEditing,
    discardLabel: l.careDiscardChanges,
  );
}

/// `GoRoute.onExit`: asks before any navigation drops an open draft.
Future<bool> confirmLeaveDraftOnExit(
  BuildContext context,
  GoRouterState state,
) async {
  return ProviderScope.containerOf(
    context,
    listen: false,
  ).read(unsavedDraftProvider).leave(context);
}
