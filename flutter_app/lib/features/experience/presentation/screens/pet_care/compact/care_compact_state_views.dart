import 'package:flutter/material.dart';

import '../../../../../../l10n/app_localizations.dart';

/// A compact Care list state message: title, optional body and action.
class CareCompactStateMessage extends StatelessWidget {
  const CareCompactStateMessage({
    super.key,
    required this.title,
    this.body,
    this.actionKey,
    this.actionLabel,
    this.onAction,
    this.icon,
  });

  final String title;
  final String? body;
  final Key? actionKey;
  final String? actionLabel;
  final VoidCallback? onAction;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          MergeSemantics(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (icon != null) ...[
                  ExcludeSemantics(
                    child: Icon(
                      icon,
                      size: 20,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          title,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      if (body != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          body!,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (onAction != null && actionLabel != null) ...[
            const SizedBox(height: 8),
            OutlinedButton(
              key: actionKey,
              onPressed: onAction,
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              child: Text(actionLabel!),
            ),
          ],
        ],
      ),
    );
  }
}

/// No accessible active pets. **Add a pet** shows only when [onAddPet] is set.
class CareCompactNoPetsView extends StatelessWidget {
  const CareCompactNoPetsView({super.key, this.onAddPet});

  final VoidCallback? onAddPet;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    return Padding(
      key: const Key('care_compact_no_pets'),
      padding: const EdgeInsets.all(16),
      child: CareCompactStateMessage(
        title: l.noPetsYet,
        body: l.careCompactNoPetsBody,
        actionKey: const Key('care_compact_add_pet'),
        actionLabel: l.careCompactAddPet,
        onAction: onAddPet,
      ),
    );
  }
}
