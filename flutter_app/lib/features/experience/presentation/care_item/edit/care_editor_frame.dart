import 'package:flutter/material.dart';

import 'package:pet_profile_app/core/layout/pet_care_viewport.dart';
import 'package:pet_profile_app/core/router/unsaved_draft.dart';
import 'package:pet_profile_app/core/web/leave_warning.dart';
import 'package:pet_profile_app/core/widgets/form/app_form_actions_bar.dart';

const double _dialogMaxWidth = 520;

/// Opens a focused care editor: a sheet on compact widths, a dialog above.
/// [builder] returns a widget that builds a [CareEditorFrame].
Future<T?> showCareEditor<T>(
  BuildContext context, {
  required WidgetBuilder builder,
}) {
  if (PetCareViewport.isCompact(MediaQuery.sizeOf(context).width)) {
    return showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      // The frame's handle asks before a swipe drops a draft; the default drag
      // closes without asking.
      enableDrag: false,
      builder: builder,
    );
  }
  return showDialog<T>(
    context: context,
    builder: (ctx) => Dialog(
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: _dialogMaxWidth),
        child: builder(ctx),
      ),
    ),
  );
}

/// Title, item context, content and Cancel / Save, with one rule for leaving:
/// a clean draft closes, a dirty one asks, a save in progress stays.
class CareEditorFrame extends StatefulWidget {
  const CareEditorFrame({
    super.key,
    required this.identifier,
    required this.title,
    required this.itemContext,
    required this.saveLabel,
    required this.dirty,
    required this.saving,
    required this.canSave,
    required this.onSave,
    required this.children,
  });

  final String identifier;
  final String title;

  /// Care name and pet, so the person sees what they are changing.
  final String itemContext;
  final String saveLabel;
  final bool dirty;
  final bool saving;
  final bool canSave;
  final VoidCallback onSave;
  final List<Widget> children;

  @override
  State<CareEditorFrame> createState() => _CareEditorFrameState();
}

class _CareEditorFrameState extends State<CareEditorFrame> {
  @override
  void didUpdateWidget(CareEditorFrame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.dirty != widget.dirty) {
      setLeaveWarning(enabled: widget.dirty);
    }
  }

  @override
  void dispose() {
    if (widget.dirty) setLeaveWarning(enabled: false);
    super.dispose();
  }

  Future<void> _onPopInvoked(bool didPop, Object? _) async {
    if (didPop || widget.saving) return;
    final discard = await confirmDiscardDraft(context);
    if (discard && mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final compact = PetCareViewport.isCompact(MediaQuery.sizeOf(context).width);
    final bottom = compact ? MediaQuery.viewInsetsOf(context).bottom : 0.0;

    return PopScope(
      canPop: !widget.dirty && !widget.saving,
      onPopInvokedWithResult: _onPopInvoked,
      child: Semantics(
        identifier: widget.identifier,
        container: true,
        explicitChildNodes: true,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + bottom),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (compact) const _SwipeHandle() else const SizedBox(height: 16),
              Flexible(
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          widget.title,
                          style: theme.textTheme.titleLarge,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        widget.itemContext,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 16),
                      ...widget.children,
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              AppFormActionsBar(
                isLoading: widget.saving,
                isDirty: widget.dirty,
                canSave: widget.canSave && !widget.saving,
                onSave: widget.onSave,
                onCancel: () => Navigator.of(context).maybePop(),
                saveLabel: widget.saveLabel,
                cancelKey: Key('${widget.identifier}_cancel'),
                saveKey: Key('${widget.identifier}_save'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SwipeHandle extends StatelessWidget {
  const _SwipeHandle();

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: GestureDetector(
        key: const Key('care_editor_handle'),
        behavior: HitTestBehavior.opaque,
        onVerticalDragEnd: (details) {
          if ((details.primaryVelocity ?? 0) > 0) {
            Navigator.of(context).maybePop();
          }
        },
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Center(
            child: Container(
              width: 32,
              height: 4,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.outlineVariant,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
