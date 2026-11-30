import 'package:flutter/material.dart';

/// Calm treatment when a specific record is missing but the app itself is fine
/// (design system § 6.10 — distinct from [AsyncErrorState] load failures).
class ContextualMissingRecordState extends StatelessWidget {
  const ContextualMissingRecordState({
    super.key,
    required this.title,
    this.detail,
    required this.recoveryLabel,
    required this.onRecovery,
    this.recoveryKey,
  });

  final String title;
  final String? detail;
  final String recoveryLabel;
  final VoidCallback onRecovery;
  final Key? recoveryKey;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final hint = detail;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.pets_outlined,
                size: 40,
                color: scheme.onSurfaceVariant,
              ),
              const SizedBox(height: 16),
              Semantics(
                header: true,
                child: Text(
                  title,
                  style: theme.textTheme.titleMedium,
                  textAlign: TextAlign.center,
                ),
              ),
              if (hint != null) ...[
                const SizedBox(height: 8),
                Text(
                  hint,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: scheme.onSurfaceVariant,
                  ),
                  textAlign: TextAlign.center,
                ),
              ],
              const SizedBox(height: 20),
              FilledButton(
                key: recoveryKey,
                onPressed: onRecovery,
                child: Text(recoveryLabel),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
