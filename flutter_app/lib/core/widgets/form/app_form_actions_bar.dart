import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';

String? _semanticsIdFromSaveKey(Key? key) {
  if (key is ValueKey<String>) return key.value;
  return null;
}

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

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final canSave =
        this.canSave ?? (!isLoading && (!requireDirtyToSave || isDirty));
    final blockedReason = saveBlockedReason;
    final showBlockedHint = !canSave && blockedReason != null;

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
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                key: cancelKey,
                onPressed: isLoading ? null : onCancel,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                child: Text(l.cancel),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                identifier: _semanticsIdFromSaveKey(saveKey),
                child: FilledButton.icon(
                  key: saveKey,
                  onPressed: canSave ? onSave : null,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  icon: isLoading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.save),
                  label: Text(saveLabel),
                ),
              ),
            ),
          ],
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
