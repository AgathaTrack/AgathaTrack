import 'package:flutter/material.dart';

import '../../l10n/app_localizations.dart';

/// Shared Mark done action for care rows (care-item-bulk-scope-spec FR-18).
///
/// Round outlined control with [Icons.check_circle_outline], 40dp visual inside 48dp touch.
class CareMarkDoneButton extends StatelessWidget {
  const CareMarkDoneButton({
    super.key,
    required this.onPressed,
    this.semanticLabel,
    this.semanticsIdentifier,
  });

  final VoidCallback? onPressed;

  /// Screen-reader label; defaults to the localized "Mark as done".
  final String? semanticLabel;

  /// Stable `flt-semantics-identifier` for E2E locators.
  final String? semanticsIdentifier;

  static const double visualSize = 40;
  static const double touchTargetSize = 48;
  static const double iconSize = 22;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final colorScheme = Theme.of(context).colorScheme;

    return Semantics(
      button: true,
      enabled: onPressed != null,
      identifier: semanticsIdentifier,
      label: semanticLabel ?? l.markAsDone,
      excludeSemantics: true,
      onTap: onPressed,
      child: Tooltip(
        message: semanticLabel ?? l.markAsDone,
        child: IconButton.outlined(
          onPressed: onPressed,
          icon: const Icon(Icons.check_circle_outlined),
          iconSize: iconSize,
          padding: EdgeInsets.zero,
          style: IconButton.styleFrom(
            foregroundColor: colorScheme.primary,
            disabledForegroundColor: colorScheme.onSurface.withValues(
              alpha: 0.38,
            ),
            side: BorderSide(
              color: onPressed != null
                  ? colorScheme.primary
                  : colorScheme.onSurface.withValues(alpha: 0.12),
            ),
            fixedSize: const Size.square(visualSize),
            minimumSize: const Size.square(visualSize),
            tapTargetSize: MaterialTapTargetSize.padded,
            visualDensity: VisualDensity.standard,
            shape: const CircleBorder(),
          ),
        ),
      ),
    );
  }
}
