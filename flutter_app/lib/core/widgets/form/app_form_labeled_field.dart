import 'package:flutter/material.dart';

/// Persistent label above a form field (external label pattern).
class AppFormLabeledField extends StatelessWidget {
  const AppFormLabeledField({
    super.key,
    required this.label,
    required this.child,
    this.subtitle,
    this.helperText,
    this.errorText,
    this.labelTrailing,
    this.isTextField = true,
  });

  final String label;
  final String? subtitle;
  final String? helperText;
  final String? errorText;
  final Widget? labelTrailing;
  final Widget child;

  /// When true (default), associates [label] with a single text-field semantics
  /// node. Set false for controls that supply their own semantics (e.g. date
  /// pickers exposed as buttons).
  final bool isTextField;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final gapBeforeChild = labelTrailing != null ? 4.0 : 8.0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              child: Text(
                label,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            if (labelTrailing != null) labelTrailing!,
          ],
        ),
        if (subtitle != null) ...[
          const SizedBox(height: 4),
          Text(
            subtitle!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
        SizedBox(height: gapBeforeChild),
        if (isTextField)
          Semantics(
            label: subtitle == null ? label : '$label. $subtitle',
            child: child,
          )
        else
          child,
        if (errorText != null) ...[
          const SizedBox(height: 6),
          Text(
            errorText!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.error,
            ),
          ),
        ] else if (helperText != null) ...[
          const SizedBox(height: 6),
          Text(
            helperText!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ],
    );
  }
}
