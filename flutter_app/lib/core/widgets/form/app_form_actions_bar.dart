import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';

String? _semanticsIdFromSaveKey(Key? key) {
  if (key is ValueKey<String>) return key.value;
  return null;
}

/// Below this width (at normal text size) the labels break mid-word side by
/// side, so the buttons stack.
const double _sideBySideMinWidth = 280;

/// Cancel + Save action row for harmonised create/edit forms.
class AppFormActionsBar extends StatelessWidget {
  const AppFormActionsBar({
    super.key,
    required this.isLoading,
    required this.isDirty,
    required this.onSave,
    required this.onCancel,
    required this.saveLabel,
    this.cancelKey,
    this.saveKey,
    this.requireDirtyToSave = true,
    this.canSave,
    this.saveBlockedReason,
    this.cancelLabel,
    this.saveIcon = Icons.save,
  });

  final bool isLoading;
  final bool isDirty;

  /// When set, overrides the default `!isLoading && (dirty or !requireDirtyToSave)`.
  final bool? canSave;
  final VoidCallback onSave;
  final VoidCallback onCancel;
  final String saveLabel;
  final Key? cancelKey;
  final Key? saveKey;
  final bool requireDirtyToSave;

  /// Shown when Save is disabled so prerequisites stay discoverable without
  /// premature field-level errors.
  final String? saveBlockedReason;

  /// **Cancel** when omitted.
  final String? cancelLabel;
  final IconData saveIcon;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final canSave =
        this.canSave ?? (!isLoading && (!requireDirtyToSave || isDirty));
    final blockedReason = saveBlockedReason;
    final showBlockedHint = !canSave && blockedReason != null;

    const padding = EdgeInsets.symmetric(horizontal: 12, vertical: 14);
    final cancel = OutlinedButton(
      key: cancelKey,
      onPressed: isLoading ? null : onCancel,
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(48),
        padding: padding,
      ),
      child: Text(cancelLabel ?? l.cancel),
    );
    final save = Semantics(
      identifier: _semanticsIdFromSaveKey(saveKey),
      child: FilledButton.icon(
        key: saveKey,
        onPressed: canSave ? onSave : null,
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(48),
          padding: padding,
        ),
        icon: isLoading
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : Icon(saveIcon),
        label: Text(saveLabel),
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (showBlockedHint) ...[
          Text(
            blockedReason,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
        ],
        LayoutBuilder(
          builder: (context, constraints) {
            final stacked =
                constraints.maxWidth <
                MediaQuery.textScalerOf(context).scale(_sideBySideMinWidth);
            if (stacked) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [save, const SizedBox(height: 8), cancel],
              );
            }
            return Row(
              children: [
                Expanded(child: cancel),
                const SizedBox(width: 12),
                Expanded(child: save),
              ],
            );
          },
        ),
      ],
    );
  }
}

/// Sticky Save/Cancel bar for phone layouts, pinned above the safe area.
class AppFormStickyActionsBar extends StatelessWidget {
  const AppFormStickyActionsBar({
    super.key,
    required this.stickyKey,
    required this.isLoading,
    required this.isDirty,
    required this.onSave,
    required this.onCancel,
    required this.saveLabel,
    this.cancelKey,
    this.saveKey,
    this.requireDirtyToSave = true,
    this.canSave,
    this.saveBlockedReason,
  });

  final Key stickyKey;
  final bool isLoading;
  final bool isDirty;
  final VoidCallback onSave;
  final VoidCallback onCancel;
  final String saveLabel;
  final Key? cancelKey;
  final Key? saveKey;
  final bool requireDirtyToSave;
  final bool? canSave;
  final String? saveBlockedReason;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Material(
      key: stickyKey,
      elevation: 8,
      color: theme.colorScheme.surface,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: AppFormActionsBar(
            isLoading: isLoading,
            isDirty: isDirty,
            onSave: onSave,
            onCancel: onCancel,
            saveLabel: saveLabel,
            cancelKey: cancelKey,
            saveKey: saveKey,
            requireDirtyToSave: requireDirtyToSave,
            canSave: canSave,
            saveBlockedReason: saveBlockedReason,
          ),
        ),
      ),
    );
  }
}
