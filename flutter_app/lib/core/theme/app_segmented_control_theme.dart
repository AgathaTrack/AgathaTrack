import 'package:flutter/material.dart';

import 'app_color_tokens.dart';

/// Pet Care segmented controls — neutral track, plum selected text, check cue.
///
/// See `docs/design/system.md` §6.4 Selection controls.
abstract final class AppSegmentedControlTheme {
  static const double minHeight = 48;

  static ButtonStyle buttonStyle({VisualDensity? visualDensity}) {
    return ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(48, minHeight)),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      visualDensity: visualDensity,
      padding: const WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      ),
      side: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return const BorderSide(color: AppColorTokens.boundaryInputRest);
        }
        return BorderSide.none;
      }),
      backgroundColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.disabled)) {
          return AppColorTokens.surfaceAlt.withValues(alpha: 0.5);
        }
        if (states.contains(WidgetState.selected)) {
          return AppColorTokens.surface;
        }
        return Colors.transparent;
      }),
      foregroundColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.disabled)) {
          return AppColorTokens.disabled;
        }
        if (states.contains(WidgetState.selected)) {
          return AppColorTokens.petCareActive;
        }
        return AppColorTokens.muted;
      }),
      iconColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return AppColorTokens.petCareActive;
        }
        return AppColorTokens.muted;
      }),
      overlayColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.pressed)) {
          return AppColorTokens.petCarePrimary.withValues(alpha: 0.08);
        }
        if (states.contains(WidgetState.hovered) ||
            states.contains(WidgetState.focused)) {
          return AppColorTokens.petCarePrimary.withValues(alpha: 0.04);
        }
        return null;
      }),
    );
  }

  static SegmentedButtonThemeData themeData() {
    return SegmentedButtonThemeData(style: buttonStyle());
  }

  /// Track chrome wrapped around [SegmentedButton] segments.
  static BoxDecoration trackDecoration() {
    return BoxDecoration(
      color: AppColorTokens.surfaceAlt,
      borderRadius: BorderRadius.circular(12),
      border: Border.all(color: AppColorTokens.boundaryInputRest),
    );
  }
}
